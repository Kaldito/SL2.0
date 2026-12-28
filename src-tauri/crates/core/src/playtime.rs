//! Cuánto se jugó cada día a los juegos principal y secundario, y cada sesión con el progreso que llevaban. Se anota en este
//! equipo mientras se juega y se manda al servidor, que lo suma con lo de los demás equipos del usuario.

use std::{
    collections::BTreeMap,
    fs,
    hash::{BuildHasher, Hasher, RandomState},
    io,
    path::Path,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

use crate::sessions::{Ended, MAX_STEP};

/// El día termina a las 4 de la mañana: lo que se juega de madrugada cuenta para la noche anterior.
/// La misma hora que `DAY_STARTS` en src/lib/goals.ts.
const DAY_STARTS: i64 = 4;
/// Lo más que acepta el servidor de una vez (`MAX_PLAYED` en server/src/index.ts).
const MAX_SENT: usize = 100;

/// La meta que vale desde `day` (`AAAA-MM-DD`) hasta la siguiente: minutos al día (0 si la quitó) y días por semana.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Goal {
    pub day: String,
    pub minutes: u32,
    pub days: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Played {
    pub day: String,
    pub appid: u32,
    pub seconds: u64,
}

/// El día en que un juego llegó al 100 % de su meta de horas. Lo saca el servidor de las sesiones.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Hundred {
    pub day: String,
    pub appid: u32,
}

/// Una sesión con el progreso y la meta que tenía el juego al empezarla: con ellas se arma cómo avanzó cada día.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PlaySession {
    /// El día en que empezó: una que pasa de las 4 de la mañana cuenta entera para la noche anterior.
    pub day: String,
    /// Segundos Unix. Con `appid`, distingue a cada sesión de este equipo.
    pub started_at: i64,
    pub appid: u32,
    /// `main` o `secondary`.
    pub slot: String,
    /// Los que llevaba al empezar y los que duró.
    pub minutes: u32,
    pub played: u32,
    pub goal_hours: f64,
}

impl From<Ended> for PlaySession {
    fn from(Ended { game, session, started, .. }: Ended) -> Self {
        Self {
            day: day_of(started),
            started_at: started.unix_timestamp(),
            appid: game.appid,
            slot: game.slot,
            minutes: game.minutes,
            played: session,
            goal_hours: game.goal_hours,
        }
    }
}

/// Lo que guarda el servidor, separado por equipo.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Remote {
    pub goals: Vec<Goal>,
    pub played: Vec<DevicePlayed>,
    /// Un servidor sin actualizar no lo manda.
    #[serde(default)]
    pub hundred: Vec<Hundred>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct DevicePlayed {
    pub device: String,
    #[serde(flatten)]
    pub played: Played,
}

impl Remote {
    /// La meta que valía ese día, si había una.
    fn goal_on(&self, day: &str) -> Option<&Goal> {
        self.goals.iter().rfind(|g| g.day.as_str() <= day).filter(|g| g.minutes > 0)
    }
}

/// Las metas, de la más vieja a la más nueva, lo jugado cada día entre todos los equipos y cuándo llegó cada juego al 100 %.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Playtime {
    pub goals: Vec<Goal>,
    pub played: Vec<Played>,
    pub hundred: Vec<Hundred>,
}

pub fn now() -> OffsetDateTime {
    OffsetDateTime::now_local().unwrap_or_else(|_| OffsetDateTime::now_utc())
}

/// El día (`AAAA-MM-DD`) al que cuenta lo que se juega en ese momento.
pub fn day_of(at: OffsetDateTime) -> String {
    (at - time::Duration::hours(DAY_STARTS)).date().to_string()
}

/// Lo jugado en este equipo que falta mandar, y siempre lo de hoy: por usuario, día y juego.
#[derive(Serialize, Deserialize)]
pub struct Log {
    /// Un número al azar: el servidor guarda el total de cada equipo, así mandarlo dos veces no lo suma dos veces.
    device: String,
    users: BTreeMap<String, BTreeMap<String, BTreeMap<u32, Duration>>>,
    /// Las sesiones que faltan mandar, por usuario. Las versiones de antes no las guardaban.
    #[serde(default)]
    sessions: BTreeMap<String, Vec<PlaySession>>,
}

impl Default for Log {
    fn default() -> Self {
        // Cada `RandomState` lleva claves al azar: alcanza para no repetir equipo sin agregar una dependencia.
        let device = format!("{:016x}", RandomState::new().build_hasher().finish());
        Self { device, users: BTreeMap::new(), sessions: BTreeMap::new() }
    }
}

impl Log {
    /// El que se guardó en `path`, o uno nuevo si no hay o no se puede leer.
    pub fn load(path: &Path) -> Self {
        let Ok(json) = fs::read(path) else { return Self::default() };
        serde_json::from_slice(&json).unwrap_or_else(|e| {
            log::warn!("no se pudo leer lo jugado cada día: {e}");
            Self::default()
        })
    }

    pub fn save(&self, path: &Path) -> io::Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        // Primero a otro archivo: si el equipo se apaga a media escritura, no se pierde el de antes.
        let tmp = path.with_extension("tmp");
        fs::write(&tmp, serde_json::to_vec(self)?)?;
        fs::rename(tmp, path)
    }

    /// Suma lo que pasó desde la consulta anterior con el juego abierto (el tiempo suspendido no cuenta).
    pub fn add(&mut self, steamid: &str, day: &str, appid: u32, elapsed: Duration) {
        let days = self.users.entry(steamid.to_owned()).or_default();
        *days.entry(day.to_owned()).or_default().entry(appid).or_default() += elapsed.min(MAX_STEP);
    }

    pub fn device(&self) -> &str {
        &self.device
    }

    fn entries(&self, steamid: &str) -> impl Iterator<Item = Played> {
        self.users.get(steamid).into_iter().flatten().flat_map(|(day, games)| {
            games.iter().map(|(&appid, played)| Played { day: day.clone(), appid, seconds: played.as_secs() })
        })
    }

    /// Lo que falta mandar, empezando por lo más viejo.
    pub fn pending(&self, steamid: &str) -> Vec<Played> {
        self.entries(steamid).filter(|p| p.seconds > 0).take(MAX_SENT).collect()
    }

    /// Anota una sesión, o pone al día la que seguía en curso.
    pub fn record(&mut self, steamid: &str, session: PlaySession) {
        let all = self.sessions.entry(steamid.to_owned()).or_default();
        match all.iter_mut().find(|s| (s.started_at, s.appid) == (session.started_at, session.appid)) {
            Some(known) => *known = session,
            None => all.push(session),
        }
    }

    /// Las sesiones que faltan mandar, empezando por la más vieja.
    pub fn pending_sessions(&self, steamid: &str) -> Vec<PlaySession> {
        self.sessions.get(steamid).into_iter().flatten().take(MAX_SENT).cloned().collect()
    }

    /// Olvida las que ya tiene el servidor. Si una seguía en curso y creció mientras se mandaba, se queda.
    pub fn forget_sessions(&mut self, steamid: &str, sent: &[PlaySession]) {
        if let Some(all) = self.sessions.get_mut(steamid) {
            all.retain(|s| !sent.contains(s));
        }
    }

    /// Olvida lo que ya tiene el servidor, menos lo de hoy, que todavía puede crecer.
    pub fn forget(&mut self, steamid: &str, sent: &[Played], today: &str) {
        let Some(days) = self.users.get_mut(steamid) else { return };
        for (day, games) in days.iter_mut().filter(|(day, _)| day.as_str() < today) {
            games.retain(|&appid, played| {
                !sent.iter().any(|s| s.day == *day && s.appid == appid && s.seconds == played.as_secs())
            });
        }
        days.retain(|_, games| !games.is_empty());
    }

    /// Si ese día ya se cumplió la meta entre todos los equipos. `None` si no había.
    pub fn goal_met(&self, steamid: &str, remote: &Remote, day: &str) -> Option<bool> {
        let goal = remote.goal_on(day)?;
        // Sólo lo de ese día: se pregunta varias veces por segundo.
        let played = remote.played.iter().filter(|p| p.played.day == day).cloned().collect();
        let all = self.merge(steamid, &Remote { played, ..Remote::default() });
        let seconds: u64 = all.played.iter().filter(|p| p.day == day).map(|p| p.seconds).sum();
        Some(seconds >= u64::from(goal.minutes) * 60)
    }

    /// Lo del servidor con lo que este equipo todavía no le manda.
    pub fn merge(&self, steamid: &str, remote: &Remote) -> Playtime {
        let mut mine: BTreeMap<(String, u32), u64> =
            self.entries(steamid).map(|p| ((p.day, p.appid), p.seconds)).collect();
        let mut total: BTreeMap<(String, u32), u64> = BTreeMap::new();
        for DevicePlayed { device, played } in &remote.played {
            let key = (played.day.clone(), played.appid);
            if *device == self.device {
                let seconds = mine.entry(key).or_default();
                *seconds = played.seconds.max(*seconds);
            } else {
                *total.entry(key).or_default() += played.seconds;
            }
        }
        for (key, seconds) in mine {
            *total.entry(key).or_default() += seconds;
        }
        let played = total.into_iter().filter(|(_, seconds)| *seconds > 0);
        Playtime {
            goals: remote.goals.clone(),
            played: played.map(|((day, appid), seconds)| Played { day, appid, seconds }).collect(),
            hundred: remote.hundred.clone(),
        }
    }
}

/// Para avisar cuando la meta del día se cumple jugando, y sólo entonces.
#[derive(Default)]
pub struct GoalWatch {
    /// El día en que se vio sin cumplir en esta sesión de juego.
    unmet: Option<String>,
}

impl GoalWatch {
    /// Una consulta con el juego abierto; `met`, como lo da `Log::goal_met`. `true` sólo en la que se cumple: si el juego se
    /// abrió con la meta ya cumplida, no avisa.
    pub fn crossed(&mut self, day: &str, met: Option<bool>) -> bool {
        match met {
            Some(true) => self.unmet.take().is_some_and(|unmet| unmet == day),
            Some(false) => {
                if self.unmet.as_deref() != Some(day) {
                    self.unmet = Some(day.to_owned());
                }
                false
            }
            None => {
                self.unmet = None;
                false
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use time::macros::datetime;

    use super::*;
    use crate::sessions::Slot;

    const ME: &str = "76561198000000001";

    fn played(day: &str, appid: u32, seconds: u64) -> Played {
        Played { day: day.into(), appid, seconds }
    }

    fn goal(day: &str, minutes: u32) -> Goal {
        Goal { day: day.into(), minutes, days: 4 }
    }

    fn all(log: &Log) -> Vec<Played> {
        log.entries(ME).collect()
    }

    fn on(device: &str, played: Played) -> DevicePlayed {
        DevicePlayed { device: device.into(), played }
    }

    /// Lo juega de a 10 segundos, como mucho lo que suma una consulta.
    fn play(log: &mut Log, day: &str, appid: u32, seconds: u64) {
        for _ in 0..seconds / 10 {
            log.add(ME, day, appid, Duration::from_secs(10));
        }
    }

    #[test]
    fn el_dia_termina_a_las_4_de_la_manana_hora_local() {
        assert_eq!(day_of(datetime!(2027-01-01 03:59:59 -6)), "2026-12-31");
        assert_eq!(day_of(datetime!(2027-01-01 04:00 -6)), "2027-01-01");
        assert_eq!(day_of(datetime!(2026-12-31 23:30 -6)), "2026-12-31");
    }

    #[test]
    fn suma_por_dia_y_juego_sin_contar_el_tiempo_suspendido() {
        let mut log = Log::default();
        for _ in 0..8 {
            log.add(ME, "2026-12-23", 400, Duration::from_millis(250));
        }
        log.add(ME, "2026-12-23", 400, Duration::from_secs(8 * 3600));
        play(&mut log, "2026-12-23", 620, 60);
        log.add("otro", "2026-12-23", 400, Duration::from_secs(5));
        assert_eq!(all(&log), [played("2026-12-23", 400, 12), played("2026-12-23", 620, 60)]);
    }

    #[test]
    fn junta_lo_de_otros_equipos_sin_contar_dos_veces_lo_de_este() {
        let mut log = Log::default();
        play(&mut log, "2026-12-23", 400, 90);
        play(&mut log, "2026-12-23", 620, 30);
        let remote = Remote {
            goals: vec![goal("2026-12-22", 60)],
            played: vec![
                on(log.device(), played("2026-12-22", 400, 500)),
                on(log.device(), played("2026-12-23", 400, 60)),
                on("otro", played("2026-12-23", 400, 100)),
            ],
            hundred: vec![Hundred { day: "2026-12-22".into(), appid: 400 }],
        };
        let merged = log.merge(ME, &remote);
        assert_eq!((merged.goals, merged.hundred), (remote.goals, remote.hundred));
        assert_eq!(
            merged.played,
            [played("2026-12-22", 400, 500), played("2026-12-23", 400, 190), played("2026-12-23", 620, 30)]
        );
    }

    #[test]
    fn solo_olvida_los_dias_pasados_que_ya_mando_completos() {
        let mut log = Log::default();
        play(&mut log, "2026-12-21", 400, 60);
        play(&mut log, "2026-12-22", 400, 60);
        play(&mut log, "2026-12-23", 400, 60);
        let mut sent = all(&log);
        sent[1].seconds = 50; // siguió jugando mientras se mandaba
        log.forget(ME, &sent, "2026-12-23");
        assert_eq!(all(&log), [played("2026-12-22", 400, 60), played("2026-12-23", 400, 60)]);
    }

    #[test]
    fn manda_lo_jugado_aunque_no_haya_meta() {
        let mut log = Log::default();
        play(&mut log, "2026-12-22", 400, 60);
        log.add(ME, "2026-12-23", 620, Duration::from_millis(250)); // ni un segundo
        assert_eq!(log.pending(ME), [played("2026-12-22", 400, 60)]);
        assert_eq!(log.pending("otro"), []);
    }

    #[test]
    fn la_sesion_guarda_el_progreso_y_la_meta_con_los_que_empezo() {
        let game = Slot { appid: 400, name: "Portal".into(), slot: "main".into(), minutes: 480, goal_hours: 10.0 };
        let started = datetime!(2026-12-24 01:30 -6);
        let session = PlaySession::from(Ended { game, session: 90, added: 90, started });
        assert_eq!(
            session,
            PlaySession {
                day: "2026-12-23".into(),
                started_at: started.unix_timestamp(),
                appid: 400,
                slot: "main".into(),
                minutes: 480,
                played: 90,
                goal_hours: 10.0,
            }
        );
    }

    #[test]
    fn una_sesion_en_curso_se_actualiza_y_solo_se_olvida_si_se_mando_completa() {
        let session = |started_at, played| PlaySession {
            day: "2026-12-23".into(),
            started_at,
            appid: 400,
            slot: "main".into(),
            minutes: 480,
            played,
            goal_hours: 10.0,
        };
        let mut log = Log::default();
        log.record(ME, session(1, 30));
        log.record(ME, session(2, 5));
        log.record(ME, session(2, 6));
        let sent = log.pending_sessions(ME);
        assert_eq!(sent, [session(1, 30), session(2, 6)]);
        log.record(ME, session(2, 7)); // siguió jugando mientras se mandaba
        log.forget_sessions(ME, &sent);
        assert_eq!(log.pending_sessions(ME), [session(2, 7)]);
        assert_eq!(log.pending_sessions("otro"), []);
    }

    #[test]
    fn lee_el_archivo_de_las_versiones_sin_sesiones() {
        let log: Log = serde_json::from_str(r#"{"device": "0123456789abcdef", "users": {}}"#).unwrap();
        assert_eq!((log.device(), log.pending_sessions(ME)), ("0123456789abcdef", vec![]));
    }

    #[test]
    fn avisa_una_vez_al_cumplir_la_meta_contando_los_otros_equipos() {
        let today = "2026-12-23";
        let mut log = Log::default();
        let mut remote = Remote { goals: vec![goal("2026-12-22", 2)], played: vec![on("otro", played(today, 620, 60))], ..Remote::default() };
        let mut watch = GoalWatch::default();
        play(&mut log, today, 400, 50);
        assert!(!watch.crossed(today, log.goal_met(ME, &remote, today)));
        play(&mut log, today, 400, 10);
        assert!(watch.crossed(today, log.goal_met(ME, &remote, today)));
        assert!(!watch.crossed(today, log.goal_met(ME, &remote, today)));

        // Con el juego abierto pasa al día siguiente: es otra meta.
        let tomorrow = "2026-12-24";
        assert!(!watch.crossed(tomorrow, log.goal_met(ME, &remote, tomorrow)));
        play(&mut log, tomorrow, 400, 120);
        assert!(watch.crossed(tomorrow, log.goal_met(ME, &remote, tomorrow)));

        // Se abrió con la meta ya cumplida.
        assert!(!GoalWatch::default().crossed(today, log.goal_met(ME, &remote, today)));
        // Sin meta no hay qué cumplir.
        remote.goals.push(goal(today, 0));
        assert_eq!(log.goal_met(ME, &remote, today), None);
    }

    #[test]
    fn se_guarda_y_se_vuelve_a_leer_y_uno_danado_empieza_de_cero() {
        let dir = std::env::temp_dir().join(format!("sl2-{}", Log::default().device()));
        let path = dir.join("play-days.json");
        let mut log = Log::load(&path);
        play(&mut log, "2026-12-23", 400, 60);
        log.save(&path).unwrap();
        log.save(&path).unwrap(); // encima del anterior
        let read = Log::load(&path);
        assert_eq!((read.device(), all(&read)), (log.device(), all(&log)));

        fs::write(&path, "{").unwrap();
        let fresh = Log::load(&path);
        assert!(all(&fresh).is_empty() && fresh.device() != log.device());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn lee_lo_que_manda_el_servidor() {
        let remote: Remote = serde_json::from_str(
            r#"{"goals": [{"day": "2026-12-22", "minutes": 60, "days": 4}, {"day": "2026-12-23", "minutes": 0, "days": 4}],
                "played": [{"device": "a", "day": "2026-12-22", "appid": 400, "seconds": 90}]}"#,
        )
        .unwrap();
        assert_eq!(remote.played, [on("a", played("2026-12-22", 400, 90))]);
        assert_eq!(remote.goals, [goal("2026-12-22", 60), goal("2026-12-23", 0)]);
        assert_eq!(remote.hundred, []); // el servidor de antes

        let remote: Remote =
            serde_json::from_str(r#"{"goals": [], "played": [], "hundred": [{"day": "2026-12-22", "appid": 400}]}"#).unwrap();
        assert_eq!(remote.hundred, [Hundred { day: "2026-12-22".into(), appid: 400 }]);
    }
}

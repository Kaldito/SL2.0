//! Cuánto se jugó cada día a los juegos principal y secundario, para la meta diaria. Se anota en este equipo mientras se juega
//! y se manda al servidor, que lo suma con lo de los demás equipos del usuario.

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

use crate::sessions::MAX_STEP;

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

/// Lo que guarda el servidor, separado por equipo.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Remote {
    pub goals: Vec<Goal>,
    pub played: Vec<DevicePlayed>,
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

    /// Si ese día había una meta puesta: sin ella no se le manda al servidor cuánto se jugó.
    fn has_goal_on(&self, day: &str) -> bool {
        self.goal_on(day).is_some()
    }
}

/// Las metas, de la más vieja a la más nueva, y lo jugado cada día entre todos los equipos.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Playtime {
    pub goals: Vec<Goal>,
    pub played: Vec<Played>,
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
}

impl Default for Log {
    fn default() -> Self {
        // Cada `RandomState` lleva claves al azar: alcanza para no repetir equipo sin agregar una dependencia.
        let device = format!("{:016x}", RandomState::new().build_hasher().finish());
        Self { device, users: BTreeMap::new() }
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

    /// Lo que falta mandar, empezando por lo más viejo. Lo de los días sin meta no se manda.
    pub fn pending(&self, steamid: &str, remote: &Remote) -> Vec<Played> {
        self.entries(steamid).filter(|p| p.seconds > 0 && remote.has_goal_on(&p.day)).take(MAX_SENT).collect()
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

    /// Olvida los días pasados que no tenían meta. Lo de hoy se queda: cuenta si la pone más tarde.
    pub fn forget_without_goal(&mut self, steamid: &str, remote: &Remote, today: &str) {
        if let Some(days) = self.users.get_mut(steamid) {
            days.retain(|day, _| day.as_str() >= today || remote.has_goal_on(day));
        }
    }

    /// Si ese día ya se cumplió la meta entre todos los equipos. `None` si no había.
    pub fn goal_met(&self, steamid: &str, remote: &Remote, day: &str) -> Option<bool> {
        let goal = remote.goal_on(day)?;
        // Sólo lo de ese día: se pregunta varias veces por segundo.
        let played = remote.played.iter().filter(|p| p.played.day == day).cloned().collect();
        let all = self.merge(steamid, &Remote { goals: Vec::new(), played });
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
        };
        let merged = log.merge(ME, &remote);
        assert_eq!(merged.goals, remote.goals);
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
    fn no_manda_los_dias_sin_meta_y_los_olvida_al_pasar() {
        let mut log = Log::default();
        for day in ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"] {
            play(&mut log, day, 400, 60);
        }
        // La puso el 21 y la quitó el 22.
        let mut remote = Remote { goals: vec![goal("2026-12-21", 60), goal("2026-12-22", 0)], played: vec![] };
        assert_eq!(log.pending(ME, &remote), [played("2026-12-21", 400, 60)]);
        log.forget_without_goal(ME, &remote, "2026-12-23");
        assert_eq!(all(&log), [played("2026-12-21", 400, 60), played("2026-12-23", 400, 60)]);
        // Lo que ya jugó hoy cuenta si la vuelve a poner.
        remote.goals.push(goal("2026-12-23", 30));
        assert_eq!(log.pending(ME, &remote), [played("2026-12-21", 400, 60), played("2026-12-23", 400, 60)]);
        assert_eq!(log.pending(ME, &Remote::default()), []);
    }

    #[test]
    fn avisa_una_vez_al_cumplir_la_meta_contando_los_otros_equipos() {
        let today = "2026-12-23";
        let mut log = Log::default();
        let mut remote = Remote { goals: vec![goal("2026-12-22", 2)], played: vec![on("otro", played(today, 620, 60))] };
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
    }
}

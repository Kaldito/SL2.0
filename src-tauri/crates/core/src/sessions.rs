//! Cuánto dura cada sesión de los juegos principal y secundario. El cliente de Steam escribe en el registro de Windows qué
//! juegos están abiertos; aquí se consulta varias veces por segundo y se avisa cuando uno se cierra.

use std::{collections::HashMap, time::Duration};

use serde::{Deserialize, Serialize};
use windows_registry::CURRENT_USER;
use windows_sys::Win32::{
    Foundation::CloseHandle,
    System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
};

/// Las más cortas no cuentan: cierres por error, reinicios o un lanzador que se cierra al abrir el juego.
const MIN_SESSION: Duration = Duration::from_secs(5 * 60);
/// Lo más que suma una consulta: si el equipo se suspende con el juego abierto, ese tiempo no se jugó.
pub(crate) const MAX_STEP: Duration = Duration::from_secs(10);

/// Un juego principal o secundario con su progreso, como lo calcula la app (`progressOf` en src/lib/picks.ts).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Slot {
    pub appid: u32,
    pub name: String,
    /// `main` o `secondary`.
    pub slot: String,
    pub minutes: u32,
    pub goal_hours: f64,
}

/// Una sesión que acaba de terminar: el juego con los minutos que tenía antes de ella y los que duró.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Ended {
    #[serde(flatten)]
    pub game: Slot,
    pub session: u32,
}

struct Playing {
    /// Los minutos que tenía cuando se vio abierto.
    before: u32,
    played: Duration,
}

#[derive(Default)]
pub struct Tracker {
    slots: Vec<Slot>,
    playing: HashMap<u32, Playing>,
}

impl Tracker {
    /// Cambia los juegos que se siguen; los que ya no están pierden su sesión en curso.
    pub fn track(&mut self, slots: Vec<Slot>) {
        self.playing.retain(|appid, _| slots.iter().any(|s| s.appid == *appid));
        self.slots = slots;
    }

    /// Una consulta, `elapsed` después de la anterior. Devuelve las sesiones que terminaron.
    pub fn tick(&mut self, elapsed: Duration, is_running: impl Fn(u32) -> bool) -> Vec<Ended> {
        let mut ended = Vec::new();
        for slot in &mut self.slots {
            if is_running(slot.appid) {
                let playing =
                    self.playing.entry(slot.appid).or_insert(Playing { before: slot.minutes, played: Duration::ZERO });
                playing.played += elapsed.min(MAX_STEP);
            } else if let Some(Playing { before, played }) = self.playing.remove(&slot.appid)
                && played >= MIN_SESSION
            {
                let session = (played.as_secs() / 60) as u32;
                // El menor: a media sesión la app pudo recargar las horas de Steam (que ya traen parte de ella) o empezar una vuelta.
                let game = Slot { minutes: before.min(slot.minutes), ..slot.clone() };
                // La app puede estar en la bandeja, sin ventana que mande el progreso nuevo antes de la próxima sesión.
                slot.minutes = game.minutes + session;
                ended.push(Ended { game, session });
            }
        }
        ended
    }

    /// El juego abierto según la última consulta. Si lo están los dos cuenta el principal, que va primero: así el tiempo de
    /// la meta diaria no se suma dos veces.
    pub fn playing(&self) -> Option<u32> {
        self.slots.iter().map(|s| s.appid).find(|appid| self.playing.contains_key(appid))
    }
}

/// Si el juego está abierto, según el cliente de Steam de este equipo.
pub fn is_running(appid: u32) -> bool {
    let read = |path: &str, name: &str| CURRENT_USER.open(path).and_then(|k| k.get_u32(name)).unwrap_or(0);
    // Si Steam se cayó con un juego abierto, `Running` se queda en 1 hasta que vuelva a abrirse.
    read(&format!(r"Software\Valve\Steam\Apps\{appid}"), "Running") == 1
        && process_exists(read(r"Software\Valve\Steam\ActiveProcess", "pid"))
}

fn process_exists(pid: u32) -> bool {
    // SAFETY: OpenProcess acepta cualquier pid y devuelve nulo si falla; el handle se cierra aquí mismo.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        !handle.is_null() && CloseHandle(handle) != 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STEP: Duration = Duration::from_secs(2);

    fn portal(minutes: u32, goal_hours: f64) -> Slot {
        Slot { appid: 400, name: "Portal".into(), slot: "main".into(), minutes, goal_hours }
    }

    fn tracking(slot: Slot) -> Tracker {
        let mut t = Tracker::default();
        t.track(vec![slot]);
        t
    }

    fn play(t: &mut Tracker, minutes: u32) {
        for _ in 0..minutes * 30 {
            assert_eq!(t.tick(STEP, |id| id == 400), []);
        }
    }

    #[test]
    fn avisa_una_vez_al_cerrar_y_la_siguiente_sesion_parte_de_ahi() {
        let mut t = tracking(portal(60, 10.0));
        play(&mut t, 30);
        assert_eq!(t.tick(STEP, |_| false), [Ended { game: portal(60, 10.0), session: 30 }]);
        assert_eq!(t.tick(STEP, |_| false), []);
        play(&mut t, 10);
        assert_eq!(t.tick(STEP, |_| false), [Ended { game: portal(90, 10.0), session: 10 }]);
    }

    #[test]
    fn ignora_las_sesiones_cortas_y_los_juegos_que_no_sigue() {
        let mut t = tracking(portal(60, 10.0));
        play(&mut t, 4);
        assert_eq!(t.tick(STEP, |_| false), []);
        for _ in 0..300 {
            t.tick(STEP, |id| id == 620);
        }
        assert_eq!(t.tick(STEP, |_| false), []);
    }

    #[test]
    fn con_los_dos_abiertos_juega_solo_al_principal() {
        let mut t = Tracker::default();
        t.track(vec![portal(0, 10.0), Slot { appid: 620, slot: "secondary".into(), ..portal(0, 10.0) }]);
        assert_eq!(t.playing(), None);
        t.tick(STEP, |_| true);
        assert_eq!(t.playing(), Some(400));
        t.tick(STEP, |id| id == 620);
        assert_eq!(t.playing(), Some(620));
        t.track(vec![portal(0, 10.0)]);
        assert_eq!(t.playing(), None);
    }

    #[test]
    fn el_tiempo_suspendido_no_cuenta() {
        let mut t = tracking(portal(0, 10.0));
        play(&mut t, 6);
        t.tick(Duration::from_secs(8 * 3600), |_| true);
        assert_eq!(t.tick(STEP, |_| false)[0].session, 6);
    }

    #[test]
    fn si_cambia_el_progreso_a_media_sesion_no_la_cuenta_dos_veces() {
        // Steam ya sumó parte de la sesión.
        let mut t = tracking(portal(60, 10.0));
        play(&mut t, 30);
        t.track(vec![portal(80, 10.0)]);
        assert_eq!(t.tick(STEP, |_| false), [Ended { game: portal(60, 10.0), session: 30 }]);
        // Empezó una vuelta con su propia meta.
        play(&mut t, 30);
        t.track(vec![portal(0, 5.0)]);
        assert_eq!(t.tick(STEP, |_| false), [Ended { game: portal(0, 5.0), session: 30 }]);
        // Dejó de ser principal.
        play(&mut t, 30);
        t.track(vec![]);
        assert_eq!(t.tick(STEP, |_| false), []);
    }
}

//! Cuánto dura cada sesión de los juegos principal y secundario. El cliente de Steam escribe en el registro de Windows qué
//! juegos están abiertos; aquí se consulta varias veces por segundo y se avisa cuando uno se cierra.

use std::{
    collections::{HashMap, HashSet},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use windows_registry::CURRENT_USER;
use windows_sys::{
    Win32::{
        Foundation::{CloseHandle, HWND, INVALID_HANDLE_VALUE, LPARAM, RECT},
        System::{
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
            },
            Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
        },
        UI::WindowsAndMessaging::{
            EnumWindows, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        },
    },
    core::BOOL,
};

use crate::playtime::now;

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

/// Una sesión que acaba de terminar (o que sigue, en `Tracker::open`): el juego con los minutos que tenía antes de ella y los
/// que duró.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Ended {
    #[serde(flatten)]
    pub game: Slot,
    pub session: u32,
    /// Los minutos de la sesión que le faltan al progreso de la app: menos que `session` si a media sesión recargó las horas de
    /// Steam, que ya traían parte de ella.
    pub added: u32,
    #[serde(skip)]
    pub started: OffsetDateTime,
}

struct Playing {
    /// Los minutos que tenía cuando se vio abierto.
    before: u32,
    played: Duration,
    started: OffsetDateTime,
}

impl Playing {
    /// La sesión hasta ahora, si ya es bastante larga para contar.
    fn session(&self, slot: &Slot) -> Option<Ended> {
        (self.played >= MIN_SESSION).then(|| {
            // El menor: a media sesión la app pudo recargar las horas de Steam (que ya traen parte de ella) o empezar una vuelta.
            let minutes = self.before.min(slot.minutes);
            let session = (self.played.as_secs() / 60) as u32;
            Ended {
                game: Slot { minutes, ..slot.clone() },
                session,
                added: (minutes + session).saturating_sub(slot.minutes),
                started: self.started,
            }
        })
    }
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
                let playing = self.playing.entry(slot.appid).or_insert_with(|| Playing {
                    before: slot.minutes,
                    played: Duration::ZERO,
                    started: now(),
                });
                playing.played += elapsed.min(MAX_STEP);
            } else if let Some(session) = self.playing.remove(&slot.appid).and_then(|p| p.session(slot)) {
                // La app puede estar en la bandeja, sin ventana que mande el progreso nuevo antes de la próxima sesión.
                slot.minutes += session.added;
                ended.push(session);
            }
        }
        ended
    }

    /// Las sesiones en curso: se guardan de a poco, por si el equipo se apaga con el juego abierto.
    pub fn open(&self) -> Vec<Ended> {
        self.slots.iter().filter_map(|slot| self.playing.get(&slot.appid)?.session(slot)).collect()
    }

    /// El juego abierto según la última consulta. Si lo están los dos cuenta el principal, que va primero: así el tiempo de
    /// la meta diaria no se suma dos veces.
    pub fn playing(&self) -> Option<u32> {
        self.slots.iter().map(|s| s.appid).find(|appid| self.playing.contains_key(appid))
    }
}

fn read(path: &str, name: &str) -> u32 {
    CURRENT_USER.open(path).and_then(|k| k.get_u32(name)).unwrap_or(0)
}

/// El proceso del cliente de Steam; el último que hubo si está cerrado.
fn steam_pid() -> u32 {
    read(r"Software\Valve\Steam\ActiveProcess", "pid")
}

/// Si el juego está abierto, según el cliente de Steam de este equipo.
pub fn is_running(appid: u32) -> bool {
    // Si Steam se cayó con un juego abierto, `Running` se queda en 1 hasta que vuelva a abrirse.
    read(&format!(r"Software\Valve\Steam\Apps\{appid}"), "Running") == 1 && process_exists(steam_pid())
}

/// El centro, en píxeles del escritorio, de la ventana del juego abierto: para avisar en su monitor. Si no se reconoce (un
/// lanzador que lo abrió y se cerró), el de la ventana que está al frente.
pub fn game_center() -> Option<(i32, i32)> {
    let games = opened_by(steam_pid(), &processes());
    let windows = windows();
    // SAFETY: no recibe nada; sin ventana al frente devuelve nulo, que no coincide con ninguna.
    let front = windows.iter().find(|w| w.handle == unsafe { GetForegroundWindow() });
    let area = |w: &&Window| i64::from(w.rect.right - w.rect.left) * i64::from(w.rect.bottom - w.rect.top);
    let window = front
        .filter(|w| games.contains(&w.pid))
        .or_else(|| windows.iter().filter(|w| games.contains(&w.pid)).max_by_key(area))
        .or(front)?;
    Some(((window.rect.left + window.rect.right) / 2, (window.rect.top + window.rect.bottom) / 2))
}

struct Process {
    pid: u32,
    parent: u32,
    exe: String,
}

/// Los procesos que abrió Steam, directamente o a través de un lanzador, menos los suyos.
fn opened_by(steam: u32, processes: &[Process]) -> HashSet<u32> {
    let mut found = HashSet::from([steam]);
    loop {
        let before = found.len();
        let children = processes.iter().filter(|p| found.contains(&p.parent) && !is_steams(&p.exe));
        let children: Vec<_> = children.map(|p| p.pid).collect();
        found.extend(children);
        if found.len() == before {
            found.remove(&steam);
            return found;
        }
    }
}

/// La interfaz de Steam y su superposición también son procesos hijos suyos.
fn is_steams(exe: &str) -> bool {
    let exe = exe.to_lowercase();
    exe.starts_with("steamwebhelper") || exe.starts_with("gameoverlayui")
}

fn processes() -> Vec<Process> {
    let mut all = Vec::new();
    // SAFETY: `entry` lleva su tamaño, como pide la API, y el handle se cierra aquí mismo.
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return all;
        }
        let mut entry = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snapshot, &mut entry);
        while more != 0 {
            let name = entry.szExeFile.split(|&c| c == 0).next().unwrap_or_default();
            all.push(Process {
                pid: entry.th32ProcessID,
                parent: entry.th32ParentProcessID,
                exe: String::from_utf16_lossy(name),
            });
            more = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
    }
    all
}

struct Window {
    handle: HWND,
    pid: u32,
    rect: RECT,
}

/// Las ventanas visibles y sin minimizar.
fn windows() -> Vec<Window> {
    unsafe extern "system" fn add(handle: HWND, all: LPARAM) -> BOOL {
        // SAFETY: `all` es el Vec de abajo, que vive hasta que `EnumWindows` termina; las demás aceptan cualquier ventana.
        unsafe {
            let (mut pid, mut rect) = (0, RECT::default());
            if IsWindowVisible(handle) != 0 && IsIconic(handle) == 0 && GetWindowRect(handle, &mut rect) != 0 {
                GetWindowThreadProcessId(handle, &mut pid);
                (*(all as *mut Vec<Window>)).push(Window { handle, pid, rect });
            }
        }
        1
    }
    let mut all = Vec::new();
    // SAFETY: `add` sólo usa `all` mientras dura esta llamada.
    unsafe { EnumWindows(Some(add), &raw mut all as LPARAM) };
    all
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

    /// Cierra el juego: lo que tenía antes de cada sesión y lo que duró.
    fn close(t: &mut Tracker) -> Vec<(Slot, u32)> {
        t.tick(STEP, |_| false).into_iter().map(|e| (e.game, e.session)).collect()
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
        assert_eq!(close(&mut t), [(portal(60, 10.0), 30)]);
        assert_eq!(close(&mut t), []);
        play(&mut t, 10);
        assert_eq!(close(&mut t), [(portal(90, 10.0), 10)]);
    }

    #[test]
    fn la_sesion_en_curso_se_ve_desde_los_5_minutos_y_al_cerrar_es_la_misma() {
        let mut t = tracking(portal(60, 10.0));
        play(&mut t, 4);
        assert_eq!(t.open(), []);
        play(&mut t, 4);
        let open = t.open();
        assert_eq!((&open[0].game, open[0].session), (&portal(60, 10.0), 8));
        play(&mut t, 2);
        let ended = t.tick(STEP, |_| false);
        assert_eq!((ended[0].started, ended[0].session), (open[0].started, 10));
        assert_eq!(t.open(), []);
    }

    #[test]
    fn reconoce_los_procesos_del_juego_aunque_lo_abra_un_lanzador() {
        let process = |pid, parent, exe: &str| Process { pid, parent, exe: exe.into() };
        let all = [
            process(31, 30, "Game-Win64-Shipping.exe"),
            process(10, 1, "steam.exe"),
            process(20, 10, "steamwebhelper.exe"),
            process(21, 20, "SteamWebHelper.exe"),
            process(22, 10, "gameoverlayui64.exe"),
            process(30, 10, "launcher.exe"),
            process(40, 1, "discord.exe"),
        ];
        assert_eq!(opened_by(10, &all), HashSet::from([30, 31]));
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
        let ended = t.tick(STEP, |_| false);
        assert_eq!((&ended[0].game, ended[0].session, ended[0].added), (&portal(60, 10.0), 30, 10));
        // Steam contó más que la app: se queda lo de Steam.
        play(&mut t, 30);
        t.track(vec![portal(125, 10.0)]);
        assert_eq!(t.tick(STEP, |_| false)[0].added, 0);
        // Empezó una vuelta con su propia meta.
        play(&mut t, 30);
        t.track(vec![portal(0, 5.0)]);
        let ended = t.tick(STEP, |_| false);
        assert_eq!((&ended[0].game, ended[0].session, ended[0].added), (&portal(0, 5.0), 30, 30));
        // Dejó de ser principal.
        play(&mut t, 30);
        t.track(vec![]);
        assert_eq!(t.tick(STEP, |_| false), []);
    }
}

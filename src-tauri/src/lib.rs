//! App Tauri de SL2.0. La lógica vive en `steamlibrary-core`.

use steamlibrary_core::{
    Error,
    achievements::{self, Achievement},
    art::{self, Art},
    auth::{self, Session},
    autostart,
    library::{self, Game},
    playtime::{self, Goal, GoalWatch, Log, Playtime, Remote},
    profile::{self, Profile},
    reviews,
    sessions::{self, Ended, Slot, Tracker},
    users::{self, ConsoleGame, ConsoleMatch, ConsoleRun, LoggedAction, Pick, Shared, SharedProfile, User, Verdict},
};
use std::{
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, RunEvent, State, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::PageLoadEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};
use tauri_plugin_updater::UpdaterExt;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};
use tokio::sync::{Mutex, Notify};

/// El token vive del lado de Rust: nunca llega al webview de la app.
/// Mutex de tokio para no soltarlo mientras se renueva: así sólo hay una ventana "steam" a la vez.
#[derive(Default)]
struct SteamSession(Mutex<Option<Session>>);

/// Los juegos principal y secundario, para saber cuándo se cierran. Aquí y no en el frontend: siguen con la app en la bandeja.
#[derive(Default)]
struct PlaySessions(std::sync::Mutex<Tracker>);

impl PlaySessions {
    fn lock(&self) -> std::sync::MutexGuard<'_, Tracker> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// Lo jugado cada día y en cada sesión. Aquí y no en el frontend, como `PlaySessions`.
struct PlayDays {
    path: PathBuf,
    days: std::sync::Mutex<Days>,
    /// Para que las peticiones vayan de una en una y la respuesta de una vieja no pise la de otra más nueva.
    refreshing: Mutex<()>,
}

struct Days {
    log: Log,
    /// De quién son los juegos que se vigilan.
    owner: Option<String>,
    /// Lo último que respondió el servidor y para quién: el aviso de fin de sesión no espera a la red.
    remote: Option<(String, Remote)>,
    /// Si quiere el aviso al cumplir la meta del día. Lo guarda la app, que lo manda al abrir y al cambiarlo.
    goal_toast: bool,
}

impl PlayDays {
    fn load(path: PathBuf) -> Self {
        let days = Days { log: Log::load(&path), owner: None, remote: None, goal_toast: true };
        Self { path, days: days.into(), refreshing: Mutex::default() }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Days> {
        self.days.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn save(&self) {
        if let Err(e) = self.lock().log.save(&self.path) {
            log::warn!("no se pudo guardar lo jugado cada día: {e}");
        }
    }

    /// Las metas y lo jugado cada día, con lo que se sabe sin preguntarle al servidor.
    fn known(&self) -> Option<Playtime> {
        let days = self.lock();
        let (owner, remote) = days.remote.as_ref().filter(|(of, _)| Some(of) == days.owner.as_ref())?;
        Some(days.log.merge(owner, remote))
    }

    /// Lo mismo, sólo con lo jugado en los últimos 7 días.
    fn last_week(&self) -> Option<Playtime> {
        let mut all = self.known()?;
        let from = playtime::day_of(playtime::now() - Duration::from_secs(7 * 24 * 60 * 60));
        all.played.retain(|p| p.day >= from);
        Some(all)
    }
}

/// Dónde se anota lo jugado cada día. En debug va aparte, como `SERVER_TOKEN`.
const PLAY_DAYS: &str = if cfg!(debug_assertions) { "play-days-dev.json" } else { "play-days.json" };
/// Cada cuánto se guarda en disco y se manda al servidor mientras se juega; al cerrar el juego se hacen las dos cosas.
const SAVE_EVERY: Duration = Duration::from_secs(60);
const SYNC_EVERY: Duration = Duration::from_secs(5 * 60);

/// Cuánto sigue viva la ventana principal después de cerrarla, para que reabrirla sea instantáneo. Después se destruye, que
/// libera la memoria de WebView2.
const KEEP_HIDDEN: Duration = Duration::from_secs(10 * 60);

/// Desde cuándo está oculta la ventana principal. Quien la crea, la muestra, la oculta o la destruye toma antes este lock.
static HIDDEN: Mutex<Option<Instant>> = Mutex::const_new(None);

/// Si la app ya cargó en la ventana actual. Si no, cerrarla la destruye: reabrirla es la forma de reintentar.
static LOADED: AtomicBool = AtomicBool::new(false);

const STORE: &str = "https://store.steampowered.com/";
/// Tiene su propia cookie de sesión: la de la tienda no vale ahí.
const COMMUNITY: &str = "https://steamcommunity.com/";

/// La API de `server/`. En debug, la de `wrangler dev`.
const SERVER: &str = if cfg!(debug_assertions) {
    "http://127.0.0.1:8787"
} else {
    "https://sl2.sl2-server.workers.dev"
};

/// El token del servidor, en el directorio de datos de la app. En debug va aparte: la app instalada usa el mismo directorio, y
/// `wrangler dev` rechaza su token, con lo que se borraría.
const SERVER_TOKEN: &str = if cfg!(debug_assertions) { "server-token-dev" } else { "server-token" };

/// Lo exigen los términos de la Steam Web API, por los datos de Steam que guarda el servidor.
const PRIVACY: &str = "https://github.com/Kaldito/SL2.0/blob/main/PRIVACY.md";

/// Una cookie del perfil de WebView2, que comparten todas las ventanas (así sobrevive a reiniciar la app).
/// Sólo desde código async: en Windows leer cookies desde el hilo principal se traba.
fn cookie(app: &AppHandle, url: &str, name: &str) -> Option<String> {
    let cookies = app.get_webview_window("main")?.cookies_for_url(url.parse().ok()?);
    let cookies = cookies.inspect_err(|e| log::warn!("no se pudieron leer las cookies: {e}")).ok()?;
    cookies.into_iter().find(|c| c.name() == name).map(|c| c.value().to_owned())
}

/// La cookie de sesión vigente del sitio de Steam de `url` (la tienda o la comunidad).
fn login_cookie(app: &AppHandle, url: &str) -> Option<String> {
    cookie(app, url, "steamLoginSecure").filter(|v| auth::fresh_cookie(v))
}

/// Abre Steam en su propia ventana (contenido remoto: no va en `capabilities/`) y espera una sesión vigente en ese sitio.
/// Visible es el login, hasta que el usuario cierre la ventana. Oculta es una renovación de 20 s como máximo.
async fn wait_for_login(app: &AppHandle, url: &str, visible: bool) -> Option<String> {
    let window = WebviewWindowBuilder::new(app, "steam", WebviewUrl::External(url.parse().ok()?))
        .title("Iniciar sesión en Steam")
        .visible(visible)
        .on_page_load(move |w, p| {
            // Renueva la cookie con el script de Steam (auth_refresh.js), como hace la tienda antes de que caduque.
            // En la comunidad el script es más viejo y la función se llama `Refresh`.
            if !visible && p.event() == PageLoadEvent::Finished {
                let _ = w.eval("(window.g_wapitRefresh ?? window.Refresh)?.()");
            }
        })
        .build()
        .inspect_err(|e| log::warn!("no se pudo abrir la ventana de Steam: {e}"))
        .ok()?;
    let attempts = if visible { u32::MAX } else { 20 };
    let mut found = None;
    for _ in 0..attempts {
        tokio::time::sleep(Duration::from_secs(1)).await;
        found = login_cookie(app, url);
        if found.is_some() || app.get_webview_window("steam").is_none() {
            break;
        }
    }
    let _ = window.destroy();
    found
}

/// La sesión con la cookie actual o, si caducó, con la que renueve Steam en una ventana oculta.
/// `None` si no hay sesión de Steam en el navegador.
async fn web_session(app: &AppHandle) -> Result<Option<Session>, String> {
    let fresh = match login_cookie(app, STORE) {
        Some(c) => Some(c),
        // Sin la cookie de renovación de login.steampowered.com no hay nada que esperar.
        None if cookie(app, "https://login.steampowered.com/", "steamRefresh_steam").is_some() => {
            log::info!("renovando la sesión de Steam");
            wait_for_login(app, STORE, false).await
        }
        None => None,
    };
    let Some(c) = fresh else { return Ok(None) };
    match auth::session(&c).await {
        // Revocada desde Steam: el JWT no ha caducado, pero ya no vale. Se borra para que el login no la vuelva a tomar.
        Err(Error::NotLoggedIn) => {
            log::info!("Steam rechazó la cookie de sesión; se descarta");
            if let Some(w) = app.get_webview_window("main")
                && let Some(url) = STORE.parse().ok()
                && let Ok(cookies) = w.cookies_for_url(url)
            {
                for c in cookies.into_iter().filter(|c| c.name() == "steamLoginSecure") {
                    let _ = w.delete_cookie(c);
                }
            }
            Ok(None)
        }
        r => r.map(Some).map_err(|e| e.to_string()),
    }
}

/// Abre la página de login de Steam y termina cuando el usuario inicia sesión.
#[tauri::command]
async fn login(app: AppHandle, session: State<'_, SteamSession>) -> Result<(), String> {
    let mut current = session.0.lock().await;
    let cookie = wait_for_login(&app, &format!("{STORE}login/"), true)
        .await
        .ok_or("no se inició sesión en Steam")?;
    *current = Some(auth::session(&cookie).await.map_err(|e| e.to_string())?);
    log::info!("sesión de Steam iniciada");
    Ok(())
}

/// Al abrir la app: retoma la sesión del navegador. `false` si hay que iniciar sesión.
#[tauri::command]
async fn restore_session(app: AppHandle, session: State<'_, SteamSession>) -> Result<bool, String> {
    let mut current = session.0.lock().await;
    if current.is_none() {
        *current = web_session(&app).await?;
        if current.is_some() {
            log::info!("sesión de Steam recuperada");
        }
    }
    Ok(current.is_some())
}

/// Olvida la sesión y borra las cookies de Steam del perfil de WebView2, para que `restore_session` no la retome.
/// No la revoca en Steam: sólo deja de estar en este equipo.
#[tauri::command]
async fn logout(app: AppHandle, session: State<'_, SteamSession>) -> Result<(), String> {
    // El lock se queda hasta el final: así una renovación no vuelve a leer las cookies a medio borrar.
    let mut current = session.0.lock().await;
    *current = None;
    app.state::<PlaySessions>().lock().track(Vec::new());
    let w = app.get_webview_window("main").ok_or("no se encontró la ventana principal")?;
    for c in w.cookies().map_err(|e| e.to_string())? {
        if c.domain().is_some_and(|d| d.ends_with("steampowered.com") || d.ends_with("steamcommunity.com")) {
            w.delete_cookie(c).map_err(|e| e.to_string())?;
        }
    }
    log::info!("sesión de Steam cerrada");
    Ok(())
}

/// La sesión actual, renovada si al token le queda poco.
async fn live_session(app: &AppHandle, session: &SteamSession) -> Result<Session, String> {
    let mut current = session.0.lock().await;
    let s = current.as_mut().ok_or("no has iniciado sesión en Steam")?;
    if s.expired() {
        *s = web_session(app).await?.ok_or("la sesión de Steam caducó; vuelve a iniciar sesión")?;
    }
    Ok(s.clone())
}

#[tauri::command]
async fn get_library(app: AppHandle, session: State<'_, SteamSession>) -> Result<Vec<Game>, String> {
    let s = live_session(&app, &session).await?;
    let games = library::fetch(&s).await.map_err(|e| e.to_string())?;
    log::info!("biblioteca cargada: {} juegos ({} de la familia)", games.len(), games.iter().filter(|g| !g.owned).count());
    Ok(games)
}

#[tauri::command]
async fn get_profile(app: AppHandle, session: State<'_, SteamSession>) -> Result<Profile, String> {
    let s = live_session(&app, &session).await?;
    profile::fetch(&s).await.map_err(|e| e.to_string())
}

/// Los logros de un juego, conseguidos y pendientes. Vacío si no tiene.
#[tauri::command]
async fn get_achievements(app: AppHandle, session: State<'_, SteamSession>, appid: u32) -> Result<Vec<Achievement>, String> {
    let s = live_session(&app, &session).await?;
    achievements::fetch(&s, appid).await.map_err(|e| {
        log::warn!("no se pudieron cargar los logros de {appid}: {e}");
        e.to_string()
    })
}

/// Las imágenes de un juego en la tienda, para cuando la URL fija del CDN no existe.
#[tauri::command]
async fn get_art(appid: u32) -> Result<Art, String> {
    art::fetch(appid).await.map_err(|e| e.to_string())
}

/// Abre la página de OpenID de Steam y, cuando el usuario confirma, lo registra en el servidor.
#[tauri::command]
async fn register(app: AppHandle) -> Result<(), String> {
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    // Contenido remoto, como la ventana "steam": no va en `capabilities/`.
    let window = WebviewWindowBuilder::new(&app, "openid", WebviewUrl::External(users::login_url(SERVER)))
        .title("Unirme a SL2.0 con Steam")
        // La redirección al servidor no se carga: la respuesta de Steam se le manda desde aquí.
        .on_navigation(move |url| {
            if !users::is_return(SERVER, url) {
                return true;
            }
            let _ = tx.send(url.clone());
            false
        })
        .build()
        .map_err(|e| e.to_string())?;
    let response = loop {
        match tokio::time::timeout(Duration::from_secs(1), rx.recv()).await {
            Ok(r) => break r,
            Err(_) if app.get_webview_window("openid").is_none() => break None,
            Err(_) => {}
        }
    };
    let _ = window.destroy();
    let response = response.ok_or("no se confirmó la cuenta de Steam")?;
    let token = users::register(SERVER, &response).await.map_err(|e| e.to_string())?;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir)
        .and_then(|_| std::fs::write(dir.join(SERVER_TOKEN), token))
        .map_err(|e| format!("no se pudo guardar el token del servidor: {e}"))?;
    log::info!("registrado en el servidor");
    Ok(())
}

/// El token del servidor de la cuenta de Steam con sesión. `None` si todavía no se unió.
async fn server_token(app: &AppHandle, session: &SteamSession) -> Result<Option<String>, String> {
    let me = session.0.lock().await.as_ref().map(|s| s.steamid.clone()).ok_or("no has iniciado sesión en Steam")?;
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join(SERVER_TOKEN);
    // El token empieza con el steamid de quien se unió: si ahora la sesión es de otra cuenta de Steam, no vale.
    Ok(std::fs::read_to_string(path).ok().filter(|t| t.starts_with(&format!("{me}."))))
}

/// Si el servidor rechazó el token (`None`), lo borra para que la app vuelva a ofrecer unirse.
fn forget_rejected<T>(app: &AppHandle, r: steamlibrary_core::Result<Option<T>>) -> Result<Option<T>, String> {
    let r = r.map_err(|e| e.to_string())?;
    if r.is_none()
        && let Ok(dir) = app.path().app_data_dir()
    {
        let _ = std::fs::remove_file(dir.join(SERVER_TOKEN));
    }
    Ok(r)
}

/// Los usuarios registrados en el servidor. `None` si este usuario de Steam todavía no se unió.
#[tauri::command]
async fn list_users(app: AppHandle, session: State<'_, SteamSession>) -> Result<Option<Vec<User>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::list(SERVER, &token).await)
}

/// Los juegos elegidos en Descubrir. `None` si este usuario de Steam todavía no se unió.
#[tauri::command]
async fn get_picks(app: AppHandle, session: State<'_, SteamSession>) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::picks(SERVER, &token).await)
}

/// Guarda el estado de un juego en Descubrir, o lo quita con `status` nulo. Devuelve todos los elegidos.
#[tauri::command]
async fn set_pick(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    status: Option<String>,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::set_pick(SERVER, &token, appid, status.as_deref()).await)
}

/// Al cambiar la meta de horas, conserva varios juegos como terminados (`completed`) o hace que no cuenten (`unfinished`).
/// Devuelve todos los elegidos.
#[tauri::command]
async fn mark_picks(
    app: AppHandle,
    session: State<'_, SteamSession>,
    status: String,
    appids: Vec<u32>,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::mark_picks(SERVER, &token, &status, &appids).await)
}

/// Marca que un juego no cuenta como completado aunque pasó la meta de horas, o le quita la marca. Devuelve todos los elegidos.
#[tauri::command]
async fn set_unfinished(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    unfinished: bool,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::set_unfinished(SERVER, &token, appid, unfinished).await)
}

/// Marca un juego como fuera de juego (no se puede terminar), o le quita la marca. Devuelve todos los elegidos.
#[tauri::command]
async fn set_sidelined(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    sidelined: bool,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::set_sidelined(SERVER, &token, appid, sidelined).await)
}

/// Marca que el usuario volvería a jugar un juego (puede volver a salir en Descubrir), o le quita la marca. Devuelve todos
/// los elegidos.
#[tauri::command]
async fn set_replayable(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    replayable: bool,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::set_replayable(SERVER, &token, appid, replayable).await)
}

/// Marca un juego como terminado con su calificación y una reseña opcional. Devuelve todos los elegidos.
#[tauri::command]
async fn rate_game(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    verdict: Verdict,
    steam: bool,
    playtime: u32,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::rate(SERVER, &token, appid, &verdict, steam, playtime).await)
}

/// Edita una de las veces que se terminó un juego o, sin `id`, agrega otra. Devuelve todos los elegidos.
#[tauri::command]
async fn save_playthrough(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    id: Option<i64>,
    verdict: Verdict,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::save_playthrough(SERVER, &token, appid, id, &verdict).await)
}

/// Borra una de las veces que se terminó un juego, si no es la única. Devuelve todos los elegidos.
#[tauri::command]
async fn delete_playthrough(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    id: i64,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::delete_playthrough(SERVER, &token, appid, id).await)
}

/// Cada vez que el usuario terminó un juego de consola. `None` si todavía no se unió.
#[tauri::command]
async fn get_console(app: AppHandle, session: State<'_, SteamSession>) -> Result<Option<Vec<ConsoleRun>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::console(SERVER, &token).await)
}

/// Agrega una vez que se terminó un juego de consola. Devuelve todas.
#[tauri::command]
async fn add_console(
    app: AppHandle,
    session: State<'_, SteamSession>,
    game: ConsoleGame,
    verdict: Verdict,
) -> Result<Option<Vec<ConsoleRun>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::add_console(SERVER, &token, &game, &verdict).await)
}

/// Edita una de las veces que se terminó un juego de consola. Devuelve todas.
#[tauri::command]
async fn edit_console(
    app: AppHandle,
    session: State<'_, SteamSession>,
    id: i64,
    verdict: Verdict,
) -> Result<Option<Vec<ConsoleRun>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::edit_console(SERVER, &token, id, &verdict).await)
}

/// Borra una de las veces que se terminó un juego de consola. Devuelve todas.
#[tauri::command]
async fn delete_console(app: AppHandle, session: State<'_, SteamSession>, id: i64) -> Result<Option<Vec<ConsoleRun>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::delete_console(SERVER, &token, id).await)
}

/// Busca juegos de una consola en IGDB, a través del servidor. `None` si todavía no se unió.
#[tauri::command]
async fn search_console(
    app: AppHandle,
    session: State<'_, SteamSession>,
    console: String,
    query: String,
) -> Result<Option<Vec<ConsoleMatch>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::search_console(SERVER, &token, &console, &query).await)
}

/// Empieza una vuelta de un juego principal o secundario con su propia meta de horas; `playtime`, las horas totales (en
/// minutos) que tiene ahora. Devuelve todos los elegidos.
#[tauri::command]
async fn start_run(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    goal_hours: f64,
    playtime: u32,
) -> Result<Option<Vec<Pick>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::start_run(SERVER, &token, appid, goal_hours, playtime).await)
}

/// Publica la reseña en Steam, pública y a nombre del usuario. No la guarda en el servidor: eso es `rate_game`.
#[tauri::command]
async fn publish_steam_review(
    app: AppHandle,
    session: State<'_, SteamSession>,
    appid: u32,
    review: String,
    rating: f64,
    recommended: bool,
) -> Result<(), String> {
    let s = live_session(&app, &session).await?;
    let login = format!("{}%7C%7C{}", s.steamid, s.access_token);
    reviews::publish(&login, appid, &review, rating, recommended).await.map_err(|e| e.to_string())?;
    log::info!("reseña de {appid} publicada en Steam");
    Ok(())
}

/// Borra de Steam la reseña del usuario. Necesita la sesión de steamcommunity.com: si caducó, la renueva en una ventana oculta.
#[tauri::command]
async fn delete_steam_review(app: AppHandle, session: State<'_, SteamSession>, appid: u32) -> Result<(), String> {
    let login = {
        // El lock, como en `live_session`: que no haya dos ventanas "steam" a la vez.
        let _current = session.0.lock().await;
        match login_cookie(&app, COMMUNITY) {
            Some(c) => c,
            None => wait_for_login(&app, COMMUNITY, false)
                .await
                .ok_or("la sesión de Steam caducó; vuelve a iniciar sesión")?,
        }
    };
    reviews::delete(&login, appid).await.map_err(|e| e.to_string())?;
    log::info!("reseña de {appid} borrada de Steam");
    Ok(())
}

/// Guarda una acción de Descubrir en el historial del servidor. Sin unirse no hace nada.
#[tauri::command]
async fn log_action(
    app: AppHandle,
    session: State<'_, SteamSession>,
    action: String,
    appid: Option<u32>,
) -> Result<(), String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(()) };
    forget_rejected(&app, users::log_action(SERVER, &token, &action, appid).await).map(|_| ())
}

/// El historial de Descubrir. `None` si este usuario de Steam todavía no se unió.
#[tauri::command]
async fn get_actions(app: AppHandle, session: State<'_, SteamSession>) -> Result<Option<Vec<LoggedAction>>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    forget_rejected(&app, users::actions(SERVER, &token).await)
}

/// Manda al servidor lo que falte de lo jugado y de las sesiones, y devuelve las metas y lo jugado cada día.
/// `None` si este usuario de Steam todavía no se unió.
async fn refresh_playtime(app: &AppHandle) -> Result<Option<Playtime>, String> {
    let Some(token) = server_token(app, &app.state::<SteamSession>()).await? else { return Ok(None) };
    let me = token.split('.').next().unwrap_or_default();
    let state = app.state::<PlayDays>();
    let _one = state.refreshing.lock().await;
    let Some(mut remote) = forget_rejected(app, users::playtime(SERVER, &token).await)? else { return Ok(None) };
    let today = playtime::day_of(playtime::now());
    let (device, pending, sessions) = {
        let log = &state.lock().log;
        (log.device().to_owned(), log.pending(me), log.pending_sessions(me))
    };
    if !sessions.is_empty() {
        // Si falla se quedan para la próxima: no son motivo para no mostrar la meta.
        match users::sync_sessions(SERVER, &token, &device, &sessions).await {
            Ok(Some(())) => state.lock().log.forget_sessions(me, &sessions),
            Ok(None) => {}
            Err(e) => log::warn!("no se pudieron mandar las sesiones: {e}"),
        }
    }
    if !pending.is_empty() {
        let synced = users::sync_playtime(SERVER, &token, &device, &pending).await;
        let Some(updated) = forget_rejected(app, synced)? else { return Ok(None) };
        remote = updated;
        state.lock().log.forget(me, &pending, &today);
    }
    state.save();
    let mut days = state.lock();
    let all = days.log.merge(me, &remote);
    days.remote = Some((me.to_owned(), remote));
    Ok(Some(all))
}

/// Las metas y lo jugado cada día. `None` si este usuario de Steam todavía no se unió.
#[tauri::command]
async fn get_playtime(app: AppHandle) -> Result<Option<Playtime>, String> {
    refresh_playtime(&app).await
}

/// Cambia la meta desde hoy: minutos al día (0 la quita) y días por semana. Devuelve lo mismo que `get_playtime`.
#[tauri::command]
async fn set_goal(app: AppHandle, session: State<'_, SteamSession>, minutes: u32, days: u32) -> Result<Option<Playtime>, String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    let goal = Goal { day: playtime::day_of(playtime::now()), minutes, days };
    if forget_rejected(&app, users::set_goal(SERVER, &token, &goal).await)?.is_none() {
        return Ok(None);
    }
    // Lo que ya jugó hoy cuenta para la meta nueva: falta mandarlo.
    refresh_playtime(&app).await
}

/// Comparte el perfil con los demás usuarios, o deja de compartirlo con `None`. Sin unirse no hace nada.
#[tauri::command]
async fn share_profile(app: AppHandle, session: State<'_, SteamSession>, shared: Option<Shared>) -> Result<(), String> {
    let Some(token) = server_token(&app, &session).await? else { return Ok(()) };
    forget_rejected(&app, users::share(SERVER, &token, shared).await).map(|_| ())
}

/// El perfil que compartió otro usuario. `None` si no lo comparte o si este usuario de Steam todavía no se unió.
#[tauri::command]
async fn get_user_profile(
    app: AppHandle,
    session: State<'_, SteamSession>,
    steamid: String,
) -> Result<Option<SharedProfile>, String> {
    // Va en la ruta: que no pueda apuntar a otro endpoint del servidor.
    if steamid.is_empty() || !steamid.bytes().all(|b| b.is_ascii_digit()) {
        return Err("SteamID inválido".into());
    }
    let Some(token) = server_token(&app, &session).await? else { return Ok(None) };
    // `flatten` después de `forget_rejected`: un perfil sin compartir no es un token rechazado.
    forget_rejected(&app, users::profile_of(SERVER, &token, &steamid).await).map(Option::flatten)
}

/// El aviso de privacidad en su propia ventana (contenido remoto: no va en `capabilities/`).
/// Async porque en Windows crear una ventana desde un comando síncrono se traba.
#[tauri::command]
async fn open_privacy(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("privacy") {
        return w.set_focus().map_err(|e| e.to_string());
    }
    WebviewWindowBuilder::new(&app, "privacy", WebviewUrl::External(PRIVACY.parse().expect("la URL del aviso es fija")))
        .title("Aviso de privacidad de SL2.0")
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// El nombre de la app en el inicio de Windows. El desinstalador borra la entrada que se llame como `productName`.
/// En debug va aparte, para no cambiar la de la app instalada.
fn autostart_name(app: &AppHandle) -> String {
    let name = &app.package_info().name;
    if cfg!(debug_assertions) { format!("{name}-dev") } else { name.clone() }
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    autostart::is_enabled(&autostart_name(&app))
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let name = autostart_name(&app);
    if enabled {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        autostart::enable(&name, &exe)
    } else {
        autostart::disable(&name)
    }
    .map_err(|e| e.to_string())
}

/// La app manda el juego principal y el secundario con su progreso cada vez que cambian.
#[tauri::command]
fn track_slots(app: AppHandle, sessions: State<'_, PlaySessions>, play_days: State<'_, PlayDays>, slots: Vec<Slot>) {
    // Sólo quien se unió tiene juegos elegidos: son de la cuenta del token, que empieza con su steamid.
    let token = app.path().app_data_dir().ok().and_then(|dir| std::fs::read_to_string(dir.join(SERVER_TOKEN)).ok());
    play_days.lock().owner = token.and_then(|t| t.split('.').next().map(str::to_owned));
    sessions.lock().track(slots);
    LOADED.store(true, Ordering::Relaxed);
}

/// Prende o apaga el aviso al cumplir la meta del día.
#[tauri::command]
fn set_goal_toast(play_days: State<'_, PlayDays>, enabled: bool) {
    play_days.lock().goal_toast = enabled;
}

/// Consulta los juegos abiertos mientras viva el proceso y anota lo jugado cada día. Al cumplir la meta del día muestra su
/// aviso; al cerrarse un juego, avisa a la app (si tiene ventana) y muestra el de la sesión.
async fn watch_games(app: AppHandle) {
    let mut last = Instant::now();
    let (mut saved, mut synced) = (last, last);
    let mut was_playing = false;
    let mut goal_watch = GoalWatch::default();
    loop {
        // Son lecturas del registro, baratas: seguido, para que el aviso salga en cuanto Steam da el juego por cerrado.
        tokio::time::sleep(Duration::from_millis(250)).await;
        let elapsed = last.elapsed();
        last = Instant::now();
        let (ended, playing, open) = {
            let sessions = app.state::<PlaySessions>();
            let mut tracker = sessions.lock();
            let ended = tracker.tick(elapsed, sessions::is_running);
            let open = if saved.elapsed() >= SAVE_EVERY { tracker.open() } else { Vec::new() };
            (ended, tracker.playing(), open)
        };
        free_hidden(&app, playing.is_some()).await;
        let play_days = app.state::<PlayDays>();
        if !(ended.is_empty() && open.is_empty()) {
            let Days { log, owner, .. } = &mut *play_days.lock();
            if let Some(owner) = owner {
                for session in ended.iter().cloned().chain(open) {
                    log.record(owner, session.into());
                }
            }
        }
        let mut goal_met = None;
        if let Some(appid) = playing {
            let Days { log, owner, remote, goal_toast } = &mut *play_days.lock();
            if let Some(owner) = owner {
                let today = playtime::day_of(playtime::now());
                log.add(owner, &today, appid, elapsed);
                let remote = remote.as_ref().filter(|(of, _)| of == owner);
                let met = remote.and_then(|(_, remote)| log.goal_met(owner, remote, &today));
                goal_met = (goal_watch.crossed(&today, met) && *goal_toast).then_some(today);
            }
        } else {
            goal_watch = GoalWatch::default();
        }
        if let Some((day, playtime)) = goal_met.zip(play_days.known()) {
            log::info!("meta del día cumplida");
            if let Err(e) = goal_toast(&app, &GoalToast { day, playtime }).await {
                log::warn!("no se pudo mostrar el aviso de la meta: {e}");
            }
        }
        let stopped = was_playing && playing.is_none();
        was_playing = playing.is_some();
        if stopped || (was_playing && saved.elapsed() >= SAVE_EVERY) {
            saved = last;
            play_days.save();
        }
        if stopped || (was_playing && synced.elapsed() >= SYNC_EVERY) {
            synced = last;
            // Aparte: la red no debe frenar las consultas ni el aviso.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                match refresh_playtime(&app).await {
                    Ok(Some(all)) => drop(app.emit("playtime", &all)),
                    Ok(None) => {}
                    Err(e) => log::warn!("no se pudo mandar lo jugado cada día: {e}"),
                }
            });
        }
        for e in ended {
            log::info!("sesión de {} terminada: {} min", e.game.appid, e.session);
            let _ = app.emit("session-ended", &e);
            if let Err(e) = session_toast(&app, &e).await {
                log::warn!("no se pudo mostrar el aviso de la sesión: {e}");
            }
        }
    }
}

/// Lo que recibe la ventana del aviso (`ToastSession` en src/lib/sessions.ts).
#[derive(serde::Serialize)]
struct Toast<'a> {
    #[serde(flatten)]
    ended: &'a Ended,
    playtime: Option<Playtime>,
}

/// Destruye una ventana, si existe. `destroy` no espera a que se cierre, y mientras tanto no se puede crear otra con el mismo
/// label.
async fn destroy_window(app: &AppHandle, label: &str) {
    let Some(window) = app.get_webview_window(label) else { return };
    let _ = window.destroy();
    for _ in 0..50 {
        if app.get_webview_window(label).is_none() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

/// Abre la ventana de un aviso: transparente, siempre encima y sin tomar el foco. `script` le deja sus datos en `window`.
async fn toast_window(
    app: &AppHandle,
    label: &str,
    script: String,
    size: (f64, f64),
    position: (f64, f64),
) -> tauri::Result<WebviewWindow> {
    destroy_window(app, label).await;
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("SL2.0")
        .initialization_script(script)
        .inner_size(size.0, size.1)
        .position(position.0, position.1)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .build()?;
    // Se cierra sola (`close_session_toast`, `close_goal_toast`); esto es por si el frontend no carga, que taparía el borde
    // sin verse.
    let opened = window.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(60)).await;
        let _ = opened.destroy();
    });
    Ok(window)
}

/// Lo que recibe la ventana del aviso (`GoalReached` en src/lib/goals.ts).
#[derive(serde::Serialize)]
struct GoalToast {
    day: String,
    playtime: Playtime,
}

/// El aviso al cumplir la meta del día («El Cenit», `GoalToast` en el frontend): sale mientras se juega, en el borde superior
/// del monitor del juego, y los clics lo atraviesan.
async fn goal_toast(app: &AppHandle, toast: &GoalToast) -> Result<(), Box<dyn std::error::Error>> {
    const SIZE: (f64, f64) = (680.0, 330.0);
    let game = sessions::game_center().and_then(|(x, y)| app.monitor_from_point(x.into(), y.into()).ok().flatten());
    let monitor = match game {
        Some(monitor) => monitor,
        None => app.primary_monitor()?.ok_or("no hay monitor principal")?,
    };
    let scale = monitor.scale_factor();
    // El monitor completo, no el área sin barra de tareas: el juego suele taparla.
    let x = f64::from(monitor.position().x) + (f64::from(monitor.size().width) - SIZE.0 * scale) / 2.0;
    let y = f64::from(monitor.position().y);
    let script = format!("window.__GOAL__ = {}", serde_json::to_string(toast)?);
    let window = toast_window(app, "goal", script, SIZE, (x / scale, y / scale)).await?;
    window.set_ignore_cursor_events(true)?;
    // Con monitores de distinta escala, una posición lógica puede caer en otro monitor; la física no.
    window.set_position(PhysicalPosition::new(x, y))?;
    Ok(())
}

/// Cierra el aviso de la meta del día.
#[tauri::command]
fn close_goal_toast(app: AppHandle) {
    if let Some(w) = app.get_webview_window("goal") {
        let _ = w.destroy();
    }
}

/// El aviso de fin de sesión: una ventana transparente centrada en el borde inferior del escritorio («La Estela de Sesión»)
/// que no roba el foco (`SessionToast`). El aire extra permite que el póster, la onda Origami y las brasas respiren sin cortes.
async fn session_toast(app: &AppHandle, ended: &Ended) -> Result<(), Box<dyn std::error::Error>> {
    const SIZE: (f64, f64) = (700.0, 290.0);
    let monitor = app.primary_monitor()?.ok_or("no hay monitor principal")?;
    // Sin la barra de tareas: emerge centrado desde el horizonte inferior.
    let (area, scale) = (monitor.work_area(), monitor.scale_factor());
    let left = f64::from(area.position.x) / scale;
    let width = f64::from(area.size.width) / scale;
    let bottom = (f64::from(area.position.y) + f64::from(area.size.height)) / scale;
    let x = left + (width - SIZE.0) / 2.0;
    let toast = Toast { ended, playtime: app.state::<PlayDays>().last_week() };
    let script = format!("window.__SESSION__ = {}", serde_json::to_string(&toast)?);
    toast_window(app, "session", script, SIZE, (x, bottom - SIZE.1)).await?;
    Ok(())
}

/// Cierra el aviso de fin de sesión y, con `open`, abre la app.
#[tauri::command]
fn close_session_toast(app: AppHandle, open: bool) {
    if open {
        open_main(&app);
    }
    if let Some(w) = app.get_webview_window("session") {
        let _ = w.destroy();
    }
}

/// Dispara una vista previa de «La Estela de Sesión» en el escritorio (`main`, `secondary` o `goal`).
/// Async porque en Windows crear una ventana desde un comando síncrono se traba.
#[cfg(debug_assertions)]
#[tauri::command]
async fn preview_session_toast(app: AppHandle, kind: String) -> Result<(), String> {
    let ended = match kind.as_str() {
        "secondary" => Ended {
            game: Slot {
                appid: 2379780,
                name: "Balatro".into(),
                slot: "secondary".into(),
                minutes: 192,
                goal_hours: 10.0,
            },
            session: 90, added: 90, started: playtime::now(),
        },
        "goal" => Ended {
            game: Slot {
                appid: 1145350,
                name: "Hades II".into(),
                slot: "main".into(),
                minutes: 534,
                goal_hours: 10.0,
            },
            session: 85, added: 85, started: playtime::now(),
        },
        _ => Ended {
            game: Slot {
                appid: 1145350,
                name: "Hades II".into(),
                slot: "main".into(),
                minutes: 384,
                goal_hours: 10.0,
            },
            session: 90, added: 90, started: playtime::now(),
        },
    };
    session_toast(&app, &ended).await.map_err(|e| e.to_string())
}

/// Dispara una vista previa de «El Cenit»: un día cumplido, el que completa la semana (`week`) o uno `extra`.
#[cfg(debug_assertions)]
#[tauri::command]
async fn preview_goal_toast(app: AppHandle, kind: String) -> Result<(), String> {
    let day = |ago: u64| playtime::day_of(playtime::now() - Duration::from_secs(ago * 24 * 60 * 60));
    let played = |ago| playtime::Played { day: day(ago), appid: 1145350, seconds: 3600 };
    let playtime = Playtime {
        goals: vec![Goal { day: day(30), minutes: 60, days: if kind == "day" { 7 } else { 1 } }],
        // Los de semanas pasadas dan una racha.
        played: if kind == "week" { [21, 14, 7, 0].map(played).into() } else { [2, 1, 0].map(played).into() },
        hundred: Vec::new(),
    };
    goal_toast(&app, &GoalToast { day: day(0), playtime }).await.map_err(|e| e.to_string())
}

/// Si hay una versión publicada más nueva, pregunta y la instala. En Windows el instalador cierra la app.
async fn check_update(app: AppHandle) -> tauri_plugin_updater::Result<()> {
    let Some(update) = app.updater()?.check().await? else {
        return Ok(());
    };
    log::info!("actualización disponible: {}", update.version);
    app.dialog()
        .message(format!("Hay una versión nueva ({}). ¿Quieres instalarla ahora?", update.version))
        .title("Actualización disponible")
        .buttons(MessageDialogButtons::OkCancelCustom("Actualizar".into(), "Después".into()))
        .show(move |ok| {
            if ok {
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = update.download_and_install(|_, _| {}, || {}).await {
                        log::error!("no se pudo instalar la actualización: {e}");
                    }
                });
            }
        });
    Ok(())
}

/// Trae al frente la ventana principal o la crea. Sólo aquí se crea, y de una en una: dos aperturas seguidas harían dos.
/// En una tarea aparte porque en Windows crear una ventana desde un manejador de eventos se traba.
fn open_main(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut hidden = HIDDEN.lock().await;
        *hidden = None;
        if let Some(window) = app.get_webview_window("main") {
            let _ = AsRef::<Webview>::as_ref(&window).show();
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
            return;
        }
        LOADED.store(false, Ordering::Relaxed);
        let built = WebviewWindowBuilder::from_config(&app, &app.config().app.windows[0]).and_then(|b| b.build());
        drop(hidden);
        match built {
            Ok(window) => {
                // Nace oculta (`"visible": false`) y se muestra cuando el plugin ya la puso en su lugar, para que no se vea el salto.
                let _ = window.show();
                let _ = window.set_focus();
            }
            Err(e) => log::error!("no se pudo abrir la ventana principal: {e}"),
        }
        // Cada vez que se abre, no sólo al arrancar: el proceso puede llevar días en la bandeja.
        if let Err(e) = check_update(app).await {
            log::warn!("no se pudo buscar actualizaciones: {e}");
        }
    });
}

/// Al cerrar la ventana principal la oculta en vez de destruirla. `false` si hay que dejar que se destruya: la app no terminó de
/// cargar o hay un juego abierto, que necesita la memoria más que la app.
fn hide_main(app: &AppHandle) -> bool {
    if !LOADED.load(Ordering::Relaxed) || app.state::<PlaySessions>().lock().playing().is_some() {
        return false;
    }
    let (Some(window), Ok(mut hidden)) = (app.get_webview_window("main"), HIDDEN.try_lock()) else { return false };
    if window.hide().is_err() {
        return false;
    }
    // Aparte de la ventana: WebView2 no se entera de que está oculta y seguiría dibujando las animaciones.
    let _ = AsRef::<Webview>::as_ref(&window).hide();
    save_window(app);
    *hidden = Some(Instant::now());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // Si se congeló, reabrirla tiene que dar una nueva.
        let answered = Arc::new(Notify::new());
        let answer = answered.clone();
        let asked = window.eval_with_callback("1", move |_| answer.notify_one());
        if asked.is_err() || tokio::time::timeout(Duration::from_secs(3), answered.notified()).await.is_err() {
            log::warn!("la ventana principal no responde; se destruye");
            destroy_window(&app, "main").await;
            *hidden = None;
        }
    });
    true
}

/// Destruye la ventana principal si lleva oculta más de `KEEP_HIDDEN` o si se está jugando.
async fn free_hidden(app: &AppHandle, playing: bool) {
    // Si alguien más la está abriendo u ocultando, ya se verá en la siguiente vuelta.
    let Ok(mut hidden) = HIDDEN.try_lock() else { return };
    if hidden.is_some_and(|since| playing || since.elapsed() >= KEEP_HIDDEN) {
        log::info!("se destruye la ventana oculta para liberar memoria");
        destroy_window(app, "main").await;
        *hidden = None;
    }
}

/// El icono junto al reloj: clic izquierdo abre la app y clic derecho muestra el menú, la única forma de salir.
fn tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir SL2.0", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Salir de SL2.0", true, None::<&str>)?;
    TrayIconBuilder::new()
        .icon(app.default_window_icon().expect("el icono está en tauri.conf.json").clone())
        .tooltip("SL2.0")
        .menu(&Menu::with_items(app, &[&open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => open_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// Lo que se recuerda de la ventana principal entre aperturas.
const WINDOW_STATE: StateFlags = StateFlags::POSITION.union(StateFlags::SIZE).union(StateFlags::MAXIMIZED);

/// El plugin sólo escribe a disco al salir, y apagar el equipo con la app en la bandeja no pasa por ahí.
fn save_window(app: &AppHandle) {
    if let Err(e) = app.save_window_state(WINDOW_STATE) {
        log::warn!("no se pudo guardar la posición de la ventana: {e}");
    }
}

fn log_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    let level = if cfg!(debug_assertions) {
        log::LevelFilter::Debug
    } else {
        log::LevelFilter::Info
    };
    tauri_plugin_log::Builder::new()
        .targets([
            Target::new(TargetKind::LogDir {
                file_name: Some("steamlibrary".into()),
            }),
            Target::new(TargetKind::Stdout),
            Target::new(TargetKind::Webview),
        ])
        .level(level)
        .level_for("tao", log::LevelFilter::Warn)
        .level_for("wry", log::LevelFilter::Warn)
        .max_file_size(2_000_000)
        .rotation_strategy(RotationStrategy::KeepSome(5))
        .timezone_strategy(TimezoneStrategy::UseLocal)
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        // Debe ser el primer plugin: una segunda instancia sólo enfoca la primera.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| open_main(app)));

    // Puente para el MCP de Tauri (Claude Code). Sólo en debug y sólo localhost: el WebSocket no tiene auth.
    #[cfg(debug_assertions)]
    let builder = builder.plugin(
        tauri_plugin_mcp_bridge::Builder::new()
            .bind_address("127.0.0.1")
            .build(),
    );

    builder
        .plugin(log_plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(WINDOW_STATE)
                .with_filter(|label| label == "main")
                .build(),
        )
        .setup(|app| {
            log::info!("SL2.0 {} starting", app.package_info().version);
            tray(app)?;
            app.manage(PlayDays::load(app.path().app_data_dir()?.join(PLAY_DAYS)));
            open_main(app.handle());
            tauri::async_runtime::spawn(watch_games(app.handle().clone()));
            Ok(())
        })
        .manage(SteamSession::default())
        .manage(PlaySessions::default())
        .invoke_handler(tauri::generate_handler![login, restore_session, logout, get_library, get_profile, get_achievements, get_art, register, list_users, get_picks, set_pick, mark_picks, set_unfinished, set_sidelined, set_replayable, rate_game, save_playthrough, delete_playthrough, get_console, add_console, edit_console, delete_console, search_console, start_run, publish_steam_review, delete_steam_review, log_action, get_actions, get_playtime, set_goal, share_profile, get_user_profile, open_privacy, get_autostart, set_autostart, track_slots, set_goal_toast, close_session_toast, close_goal_toast, #[cfg(debug_assertions)] preview_session_toast, #[cfg(debug_assertions)] preview_goal_toast])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let RunEvent::ExitRequested { .. } = event {
                app.state::<PlayDays>().save();
            }
            if let RunEvent::WindowEvent { label, event: WindowEvent::CloseRequested { api, .. }, .. } = &event
                && label == "main"
                && hide_main(app)
            {
                api.prevent_close();
            }
            // Sin código: se destruyó la última ventana (y con ella WebView2, que es lo que gasta memoria) y sólo queda el proceso
            // de Rust con el icono de la bandeja. "Salir" y el actualizador sí traen código.
            if let RunEvent::ExitRequested { code: None, api, .. } = event {
                api.prevent_exit();
                save_window(app);
            }
        });
}

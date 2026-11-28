//! App Tauri de SteamLibrary. La lógica vive en `steamlibrary-core`.

use steamlibrary_core::{
    Error,
    auth::{self, Session},
    library::{self, Game},
};
use std::time::Duration;

use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, webview::PageLoadEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};
use tauri_plugin_updater::UpdaterExt;
use tokio::sync::Mutex;

/// El token vive del lado de Rust: nunca llega al webview de la app.
/// Mutex de tokio para no soltarlo mientras se renueva: así sólo hay una ventana "steam" a la vez.
#[derive(Default)]
struct SteamSession(Mutex<Option<Session>>);

const STORE: &str = "https://store.steampowered.com/";

/// Una cookie del perfil de WebView2, que comparten todas las ventanas (así sobrevive a reiniciar la app).
/// Sólo desde código async: en Windows leer cookies desde el hilo principal se traba.
fn cookie(app: &AppHandle, url: &str, name: &str) -> Option<String> {
    let cookies = app.get_webview_window("main")?.cookies_for_url(url.parse().ok()?);
    let cookies = cookies.inspect_err(|e| log::warn!("no se pudieron leer las cookies: {e}")).ok()?;
    cookies.into_iter().find(|c| c.name() == name).map(|c| c.value().to_owned())
}

fn login_cookie(app: &AppHandle) -> Option<String> {
    cookie(app, STORE, "steamLoginSecure").filter(|v| auth::fresh_cookie(v))
}

/// Abre Steam en su propia ventana (contenido remoto: no va en `capabilities/`) y espera una sesión vigente.
/// Visible es el login, hasta que el usuario cierre la ventana. Oculta es una renovación de 20 s como máximo.
async fn wait_for_login(app: &AppHandle, url: &str, visible: bool) -> Option<String> {
    let window = WebviewWindowBuilder::new(app, "steam", WebviewUrl::External(url.parse().ok()?))
        .title("Iniciar sesión en Steam")
        .visible(visible)
        .on_page_load(move |w, p| {
            // Renueva la cookie con el script de Steam (auth_refresh.js), como hace la tienda antes de que caduque.
            if !visible && p.event() == PageLoadEvent::Finished {
                let _ = w.eval("window.g_wapitRefresh?.()");
            }
        })
        .build()
        .inspect_err(|e| log::warn!("no se pudo abrir la ventana de Steam: {e}"))
        .ok()?;
    let attempts = if visible { u32::MAX } else { 20 };
    let mut found = None;
    for _ in 0..attempts {
        tokio::time::sleep(Duration::from_secs(1)).await;
        found = login_cookie(app);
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
    let fresh = match login_cookie(app) {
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

#[tauri::command]
async fn get_library(app: AppHandle, session: State<'_, SteamSession>) -> Result<Vec<Game>, String> {
    let s = {
        let mut current = session.0.lock().await;
        let s = current.as_mut().ok_or("no has iniciado sesión en Steam")?;
        if s.expired() {
            *s = web_session(&app).await?.ok_or("la sesión de Steam caducó; vuelve a iniciar sesión")?;
        }
        s.clone()
    };
    let games = library::fetch(&s).await.map_err(|e| e.to_string())?;
    log::info!("biblioteca cargada: {} juegos ({} de la familia)", games.len(), games.iter().filter(|g| !g.owned).count());
    Ok(games)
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
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }));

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
        .setup(|app| {
            log::info!("SteamLibrary {} starting", app.package_info().version);
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = check_update(handle).await {
                    log::warn!("no se pudo buscar actualizaciones: {e}");
                }
            });
            Ok(())
        })
        .manage(SteamSession::default())
        .invoke_handler(tauri::generate_handler![login, restore_session, get_library])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

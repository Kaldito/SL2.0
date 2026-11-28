//! App Tauri de SteamLibrary. La lógica vive en `steamlibrary-core`.

use steamlibrary_core::{
    auth::{self, Session},
    library::{self, Game},
};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};
use tauri_plugin_updater::UpdaterExt;
use tokio::sync::Mutex;

/// La sesión vive del lado de Rust (y su refresh token en el llavero del SO): los tokens nunca llegan al webview.
/// Mutex de tokio para no soltarlo mientras se renueva: dos renovaciones a la vez podrían invalidar el token guardado.
#[derive(Default)]
struct SteamSession(Mutex<Option<Session>>);

/// Manda por `on_qr` la URL del QR (y sus renovaciones) y termina cuando el usuario lo aprueba.
#[tauri::command]
async fn login(on_qr: Channel<String>, session: State<'_, SteamSession>) -> Result<(), String> {
    let s = auth::login_qr(|url| {
        let _ = on_qr.send(url.to_owned());
    })
    .await
    .map_err(|e| e.to_string())?;
    log::info!("sesión de Steam iniciada");
    *session.0.lock().await = Some(s);
    Ok(())
}

/// Al abrir la app: retoma la sesión guardada. `false` si hay que escanear el QR.
#[tauri::command]
async fn restore_session(session: State<'_, SteamSession>) -> Result<bool, String> {
    let mut current = session.0.lock().await;
    if current.is_none() {
        *current = auth::restore().await.map_err(|e| e.to_string())?;
        if current.is_some() {
            log::info!("sesión de Steam recuperada");
        }
    }
    Ok(current.is_some())
}

#[tauri::command]
async fn get_library(session: State<'_, SteamSession>) -> Result<Vec<Game>, String> {
    let s = {
        let mut current = session.0.lock().await;
        let s = current.as_mut().ok_or("no has iniciado sesión en Steam")?;
        if s.expired() {
            *s = auth::refresh(&s.refresh_token).await.map_err(|e| e.to_string())?;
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

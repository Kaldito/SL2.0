//! Lógica de SL2.0, independiente de Tauri.

pub mod achievements;
pub mod art;
pub mod auth;
pub mod autostart;
pub mod library;
pub mod playtime;
pub mod profile;
pub mod reviews;
pub mod sessions;
pub mod users;

use serde::{Deserialize, de::DeserializeOwned};

const API: &str = "https://api.steampowered.com";

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("error de red: {0}")]
    Http(reqwest::Error),
    /// Steam responde 200 aunque falle; el código real viene en la cabecera `x-eresult`.
    #[error("Steam rechazó la petición (EResult {0})")]
    Steam(i32),
    #[error("Steam devolvió un token que no se pudo leer")]
    BadToken,
    #[error("Steam no reconoció la sesión; vuelve a iniciar sesión")]
    NotLoggedIn,
    #[error("el servidor de SL2.0 respondió con error {0}")]
    Server(u16),
    #[error("{0}")]
    Review(String),
}

/// reqwest pone la URL en el mensaje, y la URL lleva el `access_token`: el error llega al webview.
impl From<reqwest::Error> for Error {
    fn from(e: reqwest::Error) -> Self {
        Error::Http(e.without_url())
    }
}

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Deserialize)]
struct Envelope<T> {
    response: T,
}

/// Envía una petición a la Web API de Steam y desempaqueta `{"response": ...}`.
async fn call<T: DeserializeOwned>(req: reqwest::RequestBuilder) -> Result<T> {
    let res = req.send().await?.error_for_status()?;
    let eresult = res
        .headers()
        .get("x-eresult")
        .and_then(|v| v.to_str().ok()?.parse().ok())
        .unwrap_or(1);
    if eresult != 1 {
        return Err(Error::Steam(eresult));
    }
    Ok(res.json::<Envelope<T>>().await?.response)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn los_errores_de_red_no_llevan_el_token() {
        // Nadie escucha en el puerto 1: falla al conectar sin salir a internet.
        let req = reqwest::Client::new().get("http://127.0.0.1:1/?access_token=secreto");
        let e = call::<()>(req).await.unwrap_err();
        assert!(matches!(e, Error::Http(_)));
        assert!(!e.to_string().contains("secreto"));
        assert!(!format!("{e:?}").contains("secreto"));
    }
}

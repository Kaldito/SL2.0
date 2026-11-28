//! Inicio de sesión en Steam con el QR de la app móvil (`IAuthenticationService`).

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::Deserialize;

use crate::{API, Error, Result, call};

/// Sesión de Steam. Sin `Debug` a propósito, para que los tokens no acaben en un log.
#[derive(Clone)]
pub struct Session {
    pub steamid: String,
    /// Dura alrededor de un día; se renueva con [`refresh`].
    pub access_token: String,
    /// Dura meses y es lo que se guarda en el llavero para no volver a pedir el QR.
    pub refresh_token: String,
    /// Cuándo caduca `access_token`, en segundos Unix.
    expires_at: u64,
}

impl Session {
    fn new(access_token: String, refresh_token: String) -> Result<Self> {
        let Claims { sub, exp } = claims(&access_token).ok_or(Error::BadToken)?;
        Ok(Self { steamid: sub, access_token, refresh_token, expires_at: exp })
    }

    /// Si al access token le queda menos de un minuto.
    pub fn expired(&self) -> bool {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
        now + 60 >= self.expires_at
    }
}

#[derive(Deserialize)]
struct Claims {
    /// SteamID64.
    sub: String,
    exp: u64,
}

fn claims(jwt: &str) -> Option<Claims> {
    let payload = URL_SAFE_NO_PAD.decode(jwt.split('.').nth(1)?).ok()?;
    serde_json::from_slice(&payload).ok()
}

#[derive(Deserialize)]
struct QrStart {
    client_id: String,
    challenge_url: String,
    request_id: String,
    interval: f32,
}

#[derive(Deserialize)]
struct Poll {
    new_client_id: Option<String>,
    new_challenge_url: Option<String>,
    access_token: Option<String>,
    refresh_token: Option<String>,
}

/// Espera a que el usuario apruebe el QR. `on_qr` recibe la URL del QR y cada renovación;
/// si caduca sin aprobarse, falla con [`Error::Steam`]. Guarda la sesión en el llavero.
pub async fn login_qr(mut on_qr: impl FnMut(&str)) -> Result<Session> {
    let http = reqwest::Client::new();
    let start: QrStart = call(
        http.post(format!("{API}/IAuthenticationService/BeginAuthSessionViaQR/v1/"))
            // platform_type 3 = MobileApp: con WebBrowser (2) Steam no deja renovar los tokens (AccessDenied).
            .form(&[("device_friendly_name", "SteamLibrary"), ("platform_type", "3")]),
    )
    .await?;
    on_qr(&start.challenge_url);

    let mut client_id = start.client_id;
    loop {
        tokio::time::sleep(Duration::from_secs_f32(start.interval)).await;
        let poll: Poll = call(
            http.post(format!("{API}/IAuthenticationService/PollAuthSessionStatus/v1/"))
                .form(&[("client_id", &client_id), ("request_id", &start.request_id)]),
        )
        .await?;
        if let Some(token) = poll.access_token {
            let s = Session::new(token, poll.refresh_token.ok_or(Error::BadToken)?)?;
            save(&s);
            return Ok(s);
        }
        if let Some(url) = poll.new_challenge_url {
            on_qr(&url);
        }
        if let Some(id) = poll.new_client_id {
            client_id = id;
        }
    }
}

/// Pide un access token sin QR. Steam puede rotar también el refresh token (el viejo deja de valer),
/// así la sesión no caduca si la app se abre de vez en cuando. Si ya no lo acepta, [`Error::Steam`].
pub async fn refresh(refresh_token: &str) -> Result<Session> {
    #[derive(Deserialize)]
    struct Refreshed {
        access_token: String,
        refresh_token: Option<String>,
    }
    let steamid = claims(refresh_token).ok_or(Error::BadToken)?.sub;
    let r: Refreshed = call(
        reqwest::Client::new()
            .post(format!("{API}/IAuthenticationService/GenerateAccessTokenForApp/v1/"))
            // renewal_type 1 = Allow: que Steam renueve el refresh token cuando le toque.
            .form(&[("refresh_token", refresh_token), ("steamid", &steamid), ("renewal_type", "1")]),
    )
    .await?;
    let s = Session::new(r.access_token, r.refresh_token.unwrap_or_else(|| refresh_token.to_owned()))?;
    save(&s);
    Ok(s)
}

/// La sesión guardada, renovada. `None` si no hay o Steam ya no la acepta.
pub async fn restore() -> Result<Option<Session>> {
    let token = match keyring()?.get_password() {
        Ok(t) => t,
        Err(keyring::Error::NoEntry) => return Ok(None),
        Err(e) => return Err(e.into()),
    };
    match refresh(&token).await {
        Err(e @ (Error::Steam(_) | Error::BadToken)) => {
            log::info!("se descarta la sesión guardada: {e}");
            let _ = keyring()?.delete_credential();
            Ok(None)
        }
        r => r.map(Some),
    }
}

/// En el llavero del SO (Credential Manager en Windows), no en un archivo.
fn keyring() -> Result<keyring::Entry> {
    Ok(keyring::Entry::new("SteamLibrary", "steam_refresh_token")?)
}

/// Si falla, la sesión sirve igual hasta cerrar la app; no vale la pena tumbar el login por eso.
fn save(s: &Session) {
    if let Err(e) = keyring().and_then(|k| Ok(k.set_password(&s.refresh_token)?)) {
        log::warn!("no se pudo guardar la sesión en el llavero: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn jwt(exp: u64) -> String {
        let payload = URL_SAFE_NO_PAD.encode(format!(r#"{{"iss":"steam","sub":"76561198000000001","aud":["web"],"exp":{exp}}}"#));
        format!("eyJhbGciOiJFZERTQSJ9.{payload}.firma")
    }

    #[test]
    fn lee_el_steamid_y_la_caducidad_del_jwt() {
        let s = Session::new(jwt(u64::MAX), "refresh".into()).unwrap();
        assert_eq!(s.steamid, "76561198000000001");
        assert!(!s.expired());
        assert!(Session::new(jwt(1), "refresh".into()).unwrap().expired());
        assert!(claims("no-es-un-jwt").is_none());
    }
}

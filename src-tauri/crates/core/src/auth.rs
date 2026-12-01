//! Sesión de Steam a partir del login web normal (la página oficial en un navegador embebido).
//! El navegador guarda las cookies y las renueva; aquí sólo se lee la cookie, cuyo JWT es el token de la Web API.

use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::Deserialize;

use crate::{API, Error, Result};

/// Sesión de Steam. Sin `Debug` a propósito, para que el token no acabe en un log.
#[derive(Clone)]
pub struct Session {
    pub steamid: String,
    /// El JWT de la cookie `steamLoginSecure`; dura alrededor de un día.
    pub access_token: String,
    /// Cuándo caduca `access_token`, en segundos Unix.
    expires_at: u64,
}

impl Session {
    fn new(access_token: String) -> Result<Self> {
        let Claims { sub, exp } = claims(&access_token).ok_or(Error::BadToken)?;
        Ok(Self { steamid: sub, access_token, expires_at: exp })
    }

    /// Si al token le queda menos de un minuto.
    pub fn expired(&self) -> bool {
        expired(self.expires_at)
    }
}

fn expired(exp: u64) -> bool {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    now + 60 >= exp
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

/// Si el valor de la cookie `steamLoginSecure` (`<steamid>%7C%7C<jwt>`) trae un token vigente.
pub fn fresh_cookie(steam_login_secure: &str) -> bool {
    steam_login_secure
        .split_once("%7C%7C")
        .and_then(|(_, jwt)| claims(jwt))
        .is_some_and(|c| !expired(c.exp))
}

/// La sesión a partir de la cookie `steamLoginSecure` del navegador: su JWT sirve como `access_token` de la Web API.
pub async fn session(steam_login_secure: &str) -> Result<Session> {
    let (_, jwt) = steam_login_secure.split_once("%7C%7C").ok_or(Error::BadToken)?;
    let session = Session::new(jwt.to_owned())?;
    // Una sesión revocada en Steam trae un JWT vigente: sólo la Web API la rechaza, con 401.
    let res = reqwest::Client::new()
        .get(format!("{API}/IPlayerService/GetPlayerLinkDetails/v1/"))
        .query(&[("access_token", session.access_token.as_str()), ("steamids[0]", &session.steamid)])
        .send()
        .await?;
    if res.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err(Error::NotLoggedIn);
    }
    res.error_for_status()?;
    Ok(session)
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
        let s = Session::new(jwt(u64::MAX)).unwrap();
        assert_eq!(s.steamid, "76561198000000001");
        assert!(!s.expired());
        assert!(Session::new(jwt(1)).unwrap().expired());
        assert!(claims("no-es-un-jwt").is_none());
    }

    #[test]
    fn la_cookie_vale_mientras_su_jwt_no_caduque() {
        assert!(fresh_cookie(&format!("76561198000000001%7C%7C{}", jwt(u64::MAX))));
        assert!(!fresh_cookie(&format!("76561198000000001%7C%7C{}", jwt(1))));
        assert!(!fresh_cookie("deleted"));
    }

    #[tokio::test]
    async fn una_cookie_sin_jwt_no_llega_a_steam() {
        assert!(matches!(session("deleted").await, Err(Error::BadToken)));
        assert!(matches!(session("76561198000000001%7C%7Cno-es-un-jwt").await, Err(Error::BadToken)));
    }
}

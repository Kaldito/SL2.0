//! La reseña pública del usuario en Steam. No hay Web API para publicarla ni para borrarla: se hace como el navegador,
//! con el formulario de la tienda y con el de la página de reseñas del perfil (en steamcommunity.com).

use std::time::{SystemTime, UNIX_EPOCH};

use reqwest::header::COOKIE;
use serde::Deserialize;

use crate::{Error, Result};

/// El texto que va a Steam: la reseña con la calificación al final, porque Steam sólo tiene «Recomendado» o no.
fn steam_text(review: &str, rating: f64) -> String {
    format!("{}\n\nCalificación: {rating}/5 ★", review.trim())
}

/// Un token anti-CSRF cualquiera: Steam sólo comprueba que el `sessionid` del formulario sea el de la cookie.
fn session_id() -> String {
    format!("{:024x}", SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos()))
}

/// `login`: la cookie `steamLoginSecure` del sitio al que va la petición.
fn cookies(login: &str, session_id: &str) -> String {
    format!("steamLoginSecure={login}; sessionid={session_id}")
}

#[derive(Deserialize)]
struct Posted {
    /// `true` o `1`.
    #[serde(default)]
    success: serde_json::Value,
    #[serde(rename = "strError", default)]
    error: Option<String>,
}

/// Lo que responde la tienda al publicar: `{"success": true}` o `{"success": false, "strError": "..."}`.
fn posted(body: &str) -> Result<()> {
    let p = serde_json::from_str::<Posted>(body).unwrap_or(Posted { success: false.into(), error: None });
    if p.success == true || p.success == 1 {
        return Ok(());
    }
    Err(Error::Review(match p.error.filter(|e| !e.is_empty()) {
        Some(e) => format!("Steam no publicó la reseña: {e}"),
        None => "Steam no publicó la reseña; vuelve a intentarlo".into(),
    }))
}

/// Publica en Steam la reseña de `appid`, pública y con la calificación al final. `store_login`: la cookie
/// `steamLoginSecure` de la tienda.
pub async fn publish(store_login: &str, appid: u32, review: &str, rating: f64, recommended: bool) -> Result<()> {
    let sid = session_id();
    let appid = appid.to_string();
    let body = reqwest::Client::new()
        .post("https://store.steampowered.com/friends/recommendgame")
        .header(COOKIE, cookies(store_login, &sid))
        .form(&[
            ("appid", appid.as_str()),
            ("steamworksappid", &appid),
            ("comment", &steam_text(review, rating)),
            ("rated_up", if recommended { "true" } else { "false" }),
            ("is_public", "true"),
            // Español de Latinoamérica: el idioma con el que Steam filtra las reseñas.
            ("language", "latam"),
            ("received_compensation", "0"),
            ("disable_comments", "0"),
            ("sessionid", &sid),
        ])
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;
    posted(&body)
}

/// Borra la reseña de `appid` en Steam, como el botón «Borrar» de la página de la reseña. `community_login`: la cookie
/// `steamLoginSecure` de steamcommunity.com (`<steamid>%7C%7C<jwt>`), que no es la de la tienda.
pub async fn delete(community_login: &str, appid: u32) -> Result<()> {
    let steamid = community_login
        .split_once("%7C%7C")
        .map(|(id, _)| id)
        .filter(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))
        .ok_or(Error::BadToken)?;
    let sid = session_id();
    let res = reqwest::Client::new()
        .post(format!("https://steamcommunity.com/profiles/{steamid}/recommended/"))
        .header(COOKIE, cookies(community_login, &sid))
        .form(&[("action", "delete"), ("sessionid", &sid), ("appid", &appid.to_string())])
        .send()
        .await?
        .error_for_status()?;
    // Sin sesión, Steam manda al login en vez de borrar.
    if res.url().path().starts_with("/login") {
        return Err(Error::NotLoggedIn);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_calificacion_va_al_final_del_texto() {
        assert_eq!(steam_text("  Buenísimo \n", 4.5), "Buenísimo\n\nCalificación: 4.5/5 ★");
        assert_eq!(steam_text("Meh", 3.0), "Meh\n\nCalificación: 3/5 ★");
    }

    #[test]
    fn lee_si_la_tienda_publico_la_resena() {
        assert!(posted(r#"{"success":true}"#).is_ok());
        assert!(posted(r#"{"success":1}"#).is_ok());
        let e = posted(r#"{"success":false,"strError":"You must own this product"}"#).unwrap_err();
        assert_eq!(e.to_string(), "Steam no publicó la reseña: You must own this product");
        // Sin sesión la tienda puede contestar con una página en vez de JSON.
        assert!(posted("<html>").is_err());
        assert!(posted(r#"{"success":2}"#).is_err());
    }

    #[test]
    fn el_sessionid_parece_el_de_steam() {
        let sid = session_id();
        assert_eq!(sid.len(), 24);
        assert!(sid.bytes().all(|b| b.is_ascii_hexdigit()));
    }

    #[tokio::test]
    async fn no_borra_sin_un_steamid_en_la_cookie() {
        assert!(matches!(delete("deleted", 400).await, Err(Error::BadToken)));
        assert!(matches!(delete("../x%7C%7Cjwt", 400).await, Err(Error::BadToken)));
    }
}

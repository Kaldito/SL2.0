//! Perfil de Steam de la cuenta con sesión: nombre y avatar.

use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};

use crate::{API, Error, Result, auth::Session, call};

#[derive(Serialize)]
pub struct Profile {
    pub name: String,
    /// URL del avatar grande (184×184).
    pub avatar: String,
}

#[derive(Deserialize)]
struct LinkDetails {
    accounts: Vec<Account>,
}

#[derive(Deserialize)]
struct Account {
    public_data: PublicData,
}

#[derive(Deserialize)]
struct PublicData {
    persona_name: String,
    /// SHA-1 del avatar en base64. Sin avatar propio no viene.
    sha_digest_avatar: Option<String>,
}

/// El signo de interrogación de Steam, para cuentas sin avatar.
const DEFAULT_AVATAR: &str = "fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb";

fn avatar_url(sha_digest_avatar: Option<&str>) -> String {
    let hex = sha_digest_avatar
        .and_then(|d| STANDARD.decode(d).ok())
        .filter(|b| b.iter().any(|&x| x != 0))
        .map(|b| b.iter().map(|x| format!("{x:02x}")).collect())
        .unwrap_or_else(|| DEFAULT_AVATAR.to_owned());
    format!("https://avatars.fastly.steamstatic.com/{hex}_full.jpg")
}

/// `GetPlayerSummaries` pide una API key; `GetPlayerLinkDetails` acepta el token de la sesión.
pub async fn fetch(session: &Session) -> Result<Profile> {
    let res: LinkDetails = call(
        reqwest::Client::new()
            .get(format!("{API}/IPlayerService/GetPlayerLinkDetails/v1/"))
            .query(&[("access_token", session.access_token.as_str()), ("steamids[0]", &session.steamid)]),
    )
    .await?;
    // 42 = EResult NoMatch: Steam no devolvió a nadie con ese steamid.
    let p = res.accounts.into_iter().next().ok_or(Error::Steam(42))?.public_data;
    Ok(Profile { avatar: avatar_url(p.sha_digest_avatar.as_deref()), name: p.persona_name })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_avatar_sale_del_hash_en_hexadecimal() {
        // base64 de los 20 bytes del hash por defecto.
        assert_eq!(
            avatar_url(Some("/vSef6fhmXMQ1wWyphWP+Nwc3+s=")),
            "https://avatars.fastly.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg"
        );
    }

    #[test]
    fn sin_hash_usa_el_avatar_por_defecto() {
        assert!(avatar_url(None).contains(DEFAULT_AVATAR));
        assert!(avatar_url(Some("AAAAAAAAAAAAAAAAAAAAAAAAAAA=")).contains(DEFAULT_AVATAR));
    }
}

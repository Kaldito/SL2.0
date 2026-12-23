//! Logros de un juego: los que tiene el juego, con sus iconos, y cuáles consiguió el usuario.

use std::{cmp::Reverse, collections::HashMap};

use serde::{Deserialize, Serialize};

use crate::{API, Result, auth::Session, call};

#[derive(Serialize)]
pub struct Achievement {
    pub id: String,
    pub name: String,
    /// Vacía si es un logro oculto que el usuario todavía no consigue.
    pub description: String,
    /// URL del icono: a color si lo consiguió, gris si no.
    pub icon: String,
    /// Porcentaje de jugadores que lo tienen.
    pub percent: f64,
    pub unlocked: bool,
    /// Cuándo lo consiguió, en segundos Unix. Steam no siempre lo sabe.
    pub unlocked_at: Option<i64>,
}

#[derive(Deserialize)]
struct GameAchievements {
    /// No viene si el juego no tiene logros.
    #[serde(default)]
    achievements: Vec<GameAchievement>,
}

#[derive(Deserialize)]
struct GameAchievement {
    internal_name: String,
    #[serde(default)]
    localized_name: String,
    #[serde(default)]
    localized_desc: String,
    #[serde(default)]
    icon: String,
    #[serde(default)]
    icon_gray: String,
    #[serde(default)]
    hidden: bool,
    /// Un número en texto: "78.1".
    #[serde(default)]
    player_percent_unlocked: String,
}

#[derive(Deserialize)]
struct PlayerEnvelope {
    playerstats: PlayerStats,
}

#[derive(Deserialize)]
struct PlayerStats {
    #[serde(default)]
    achievements: Vec<PlayerAchievement>,
}

#[derive(Deserialize)]
struct PlayerAchievement {
    apiname: String,
    achieved: u8,
    #[serde(default)]
    unlocktime: i64,
}

/// Primero los conseguidos, del más reciente al más viejo; luego los pendientes, del más común al más raro.
fn merge(appid: u32, game: Vec<GameAchievement>, player: Vec<PlayerAchievement>) -> Vec<Achievement> {
    let unlocked: HashMap<String, i64> =
        player.into_iter().filter(|p| p.achieved == 1).map(|p| (p.apiname, p.unlocktime)).collect();
    let mut all: Vec<Achievement> = game
        .into_iter()
        .map(|a| {
            let time = unlocked.get(&a.internal_name).copied();
            let icon = if time.is_some() { a.icon } else { a.icon_gray };
            Achievement {
                name: a.localized_name,
                description: if a.hidden && time.is_none() { String::new() } else { a.localized_desc },
                icon: format!("https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/{appid}/{icon}"),
                percent: a.player_percent_unlocked.parse().unwrap_or(0.0),
                unlocked: time.is_some(),
                unlocked_at: time.filter(|&t| t > 0),
                id: a.internal_name,
            }
        })
        .collect();
    all.sort_by(|a, b| {
        (!a.unlocked, Reverse(a.unlocked_at)).cmp(&(!b.unlocked, Reverse(b.unlocked_at))).then(b.percent.total_cmp(&a.percent))
    });
    all
}

/// Vacío si el juego no tiene logros.
pub async fn fetch(session: &Session, appid: u32) -> Result<Vec<Achievement>> {
    let http = reqwest::Client::new();
    let appid_text = appid.to_string();
    let game: GameAchievements = call(
        http.get(format!("{API}/IPlayerService/GetGameAchievements/v1/"))
            .query(&[("appid", appid_text.as_str()), ("language", "latam")]),
    )
    .await?;
    // Sin logros, `GetPlayerAchievements` responde con un error 400.
    if game.achievements.is_empty() {
        return Ok(Vec::new());
    }
    // No usa `call`: esta API no envuelve la respuesta en `response`.
    let player: PlayerEnvelope = http
        .get(format!("{API}/ISteamUserStats/GetPlayerAchievements/v1/"))
        .query(&[
            ("access_token", session.access_token.as_str()),
            // Vacía a propósito: vale el token, pero sin el parámetro Steam responde 400.
            ("key", ""),
            ("steamid", &session.steamid),
            ("appid", &appid_text),
        ])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(merge(appid, game.achievements, player.playerstats.achievements))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn junta_ordena_y_no_revela_los_ocultos() {
        let game: GameAchievements = serde_json::from_str(
            r#"{"achievements": [
                {"internal_name": "raro", "localized_name": "Raro", "localized_desc": "Secreto", "icon": "r.jpg", "icon_gray": "r_gray.jpg", "hidden": true, "player_percent_unlocked": "1.5"},
                {"internal_name": "comun", "localized_name": "Común", "localized_desc": "Fácil", "icon": "c.jpg", "icon_gray": "c_gray.jpg", "player_percent_unlocked": "78.1"},
                {"internal_name": "viejo", "localized_name": "Viejo", "icon": "v.jpg", "icon_gray": "v_gray.jpg", "player_percent_unlocked": "50"},
                {"internal_name": "nuevo", "localized_name": "Nuevo", "localized_desc": "Era oculto", "icon": "n.jpg", "icon_gray": "n_gray.jpg", "hidden": true, "player_percent_unlocked": "9"},
                {"internal_name": "sin_fecha", "icon": "s.jpg"}
            ]}"#,
        )
        .unwrap();
        let player: PlayerEnvelope = serde_json::from_str(
            r#"{"playerstats": {"steamID": "76561198000000001", "success": true, "achievements": [
                {"apiname": "raro", "achieved": 0, "unlocktime": 0},
                {"apiname": "viejo", "achieved": 1, "unlocktime": 1600000000},
                {"apiname": "nuevo", "achieved": 1, "unlocktime": 1700000000},
                {"apiname": "sin_fecha", "achieved": 1, "unlocktime": 0}
            ]}}"#,
        )
        .unwrap();

        let got = merge(400, game.achievements, player.playerstats.achievements);

        let ids: Vec<_> = got.iter().map(|a| a.id.as_str()).collect();
        assert_eq!(ids, ["nuevo", "viejo", "sin_fecha", "comun", "raro"]);
        assert_eq!(got[0].description, "Era oculto");
        assert!(got[0].icon.ends_with("/apps/400/n.jpg"));
        assert_eq!((got[2].unlocked, got[2].unlocked_at), (true, None));
        assert_eq!(got[4].description, "");
        assert!(got[4].icon.ends_with("/apps/400/r_gray.jpg"));
    }
}

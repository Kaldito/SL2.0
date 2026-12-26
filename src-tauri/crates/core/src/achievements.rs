//! Logros de un juego: los que tiene el juego, con sus iconos, y cuáles consiguió el usuario.

use std::{
    cmp::Reverse,
    collections::{HashMap, HashSet},
};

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
    /// Posición de su grupo: 0 es el juego base; los demás son DLC o actualizaciones, en el orden de Steam.
    pub group: usize,
    /// Nombre del grupo. Vacío en el juego base.
    pub group_name: String,
}

#[derive(Deserialize)]
struct GameAchievements {
    /// No viene si el juego no tiene logros.
    #[serde(default)]
    achievements: Vec<GameAchievement>,
    #[serde(default)]
    groups: Vec<Group>,
}

/// Un conjunto de logros. El 0 es el del juego base.
#[derive(Deserialize)]
struct Group {
    groupid: u32,
    /// El DLC al que pertenece; 0 si no es de un DLC (p. ej. una actualización gratis).
    #[serde(default)]
    dlcappid: u32,
    #[serde(default)]
    localized_name: String,
    #[serde(default)]
    order: i32,
}

/// Lo que la tienda sabe del usuario. Es la única lista de Steam que incluye sus DLC.
#[derive(Deserialize)]
struct UserData {
    #[serde(rename = "rgOwnedApps")]
    owned_apps: HashSet<u32>,
}

#[derive(Deserialize)]
struct GameAchievement {
    internal_name: String,
    #[serde(default)]
    internal_key: u32,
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
    #[serde(default)]
    groupid: u32,
}

/// Los que el usuario consiguió o lleva a medias.
#[derive(Deserialize)]
struct UserAchievements {
    /// No viene si no tiene ninguno.
    #[serde(default)]
    achievements: Vec<UserAchievement>,
}

#[derive(Deserialize)]
struct UserAchievement {
    /// El mismo de `GameAchievement`: aquí Steam no manda el nombre interno.
    #[serde(default)]
    internal_key: u32,
    /// No viene si sólo lleva progreso.
    #[serde(default)]
    unlocked: bool,
    #[serde(default)]
    unlock_time: i64,
}

/// Primero los conseguidos, del más reciente al más viejo; luego los pendientes, del más común al más raro.
fn merge(appid: u32, game: GameAchievements, player: Vec<UserAchievement>) -> Vec<Achievement> {
    let mut groups = game.groups;
    groups.retain(|g| g.groupid != 0);
    groups.sort_by_key(|g| (g.order, g.groupid));
    let unlocked: HashMap<u32, i64> =
        player.into_iter().filter(|p| p.unlocked).map(|p| (p.internal_key, p.unlock_time)).collect();
    let mut all: Vec<Achievement> = game
        .achievements
        .into_iter()
        .map(|a| {
            let time = unlocked.get(&a.internal_key).copied();
            let group = groups.iter().position(|g| g.groupid == a.groupid);
            let icon = if time.is_some() { a.icon } else { a.icon_gray };
            Achievement {
                name: a.localized_name,
                description: if a.hidden && time.is_none() { String::new() } else { a.localized_desc },
                icon: format!("https://shared.fastly.steamstatic.com/community_assets/images/apps/{appid}/{icon}"),
                percent: a.player_percent_unlocked.parse().unwrap_or(0.0),
                unlocked: time.is_some(),
                unlocked_at: time.filter(|&t| t > 0),
                group: group.map_or(0, |i| i + 1),
                group_name: group.map_or_else(String::new, |i| groups[i].localized_name.clone()),
                id: a.internal_name,
            }
        })
        .collect();
    all.sort_by(|a, b| {
        (!a.unlocked, Reverse(a.unlocked_at)).cmp(&(!b.unlocked, Reverse(b.unlocked_at))).then(b.percent.total_cmp(&a.percent))
    });
    all
}

/// Quita los logros de los DLC que el usuario no tiene.
/// shortcut: Steam no dice qué DLC presta la familia; ésos aparecen cuando el usuario consigue el primer logro del DLC.
fn without_missing_dlc(mut game: GameAchievements, player: &[UserAchievement], owned: &HashSet<u32>) -> GameAchievements {
    let unlocked: HashSet<u32> = player.iter().filter(|p| p.unlocked).map(|p| p.internal_key).collect();
    let played: HashSet<u32> =
        game.achievements.iter().filter(|a| unlocked.contains(&a.internal_key)).map(|a| a.groupid).collect();
    let missing: HashSet<u32> = game
        .groups
        .iter()
        .filter(|g| g.dlcappid != 0 && !owned.contains(&g.dlcappid) && !played.contains(&g.groupid))
        .map(|g| g.groupid)
        .collect();
    game.achievements.retain(|a| !missing.contains(&a.groupid));
    game
}

/// Los juegos y DLC que tiene el usuario, según la tienda.
async fn owned_apps(http: &reqwest::Client, session: &Session) -> Result<HashSet<u32>> {
    let data: UserData = http
        .get("https://store.steampowered.com/dynamicstore/userdata/")
        // La tienda no acepta `access_token`: quiere la cookie de la que salió.
        .header("Cookie", format!("steamLoginSecure={}%7C%7C{}", session.steamid, session.access_token))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(data.owned_apps)
}

/// Sin los de los DLC que el usuario no tiene. Vacío si el juego no tiene logros.
pub async fn fetch(session: &Session, appid: u32) -> Result<Vec<Achievement>> {
    let http = reqwest::Client::new();
    let appid_text = appid.to_string();
    let game: GameAchievements = call(
        http.get(format!("{API}/IPlayerService/GetGameAchievements/v1/"))
            .query(&[("appid", appid_text.as_str()), ("language", "latam")]),
    )
    .await?;
    if game.achievements.is_empty() {
        return Ok(Vec::new());
    }
    // No `ISteamUserStats/GetPlayerAchievements`: con el perfil en «Solo amigos» responde 403 hasta a su dueño.
    let player: UserAchievements = call(http.get(format!("{API}/IPlayerService/GetUserAchievements/v1/")).query(&[
        ("access_token", session.access_token.as_str()),
        ("steamid", &session.steamid),
        ("appid", &appid_text),
    ]))
    .await?;
    let player = player.achievements;
    let owned =
        if game.groups.iter().any(|g| g.dlcappid != 0) { owned_apps(&http, session).await? } else { HashSet::new() };
    let game = without_missing_dlc(game, &player, &owned);
    Ok(merge(appid, game, player))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn junta_ordena_y_no_revela_los_ocultos() {
        let game: GameAchievements = serde_json::from_str(
            r#"{"achievements": [
                {"internal_name": "raro", "internal_key": 1, "localized_name": "Raro", "localized_desc": "Secreto", "icon": "r.jpg", "icon_gray": "r_gray.jpg", "hidden": true, "player_percent_unlocked": "1.5", "groupid": 1},
                {"internal_name": "comun", "internal_key": 2, "localized_name": "Común", "localized_desc": "Fácil", "icon": "c.jpg", "icon_gray": "c_gray.jpg", "player_percent_unlocked": "78.1"},
                {"internal_name": "viejo", "internal_key": 3, "localized_name": "Viejo", "icon": "v.jpg", "icon_gray": "v_gray.jpg", "player_percent_unlocked": "50"},
                {"internal_name": "nuevo", "internal_key": 4, "localized_name": "Nuevo", "localized_desc": "Era oculto", "icon": "n.jpg", "icon_gray": "n_gray.jpg", "hidden": true, "player_percent_unlocked": "9", "groupid": 2},
                {"internal_name": "sin_fecha", "internal_key": 5, "icon": "s.jpg"}
            ], "groups": [
                {"groupid": 0},
                {"groupid": 1, "localized_name": "Segundo DLC", "order": 2},
                {"groupid": 2, "localized_name": "Primer DLC", "order": 1}
            ]}"#,
        )
        .unwrap();
        let player: UserAchievements = serde_json::from_str(
            r#"{"achievements": [
                {"internal_key": 1, "progress_int": 3},
                {"internal_key": 3, "unlocked": true, "unlock_time": 1600000000},
                {"internal_key": 4, "unlocked": true, "unlock_time": 1700000000},
                {"internal_key": 5, "unlocked": true, "unlock_time": 0}
            ]}"#,
        )
        .unwrap();

        let got = merge(400, game, player.achievements);

        let ids: Vec<_> = got.iter().map(|a| a.id.as_str()).collect();
        assert_eq!(ids, ["nuevo", "viejo", "sin_fecha", "comun", "raro"]);
        assert_eq!(got[0].description, "Era oculto");
        assert!(got[0].icon.ends_with("/apps/400/n.jpg"));
        assert_eq!((got[2].unlocked, got[2].unlocked_at), (true, None));
        assert_eq!(got[4].description, "");
        assert!(got[4].icon.ends_with("/apps/400/r_gray.jpg"));
        let groups: Vec<_> = got.iter().map(|a| (a.group, a.group_name.as_str())).collect();
        assert_eq!(groups, [(1, "Primer DLC"), (0, ""), (0, ""), (0, ""), (2, "Segundo DLC")]);
    }

    #[test]
    fn quita_los_logros_de_los_dlc_que_no_tiene() {
        let game: GameAchievements = serde_json::from_str(
            r#"{"achievements": [
                {"internal_name": "base", "internal_key": 6, "groupid": 0},
                {"internal_name": "gratis", "internal_key": 7, "groupid": 1},
                {"internal_name": "propio", "internal_key": 8, "groupid": 2},
                {"internal_name": "ajeno", "internal_key": 9, "groupid": 3},
                {"internal_name": "prestado_si", "internal_key": 10, "groupid": 4},
                {"internal_name": "prestado_no", "internal_key": 11, "groupid": 4}
            ], "groups": [
                {"groupid": 0, "dlcappid": 0},
                {"groupid": 1},
                {"groupid": 2, "dlcappid": 20},
                {"groupid": 3, "dlcappid": 30},
                {"groupid": 4, "dlcappid": 40}
            ]}"#,
        )
        .unwrap();
        let player: Vec<UserAchievement> = serde_json::from_str(
            r#"[{"internal_key": 9, "progress_int": 1}, {"internal_key": 10, "unlocked": true}]"#,
        )
        .unwrap();

        let got = without_missing_dlc(game, &player, &HashSet::from([20]));

        let ids: Vec<_> = got.achievements.iter().map(|a| a.internal_name.as_str()).collect();
        assert_eq!(ids, ["base", "gratis", "propio", "prestado_si", "prestado_no"]);
    }
}

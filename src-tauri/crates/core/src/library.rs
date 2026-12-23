//! Biblioteca completa: los juegos propios más los del préstamo familiar (Steam Families).

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::{API, Result, auth::Session, call};

/// También lo manda la app al servidor para compartir el perfil, y vuelve de ahí con el de otro usuario.
#[derive(Serialize, Deserialize)]
pub struct Game {
    pub appid: u32,
    pub name: String,
    /// `false` si el juego viene del préstamo familiar.
    pub owned: bool,
    /// Minutos que lo ha jugado el usuario.
    pub playtime: u32,
    /// Cuándo lo jugó por última vez, en segundos Unix. No se manda al servidor (ver `users::share`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_played: Option<i64>,
}

#[derive(Deserialize)]
struct OwnedGames {
    #[serde(default)]
    games: Vec<OwnedGame>,
}

#[derive(Deserialize)]
struct OwnedGame {
    appid: u32,
    #[serde(default)]
    name: String,
    /// En minutos.
    #[serde(default)]
    playtime_forever: u32,
    #[serde(default)]
    rtime_last_played: i64,
}

#[derive(Deserialize)]
struct FamilyGroup {
    family_groupid: Option<String>,
}

#[derive(Deserialize)]
struct SharedApps {
    #[serde(default)]
    apps: Vec<SharedApp>,
}

#[derive(Deserialize)]
struct SharedApp {
    appid: u32,
    #[serde(default)]
    name: String,
    owner_steamids: Vec<String>,
    /// 0 = se puede jugar, 1 = su licencia no se presta, 3 = juego gratis.
    exclude_reason: i32,
    /// Lo que lo ha jugado quien pide la lista (no el dueño), en minutos.
    #[serde(default)]
    rt_playtime: u32,
    #[serde(default)]
    rt_last_played: i64,
}

/// Steam manda 0 si nunca lo jugó y 86400 si lo jugó antes de que guardara la fecha.
fn last_played(seconds: i64) -> Option<i64> {
    (seconds > 86400).then_some(seconds)
}

/// Junta las dos listas, porque ninguna trae todo: `GetOwnedGames` no incluye la
/// familia, y `GetSharedLibraryApps` no incluye software (Wallpaper Engine) ni playtests.
fn merge(steamid: &str, owned: Vec<OwnedGame>, shared: Vec<SharedApp>) -> Vec<Game> {
    let mut games: HashMap<u32, Game> = owned
        .into_iter()
        .map(|g| {
            let last_played = last_played(g.rtime_last_played);
            (g.appid, Game { appid: g.appid, name: g.name, owned: true, playtime: g.playtime_forever, last_played })
        })
        .collect();
    for app in shared {
        let owned = app.owner_steamids.iter().any(|id| id == steamid);
        // Los tuyos se juegan siempre; los de otros, sólo si Steam deja prestarlos.
        if owned || app.exclude_reason == 0 {
            games
                .entry(app.appid)
                .or_insert(Game { appid: app.appid, name: app.name, owned, playtime: app.rt_playtime, last_played: last_played(app.rt_last_played) });
        }
    }
    let mut games: Vec<Game> = games.into_values().collect();
    games.sort_by_cached_key(|g| g.name.to_lowercase());
    games
}

pub async fn fetch(session: &Session) -> Result<Vec<Game>> {
    let http = reqwest::Client::new();
    let token = session.access_token.as_str();

    let owned: OwnedGames = call(http.get(format!("{API}/IPlayerService/GetOwnedGames/v1/")).query(&[
        ("access_token", token),
        ("steamid", &session.steamid),
        ("include_appinfo", "1"),
        ("include_played_free_games", "1"),
    ]))
    .await?;

    let family: FamilyGroup = call(
        http.get(format!("{API}/IFamilyGroupsService/GetFamilyGroupForUser/v1/"))
            .query(&[("access_token", token)]),
    )
    .await?;

    let shared = match family.family_groupid.filter(|id| id != "0") {
        Some(groupid) => {
            // include_excluded: con `false` Steam también quita juegos propios que sí se pueden jugar.
            let apps: SharedApps = call(
                http.get(format!("{API}/IFamilyGroupsService/GetSharedLibraryApps/v1/")).query(&[
                    ("access_token", token),
                    ("family_groupid", &groupid),
                    ("include_own", "true"),
                    ("include_excluded", "true"),
                    ("include_free", "true"),
                ]),
            )
            .await?;
            apps.apps
        }
        None => Vec::new(),
    };

    Ok(merge(&session.steamid, owned.games, shared))
}

#[cfg(test)]
mod tests {
    use super::*;

    const ME: &str = "76561198000000001";

    #[test]
    fn junta_propios_y_familia() {
        let owned: OwnedGames = serde_json::from_str(
            r#"{"game_count": 2, "games": [
                {"appid": 400, "name": "Portal", "playtime_forever": 577, "rtime_last_played": 1700000000},
                {"appid": 431960, "name": "Wallpaper Engine", "playtime_forever": 10, "rtime_last_played": 86400}
            ]}"#,
        )
        .unwrap();
        let shared: SharedApps = serde_json::from_str(
            r#"{"apps": [
                {"appid": 400, "name": "Portal", "owner_steamids": ["76561198000000001"], "exclude_reason": 0},
                {"appid": 440, "name": "Team Fortress 2", "owner_steamids": ["76561198000000001"], "exclude_reason": 3, "rt_playtime": 43},
                {"appid": 6850, "name": "Hitman 2: Silent Assassin", "owner_steamids": ["76561198000000002"], "exclude_reason": 0, "rt_playtime": 120, "rt_last_played": 1600000000},
                {"appid": 252490, "name": "Rust", "owner_steamids": ["76561198000000002"], "exclude_reason": 1},
                {"appid": 1426210, "name": "It Takes Two", "owner_steamids": ["76561198000000002", "76561198000000001"], "exclude_reason": 1}
            ]}"#,
        )
        .unwrap();

        let games = merge(ME, owned.games, shared.apps);

        let got: Vec<(&str, bool, u32)> = games.iter().map(|g| (g.name.as_str(), g.owned, g.playtime)).collect();
        assert_eq!(
            got,
            [
                ("Hitman 2: Silent Assassin", false, 120),
                ("It Takes Two", true, 0),
                ("Portal", true, 577),
                ("Team Fortress 2", true, 43),
                ("Wallpaper Engine", true, 10),
            ]
        );
        let last: Vec<_> = games.iter().map(|g| g.last_played).collect();
        assert_eq!(last, [Some(1600000000), None, Some(1700000000), None, None]);
    }
}

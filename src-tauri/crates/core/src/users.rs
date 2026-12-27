//! La cuenta en el servidor de SL2.0 (`server/`): registro con Steam OpenID, lista de usuarios, juegos elegidos en Descubrir
//! y el perfil que cada usuario comparte con los demás.
//! El servidor es quien verifica con Steam la respuesta de OpenID; la app sólo se la reenvía.

use reqwest::{RequestBuilder, Response, StatusCode, Url, header::CONTENT_TYPE};
use serde::{Deserialize, Deserializer, Serialize, de::DeserializeOwned};

use crate::{
    Error, Result,
    library::Game,
    playtime::{Goal, PlaySession, Played, Remote},
};

#[derive(Serialize, Deserialize)]
pub struct User {
    pub steam_id: String,
    pub persona_name: String,
    pub avatar_url: Option<String>,
}

/// Un juego elegido, como lo manda `/picks` (ver `picksOf` en server/src/index.ts): su `status`, sus marcas, la calificación
/// de la última vez (`history` trae todas) y, si está en una vuelta con meta propia, `goal_hours` y `start_playtime` (minutos).
#[derive(Serialize, Deserialize)]
pub struct Pick {
    pub appid: u32,
    pub status: String,
    #[serde(default, deserialize_with = "flag")]
    pub replay: bool,
    #[serde(default, deserialize_with = "flag")]
    pub unfinished: bool,
    #[serde(default, deserialize_with = "flag")]
    pub sidelined: bool,
    #[serde(default, deserialize_with = "flag")]
    pub replayable: bool,
    pub rating: Option<f64>,
    pub review: Option<String>,
    #[serde(default, deserialize_with = "flag")]
    pub steam: bool,
    pub goal_hours: Option<f64>,
    pub start_playtime: Option<u32>,
    pub started_at: Option<i64>,
    #[serde(default, deserialize_with = "history")]
    pub history: Vec<Playthrough>,
}

/// Una vez que terminó el juego: su calificación y reseña, la meta de esa vuelta (`None` si no tenía una propia), los
/// minutos que jugó y cuándo (segundos Unix). Con `undated` no recuerda cuándo: `finished_at` es sólo cuándo lo registró.
#[derive(Serialize, Deserialize)]
pub struct Playthrough {
    #[serde(default)]
    pub id: i64,
    #[serde(default, deserialize_with = "flag")]
    pub undated: bool,
    pub rating: f64,
    pub review: Option<String>,
    pub goal_hours: Option<f64>,
    pub played: Option<u32>,
    pub started_at: Option<i64>,
    pub finished_at: i64,
}

/// D1 manda `history` como un arreglo en JSON dentro de una cadena (`null` si el juego sólo tiene marcas).
fn history<'de, D: Deserializer<'de>>(d: D) -> std::result::Result<Vec<Playthrough>, D::Error> {
    match Option::<String>::deserialize(d)? {
        Some(json) => serde_json::from_str(&json).map_err(serde::de::Error::custom),
        None => Ok(Vec::new()),
    }
}

/// D1 devuelve los booleanos como 0 y 1 (`null` en `steam` sin calificación).
fn flag<'de, D: Deserializer<'de>>(d: D) -> std::result::Result<bool, D::Error> {
    Ok(Option::<u8>::deserialize(d)? == Some(1))
}

fn return_to(server: &str) -> String {
    format!("{server}/openid/return")
}

/// La página de Steam donde el usuario confirma quién es. Al aceptar, Steam redirige a `return_to` con la respuesta firmada.
pub fn login_url(server: &str) -> Url {
    let return_to = return_to(server);
    Url::parse_with_params(
        "https://steamcommunity.com/openid/login",
        [
            ("openid.ns", "http://specs.openid.net/auth/2.0"),
            ("openid.mode", "checkid_setup"),
            ("openid.return_to", return_to.as_str()),
            ("openid.realm", server),
            ("openid.identity", "http://specs.openid.net/auth/2.0/identifier_select"),
            ("openid.claimed_id", "http://specs.openid.net/auth/2.0/identifier_select"),
        ],
    )
    .expect("la URL de OpenID es fija")
}

/// Si `url` es la redirección de Steam a `return_to`, que trae la respuesta de OpenID.
pub fn is_return(server: &str, url: &Url) -> bool {
    url.as_str().split(['?', '#']).next() == Some(return_to(server).as_str())
}

/// Cambia la respuesta de OpenID por el token del servidor.
pub async fn register(server: &str, response: &Url) -> Result<String> {
    let res = reqwest::Client::new()
        .post(format!("{server}/login"))
        .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(response.query().unwrap_or_default().to_owned())
        .send()
        .await?;
    if !res.status().is_success() {
        return Err(Error::Server(res.status().as_u16()));
    }
    Ok(res.text().await?)
}

/// Una petición con el token. `None` si el servidor ya no lo acepta (caducó o se borró la cuenta).
async fn authed(req: RequestBuilder, token: &str) -> Result<Option<Response>> {
    let res = req.bearer_auth(token).send().await?;
    match res.status() {
        StatusCode::UNAUTHORIZED => Ok(None),
        s if s.is_success() => Ok(Some(res)),
        s => Err(Error::Server(s.as_u16())),
    }
}

/// Como `authed`, leyendo el JSON de la respuesta.
async fn send<T: DeserializeOwned>(req: RequestBuilder, token: &str) -> Result<Option<T>> {
    match authed(req, token).await? {
        Some(res) => Ok(Some(res.json().await?)),
        None => Ok(None),
    }
}

/// Los usuarios registrados.
pub async fn list(server: &str, token: &str) -> Result<Option<Vec<User>>> {
    send(reqwest::Client::new().get(format!("{server}/users")), token).await
}

/// Los juegos que eligió este usuario.
pub async fn picks(server: &str, token: &str) -> Result<Option<Vec<Pick>>> {
    send(reqwest::Client::new().get(format!("{server}/picks")), token).await
}

/// Guarda el estado de un juego, o lo quita con `None`. Devuelve todos los juegos elegidos.
pub async fn set_pick(server: &str, token: &str, appid: u32, status: Option<&str>) -> Result<Option<Vec<Pick>>> {
    let url = format!("{server}/picks/{appid}");
    let client = reqwest::Client::new();
    let req = match status {
        Some(s) => client.put(url).body(s.to_owned()),
        None => client.delete(url),
    };
    send(req, token).await
}

#[derive(Serialize)]
struct Marked<'a> {
    status: &'a str,
    appids: &'a [u32],
}

/// Al cambiar la meta de horas: `completed` conserva esos juegos como terminados y `unfinished` hace que no cuenten como
/// completados. Devuelve todos los juegos elegidos.
pub async fn mark_picks(server: &str, token: &str, status: &str, appids: &[u32]) -> Result<Option<Vec<Pick>>> {
    send(reqwest::Client::new().put(format!("{server}/picks")).json(&Marked { status, appids }), token).await
}

/// Marca que un juego no cuenta como completado aunque pasó la meta de horas, o le quita la marca. Devuelve todos los
/// juegos elegidos.
pub async fn set_unfinished(server: &str, token: &str, appid: u32, unfinished: bool) -> Result<Option<Vec<Pick>>> {
    let url = format!("{server}/picks/{appid}/unfinished");
    let client = reqwest::Client::new();
    send(if unfinished { client.put(url) } else { client.delete(url) }, token).await
}

/// Marca un juego como fuera de juego (no se puede terminar), o le quita la marca. Devuelve todos los juegos elegidos.
pub async fn set_sidelined(server: &str, token: &str, appid: u32, sidelined: bool) -> Result<Option<Vec<Pick>>> {
    let url = format!("{server}/picks/{appid}/sidelined");
    let client = reqwest::Client::new();
    send(if sidelined { client.put(url) } else { client.delete(url) }, token).await
}

/// Marca que el usuario volvería a jugar un juego, o le quita la marca. Devuelve todos los juegos elegidos.
pub async fn set_replayable(server: &str, token: &str, appid: u32, replayable: bool) -> Result<Option<Vec<Pick>>> {
    let url = format!("{server}/picks/{appid}/replayable");
    let client = reqwest::Client::new();
    send(if replayable { client.put(url) } else { client.delete(url) }, token).await
}

/// Lo que el usuario dice de una vez que terminó un juego (el servidor lo valida). `finished_at` en segundos Unix; con
/// `undated` no recuerda cuándo. `played`, los minutos que le tomó, sólo en los de consola.
#[derive(Serialize, Deserialize)]
pub struct Verdict {
    pub rating: f64,
    pub review: Option<String>,
    pub finished_at: Option<i64>,
    pub undated: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub played: Option<u32>,
}

#[derive(Serialize)]
struct Review<'a> {
    #[serde(flatten)]
    verdict: &'a Verdict,
    steam: bool,
    playtime: u32,
}

/// Marca un juego como terminado con su calificación y una reseña opcional. `steam`: si también se publicó en Steam; `playtime`: sus horas totales en minutos, para guardar cuánto jugó. Devuelve todos los juegos elegidos.
pub async fn rate(
    server: &str,
    token: &str,
    appid: u32,
    verdict: &Verdict,
    steam: bool,
    playtime: u32,
) -> Result<Option<Vec<Pick>>> {
    let body = Review { verdict, steam, playtime };
    send(reqwest::Client::new().put(format!("{server}/picks/{appid}/review")).json(&body), token).await
}

/// Edita una de las veces que terminó un juego o, sin `id`, agrega otra. Devuelve todos los juegos elegidos.
pub async fn save_playthrough(server: &str, token: &str, appid: u32, id: Option<i64>, verdict: &Verdict) -> Result<Option<Vec<Pick>>> {
    let url = format!("{server}/picks/{appid}/playthroughs");
    let client = reqwest::Client::new();
    let req = match id {
        Some(id) => client.put(format!("{url}/{id}")),
        None => client.post(url),
    };
    send(req.json(verdict), token).await
}

/// Borra una de las veces que terminó un juego (el servidor no deja borrar la única). Devuelve todos los juegos elegidos.
pub async fn delete_playthrough(server: &str, token: &str, appid: u32, id: i64) -> Result<Option<Vec<Pick>>> {
    send(reqwest::Client::new().delete(format!("{server}/picks/{appid}/playthroughs/{id}")), token).await
}

/// Una vez que terminó un juego de consola, como la manda `/console`. `cover` es el `image_id` de la portada en IGDB; con
/// `undated`, `finished_at` es sólo cuándo lo registró. `played`, los minutos que le tomó, si los sabe.
#[derive(Serialize, Deserialize)]
pub struct ConsoleRun {
    pub id: i64,
    #[serde(flatten)]
    pub game: ConsoleGame,
    pub rating: f64,
    pub review: Option<String>,
    pub played: Option<u32>,
    pub finished_at: i64,
    #[serde(default, deserialize_with = "flag")]
    pub undated: bool,
}

/// Un juego de consola de IGDB. `console`: dónde lo jugó (`CONSOLES` en server/src/index.ts).
#[derive(Serialize, Deserialize)]
pub struct ConsoleGame {
    pub igdb_id: u32,
    pub console: String,
    pub name: String,
    pub cover: Option<String>,
}

/// Un resultado de la búsqueda; `year`, cuándo salió.
#[derive(Serialize, Deserialize)]
pub struct ConsoleMatch {
    pub igdb_id: u32,
    pub name: String,
    pub cover: Option<String>,
    pub year: Option<i32>,
}

#[derive(Serialize)]
struct NewConsoleRun<'a> {
    #[serde(flatten)]
    game: &'a ConsoleGame,
    #[serde(flatten)]
    verdict: &'a Verdict,
}

/// Cada vez que este usuario terminó un juego de consola.
pub async fn console(server: &str, token: &str) -> Result<Option<Vec<ConsoleRun>>> {
    send(reqwest::Client::new().get(format!("{server}/console")), token).await
}

/// Agrega una vez que terminó un juego de consola. Responde como `console`.
pub async fn add_console(server: &str, token: &str, game: &ConsoleGame, verdict: &Verdict) -> Result<Option<Vec<ConsoleRun>>> {
    let req = reqwest::Client::new().post(format!("{server}/console")).json(&NewConsoleRun { game, verdict });
    send(req, token).await
}

/// Edita una de las veces que terminó un juego de consola. Responde como `console`.
pub async fn edit_console(server: &str, token: &str, id: i64, verdict: &Verdict) -> Result<Option<Vec<ConsoleRun>>> {
    send(reqwest::Client::new().put(format!("{server}/console/{id}")).json(verdict), token).await
}

/// Borra una de las veces que terminó un juego de consola. Responde como `console`.
pub async fn delete_console(server: &str, token: &str, id: i64) -> Result<Option<Vec<ConsoleRun>>> {
    send(reqwest::Client::new().delete(format!("{server}/console/{id}")), token).await
}

/// Busca juegos de una consola en IGDB, a través del servidor.
pub async fn search_console(server: &str, token: &str, console: &str, query: &str) -> Result<Option<Vec<ConsoleMatch>>> {
    let req = reqwest::Client::new().get(format!("{server}/console/search")).query(&[("console", console), ("q", query)]);
    send(req, token).await
}

#[derive(Serialize)]
struct Run {
    goal_hours: f64,
    playtime: u32,
}

/// Empieza una vuelta de un juego que es principal o secundario: su meta de horas y las horas totales (en minutos) que
/// tiene ahora, desde las que se mide el progreso. Devuelve todos los juegos elegidos.
pub async fn start_run(server: &str, token: &str, appid: u32, goal_hours: f64, playtime: u32) -> Result<Option<Vec<Pick>>> {
    let req = reqwest::Client::new().put(format!("{server}/picks/{appid}/run")).json(&Run { goal_hours, playtime });
    send(req, token).await
}

#[derive(Serialize)]
struct Action<'a> {
    action: &'a str,
    appid: Option<u32>,
}

/// Guarda una acción de Descubrir en el historial del usuario (el servidor valida el nombre).
pub async fn log_action(server: &str, token: &str, action: &str, appid: Option<u32>) -> Result<Option<()>> {
    let req = reqwest::Client::new().post(format!("{server}/actions")).json(&Action { action, appid });
    Ok(authed(req, token).await?.map(|_| ()))
}

/// Una acción del historial. `created_at` en segundos Unix.
#[derive(Serialize, Deserialize)]
pub struct LoggedAction {
    pub action: String,
    pub appid: Option<u32>,
    pub created_at: i64,
}

/// Las últimas acciones de este usuario, de la más reciente a la más vieja.
pub async fn actions(server: &str, token: &str) -> Result<Option<Vec<LoggedAction>>> {
    send(reqwest::Client::new().get(format!("{server}/actions")), token).await
}

/// Las metas de este usuario y lo que ha jugado cada día.
pub async fn playtime(server: &str, token: &str) -> Result<Option<Remote>> {
    send(reqwest::Client::new().get(format!("{server}/playtime")), token).await
}

#[derive(Serialize)]
struct Sync<'a> {
    device: &'a str,
    played: &'a [Played],
}

/// Manda el total que jugó en este equipo cada día a cada juego. Responde como `playtime`.
pub async fn sync_playtime(server: &str, token: &str, device: &str, played: &[Played]) -> Result<Option<Remote>> {
    send(reqwest::Client::new().put(format!("{server}/playtime")).json(&Sync { device, played }), token).await
}

#[derive(Serialize)]
struct Sessions<'a> {
    device: &'a str,
    sessions: &'a [PlaySession],
}

/// Manda las sesiones de este equipo, con el progreso que llevaba cada juego.
pub async fn sync_sessions(server: &str, token: &str, device: &str, sessions: &[PlaySession]) -> Result<Option<()>> {
    let req = reqwest::Client::new().put(format!("{server}/sessions")).json(&Sessions { device, sessions });
    Ok(authed(req, token).await?.map(|_| ()))
}

/// Pone la meta que vale desde `goal.day`. Responde como `playtime`.
pub async fn set_goal(server: &str, token: &str, goal: &Goal) -> Result<Option<Remote>> {
    send(reqwest::Client::new().put(format!("{server}/goal")).json(goal), token).await
}

/// Lo que el usuario comparte con los demás: su biblioteca (con la de la familia) y sus horas para contar un juego como completado.
#[derive(Serialize, Deserialize)]
pub struct Shared {
    pub completed_hours: f64,
    pub games: Vec<Game>,
}

impl Shared {
    /// Quita lo que no está en el aviso de privacidad: cuándo jugó cada juego no sale de su computadora.
    fn for_server(mut self) -> Self {
        for g in &mut self.games {
            g.last_played = None;
        }
        self
    }
}

/// Comparte el perfil con los demás usuarios, o deja de compartirlo con `None` (el servidor borra la biblioteca).
pub async fn share(server: &str, token: &str, shared: Option<Shared>) -> Result<Option<()>> {
    let url = format!("{server}/profile");
    let client = reqwest::Client::new();
    let req = match shared {
        Some(s) => client.put(url).json(&s.for_server()),
        None => client.delete(url),
    };
    Ok(authed(req, token).await?.map(|_| ()))
}

/// El perfil que compartió otro usuario.
#[derive(Serialize, Deserialize)]
pub struct SharedProfile {
    #[serde(flatten)]
    pub shared: Shared,
    pub picks: Vec<Pick>,
    pub actions: Vec<LoggedAction>,
    #[serde(default)]
    pub console: Vec<ConsoleRun>,
}

/// El perfil de otro usuario. `Some(None)` si no lo comparte.
pub async fn profile_of(server: &str, token: &str, steamid: &str) -> Result<Option<Option<SharedProfile>>> {
    send(reqwest::Client::new().get(format!("{server}/users/{steamid}")), token).await
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    #[test]
    fn steam_vuelve_al_return_to_del_servidor() {
        let server = "http://127.0.0.1:8787";
        let login = login_url(server);
        let params: HashMap<_, _> = login.query_pairs().collect();
        assert_eq!(params["openid.return_to"], "http://127.0.0.1:8787/openid/return");
        assert_eq!(params["openid.realm"], server);

        let back = Url::parse("http://127.0.0.1:8787/openid/return?openid.mode=id_res&openid.sig=x").unwrap();
        assert!(is_return(server, &back));
        assert!(!is_return(server, &login));
        assert!(!is_return(server, &Url::parse("http://127.0.0.1:8787/openid/returned").unwrap()));
        assert!(!is_return(server, &Url::parse("https://otra.web/openid/return?openid.mode=id_res").unwrap()));
    }

    #[test]
    fn al_compartir_no_manda_cuando_jugo() {
        let shared: Shared = serde_json::from_str(
            r#"{"completed_hours": 20, "games": [{"appid": 570, "name": "Dota 2", "owned": true, "playtime": 60, "last_played": 1700000000}]}"#,
        )
        .unwrap();
        assert_eq!(shared.games[0].last_played, Some(1700000000));
        assert!(!serde_json::to_string(&shared.for_server()).unwrap().contains("last_played"));
    }

    #[test]
    fn calificar_manda_la_fecha_junto_a_lo_demas() {
        let verdict = Verdict { rating: 4.5, review: None, finished_at: Some(1560000000), undated: false, played: None };
        assert_eq!(
            serde_json::to_value(Review { verdict: &verdict, steam: false, playtime: 60 }).unwrap(),
            serde_json::json!({"rating": 4.5, "review": null, "finished_at": 1560000000, "undated": false, "steam": false, "playtime": 60})
        );
    }

    #[test]
    fn lee_y_manda_los_juegos_de_consola() {
        let shared = r#"{"completed_hours": 20, "games": [], "picks": [], "actions": [], "console": [
            {"id": 3, "igdb_id": 7334, "console": "ps5", "name": "Bloodborne", "cover": "co1rba", "rating": 5, "review": null, "played": 2130, "finished_at": 9, "undated": 1}]}"#;
        let run = serde_json::from_str::<SharedProfile>(shared).unwrap().console.remove(0);
        assert!(run.undated && run.game.igdb_id == 7334 && run.played == Some(2130));

        let verdict = Verdict { rating: 5.0, review: None, finished_at: None, undated: true, played: run.played };
        assert_eq!(
            serde_json::to_value(NewConsoleRun { game: &run.game, verdict: &verdict }).unwrap(),
            serde_json::json!({"igdb_id": 7334, "console": "ps5", "name": "Bloodborne", "cover": "co1rba",
                               "rating": 5.0, "review": null, "finished_at": null, "undated": true, "played": 2130})
        );
    }

    #[test]
    fn lee_el_perfil_compartido_tal_como_lo_manda_el_servidor() {
        let p: Option<SharedProfile> = serde_json::from_str(
            r#"{"completed_hours": 20, "games": [{"appid": 570, "name": "Dota 2", "owned": false, "playtime": 60}],
                "picks": [{"appid": 570, "status": "main", "replay": 1, "goal_hours": 12.5, "start_playtime": 600, "started_at": 1,
                           "history": "[{\"rating\":4.0,\"review\":null,\"goal_hours\":null,\"played\":90,\"started_at\":null,\"finished_at\":2},{\"id\":7,\"undated\":1,\"rating\":3,\"review\":null,\"goal_hours\":null,\"played\":null,\"started_at\":null,\"finished_at\":3}]"}, {"appid": 400, "status": "completed", "rating": 4.5, "review": "Sí", "steam": 1},
                          {"appid": 620, "status": "completed", "replayable": 1, "rating": 3, "review": null, "steam": 0},
                          {"appid": 730, "status": "unfinished", "replay": 0, "unfinished": 1, "rating": null, "review": null, "steam": null},
                          {"appid": 440, "status": "sidelined", "replay": 0, "unfinished": 0, "sidelined": 1, "rating": null, "review": null, "steam": null}],
                "actions": [{"action": "suggest", "appid": null, "created_at": 1}]}"#,
        )
        .unwrap();
        let p = p.unwrap();
        assert_eq!(p.shared.completed_hours, 20.0);
        assert_eq!(p.shared.games[0].name, "Dota 2");
        assert_eq!(p.picks[0].status, "main");
        assert_eq!(p.picks[0].rating, None);
        assert_eq!(p.picks[1].rating, Some(4.5));
        assert!(!p.picks[0].steam && p.picks[1].steam && !p.picks[2].steam);
        assert!(p.picks[0].replay && !p.picks[1].replay);
        assert!(p.picks[3].unfinished && !p.picks[0].unfinished);
        assert!(p.picks[4].sidelined && !p.picks[3].sidelined);
        assert!(p.picks[2].replayable && !p.picks[1].replayable);
        assert_eq!((p.picks[0].goal_hours, p.picks[0].start_playtime), (Some(12.5), Some(600)));
        assert_eq!(p.picks[0].history[0].played, Some(90));
        assert!(!p.picks[0].history[0].undated && p.picks[0].history[1].undated);
        assert_eq!(p.picks[0].history[1].id, 7);
        assert!(p.picks[1].history.is_empty() && p.picks[1].goal_hours.is_none());
        // Lo manda así un servidor que todavía no guarda juegos de consola.
        assert!(p.console.is_empty());
        assert!(serde_json::from_str::<Option<SharedProfile>>("null").unwrap().is_none());
    }
}

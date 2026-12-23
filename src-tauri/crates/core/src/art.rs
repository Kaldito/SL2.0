//! Arte de un juego en la tienda. En los juegos nuevos la ruta lleva un hash y no se puede armar sólo con el `appid`.

use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{API, Result, call};

const CDN: &str = "https://shared.fastly.steamstatic.com/store_item_assets";

/// URLs completas; `None` si el juego no tiene esa imagen.
#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Art {
    pub poster: Option<String>,
    pub header: Option<String>,
    pub capsule: Option<String>,
    pub hero: Option<String>,
}

#[derive(Deserialize)]
struct StoreItems {
    #[serde(default)]
    store_items: Vec<StoreItem>,
}

#[derive(Deserialize)]
struct StoreItem {
    /// No viene si el juego ya no está en la tienda.
    assets: Option<Assets>,
}

#[derive(Deserialize)]
struct Assets {
    /// `steam/apps/<appid>/${FILENAME}?t=<fecha>`
    asset_url_format: String,
    library_capsule: Option<String>,
    header: Option<String>,
    small_capsule: Option<String>,
    library_hero: Option<String>,
}

fn art(items: StoreItems) -> Art {
    let Some(a) = items.store_items.into_iter().next().and_then(|i| i.assets) else { return Art::default() };
    let url = |file: Option<String>| file.map(|f| format!("{CDN}/{}", a.asset_url_format.replace("${FILENAME}", &f)));
    Art { poster: url(a.library_capsule), header: url(a.header), capsule: url(a.small_capsule), hero: url(a.library_hero) }
}

/// Es pública: no necesita la sesión.
pub async fn fetch(appid: u32) -> Result<Art> {
    let input = json!({
        "ids": [{ "appid": appid }],
        "context": { "language": "english", "country_code": "US" },
        "data_request": { "include_assets": true },
    });
    let items = call(
        reqwest::Client::new()
            .get(format!("{API}/IStoreBrowseService/GetItems/v1/"))
            .query(&[("input_json", input.to_string())]),
    )
    .await?;
    Ok(art(items))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arma_las_urls_con_hash() {
        let items = serde_json::from_str(
            r#"{"store_items": [{"appid": 3527290, "assets": {
                "asset_url_format": "steam/apps/3527290/${FILENAME}?t=1797261619",
                "library_capsule": "480bd8/library_600x900.jpg",
                "header": "31bac6/header.jpg"
            }}]}"#,
        )
        .unwrap();
        let base = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/3527290";
        assert_eq!(
            art(items),
            Art {
                poster: Some(format!("{base}/480bd8/library_600x900.jpg?t=1797261619")),
                header: Some(format!("{base}/31bac6/header.jpg?t=1797261619")),
                ..Art::default()
            }
        );
    }

    #[test]
    fn sin_ficha_en_la_tienda_no_hay_arte() {
        for json in ["{}", r#"{"store_items": [{"appid": 1, "success": 15}]}"#] {
            assert_eq!(art(serde_json::from_str(json).unwrap()), Art::default());
        }
    }
}

import { invoke } from "@tauri-apps/api/core";

/**
 * URLs públicas del CDN de Steam para arte de juegos, derivadas sólo del `appid`.
 * En los juegos nuevos no existen (la ruta lleva un hash): cuando fallan, `requestArt` le pide las reales a la tienda.
 * Todos los componentes aplican fallback progresivo cuando un título (software, playtest o juego antiguo)
 * no tiene póster 2:3 o banner panorámico.
 */
const STEAM_CDN = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps";

export const steamPosterUrl = (appid: number) => `${STEAM_CDN}/${appid}/library_600x900.jpg`;
export const steamHeaderUrl = (appid: number) => `${STEAM_CDN}/${appid}/header.jpg`;
export const steamCapsuleUrl = (appid: number) => `${STEAM_CDN}/${appid}/capsule_231x87.jpg`;
export const steamHeroUrl = (appid: number) => `${STEAM_CDN}/${appid}/library_hero.jpg`;
export const steamLogoUrl = (appid: number) => `${STEAM_CDN}/${appid}/logo.png`;

/** Cadena ordenada de candidatos para portadas 2:3 y miniaturas horizontales. */
export const posterCandidates = (appid: number) => candidates(appid, steamPosterUrl(appid), "poster");
export const thumbnailCandidates = (appid: number) => candidates(appid, steamCapsuleUrl(appid), "capsule");
export const heroCandidates = (appid: number) => candidates(appid, steamHeroUrl(appid), "hero");
export const logoCandidates = (appid: number) => (appid < 0 ? [] : [steamLogoUrl(appid)]);

type Art = Record<"poster" | "header" | "capsule" | "hero", string | null>;

const knownArt = new Map<number, Art>();
const pendingArt = new Map<number, Promise<void>>();

function candidates(appid: number, fixed: string, kind: keyof Art) {
  const art = knownArt.get(appid);
  // De consola: Steam no tiene nada.
  if (appid < 0) return art?.[kind] ? [art[kind]] : [];
  return [fixed, art?.[kind], steamHeaderUrl(appid), art?.header].filter((url) => url != null);
}

/** Guarda la portada de IGDB de un juego de consola (`consoleGame`), que también hace de banner. */
export function registerCover(appid: number, cover: string | null) {
  const url = cover && `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${cover}.jpg`;
  knownArt.set(appid, { poster: url, header: null, capsule: url, hero: url });
}

/** Pide a la tienda el arte del juego, una vez por sesión; al resolverse, los candidatos ya lo incluyen. */
export function requestArt(appid: number): Promise<void> {
  if (knownArt.has(appid)) return Promise.resolve();
  let pending = pendingArt.get(appid);
  if (!pending) {
    // shortcut: una petición por juego; juntarlas (`GetItems` acepta varios) si Steam empieza a limitarlas.
    pending = invoke<Art>("get_art", { appid })
      .then((art) => void knownArt.set(appid, art))
      .catch((e) => console.warn(`sin arte de la tienda para ${appid}:`, e))
      .finally(() => pendingArt.delete(appid));
    pendingArt.set(appid, pending);
  }
  return pending;
}

/** Extrae 1–2 iniciales limpias para portadas de respaldo sin arte. */
export function gameMonogram(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

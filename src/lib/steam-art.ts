/**
 * URLs públicas del CDN de Steam para arte de juegos, derivadas sólo del `appid`.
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
export const posterCandidates = (appid: number) => [steamPosterUrl(appid), steamHeaderUrl(appid)];
export const thumbnailCandidates = (appid: number) => [steamCapsuleUrl(appid), steamHeaderUrl(appid)];
export const heroCandidates = (appid: number) => [steamHeroUrl(appid), steamHeaderUrl(appid)];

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

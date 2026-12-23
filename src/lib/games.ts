/** `playtime` en minutos; `last_played`, en segundos Unix, sólo si Steam lo sabe y es tu biblioteca. */
export type Game = { appid: number; name: string; owned: boolean; playtime: number; last_played?: number };

// Formato fijo: "." para decimales y "," para miles, sin importar el idioma del sistema.
export const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format;
export const hours = (minutes: number) => `${num(minutes / 60)} h`;

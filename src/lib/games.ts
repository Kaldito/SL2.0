import type { ConsoleGame } from "@/lib/console";

/**
 * `playtime` en minutos; `last_played`, en segundos Unix, sólo si Steam lo sabe y es tu biblioteca. Con `console` no es de Steam:
 * sólo sale en el Diario y su `appid` es negativo (`consoleGame`).
 */
export type Game = { appid: number; name: string; owned: boolean; playtime: number; last_played?: number; console?: ConsoleGame };

// Formato fijo: "." para decimales y "," para miles, sin importar el idioma del sistema.
export const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format;
export const hours = (minutes: number) => `${num(minutes / 60)} h`;

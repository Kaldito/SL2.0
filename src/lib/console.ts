import type { Game } from "@/lib/games";
import type { Pick } from "@/lib/picks";
import { registerCover } from "@/lib/steam-art";

/** Dónde se puede registrar un juego que no es de Steam (`CONSOLES` en server/src/index.ts). */
export const CONSOLES = { ps5: "PS5", xbox: "Xbox Series X|S", switch2: "Switch 2" } as const;
export type Console = keyof typeof CONSOLES;

/** Un juego de IGDB y la consola donde lo jugó. `cover` es el `image_id` de su portada. */
export type ConsoleGame = { igdb_id: number; console: Console; name: string; cover: string | null };

/** Un resultado de la búsqueda; `year`, cuándo salió. */
export type ConsoleMatch = Omit<ConsoleGame, "console"> & { year: number | null };

/** Una vez que terminó un juego de consola. `finished_at` en segundos Unix; `played`, los minutos que le tomó, si los sabe. */
export type ConsoleRun = ConsoleGame & {
  id: number;
  rating: number;
  review: string | null;
  played: number | null;
  finished_at: number;
  undated: boolean;
};

/** Como un `Game` de Steam para el Diario, con un `appid` negativo que sólo existe en la app: así no choca con uno de Steam. */
export function consoleGame({ igdb_id, console, name, cover }: ConsoleGame): Game {
  const appid = -(igdb_id * 10 + Object.keys(CONSOLES).indexOf(console));
  registerCover(appid, cover);
  return { appid, name, owned: false, playtime: 0, console: { igdb_id, console, name, cover } };
}

/**
 * Las veces que terminó juegos de consola (de la más vieja a la más nueva, como las manda el servidor), agrupadas como los
 * juegos calificados de Steam. El `id` de cada vez va en negativo: en el servidor son de otra tabla y pueden repetir el de una de Steam.
 */
export function consolePicks(runs: ConsoleRun[]) {
  const games = new Map<number, Game>();
  const picks = new Map<number, Pick & { history: NonNullable<Pick["history"]> }>();
  for (const { id, rating, review, played, finished_at, undated, ...rest } of runs) {
    const game = consoleGame(rest);
    games.set(game.appid, game);
    const history = picks.get(game.appid)?.history ?? [];
    history.push({ id: -id, undated, rating, review, finished_at, goal_hours: null, played, started_at: null });
    picks.set(game.appid, { appid: game.appid, status: "completed", rating, review, history });
  }
  return { games: [...games.values()], picks: [...picks.values()] };
}

import type { Game } from "@/lib/games";

export type Slot = "main" | "secondary";

/** Una vez que terminó el juego. `goal_hours` y `started_at` sólo si esa vuelta tenía meta propia; `played`, en minutos. */
export type Playthrough = {
  rating: number;
  review: string | null;
  goal_hours: number | null;
  played: number | null;
  started_at: number | null;
  /** Segundos Unix. */
  finished_at: number;
};

/**
 * Se guarda en el servidor. `banned` no vuelve a salir en las tiradas; `replay`, un principal o secundario ya terminado.
 * Uno terminado puede tener calificación (`rating`, de 1 a 5 en medias), reseña y `steam`, si la publicó en Steam: son los de
 * la última vez; `history` las trae todas, de la más vieja a la más nueva.
 */
export type Pick = {
  appid: number;
  status: Slot | "banned" | "completed" | "unfinished" | "sidelined";
  replay?: boolean;
  /** Pasó la meta de horas sin terminarlo; si no tiene otro estado, `status` es `unfinished`. */
  unfinished?: boolean;
  /** Fuera de juego: no se puede terminar y no cuenta como sin jugar, en curso ni completado; sin otro estado, `status` es `sidelined`. */
  sidelined?: boolean;
  /** Lo volvería a jugar: puede volver a salir en Descubrir aunque lo haya terminado o pasado su meta. */
  replayable?: boolean;
  rating?: number | null;
  review?: string | null;
  steam?: boolean;
  /** La vuelta en curso de un principal o secundario que ya había terminado o pasado su meta: la meta de esta vuelta. */
  goal_hours?: number | null;
  /** Las horas totales (en minutos) que tenía al empezar la vuelta: el progreso se mide desde ahí. */
  start_playtime?: number | null;
  history?: Playthrough[];
};

/** Está en una vuelta con meta propia. */
export const hasRun = (p?: Pick) => p?.goal_hours != null;

/** Al elegirlo se le pregunta una meta para esta vuelta: ya lo terminó o ya pasó la meta de horas, y no está ya en una. */
export const needsRun = (game: Game, pick: Pick | undefined, completedHours: number) =>
  !hasRun(pick) && (isFinished(pick) || (game.playtime >= completedHours * 60 && !pick?.unfinished));

/** Con qué se mide el progreso: los minutos y la meta de la vuelta en curso o, sin una, los totales y la meta de siempre. */
export function progressOf(game: Game, pick: Pick | undefined, completedHours: number) {
  return pick?.goal_hours != null
    ? { minutes: Math.max(0, game.playtime - (pick.start_playtime ?? 0)), goalHours: pick.goal_hours }
    : { minutes: game.playtime, goalHours: completedHours };
}

/** Lo terminó, aunque lo esté volviendo a jugar. */
export const isFinished = (p?: Pick) => p?.status === "completed" || Boolean(p?.replay);

/** El juego en ese espacio; si ya no está en la biblioteca, uno con sólo el `appid`. */
export function resolveSlot(games: Game[], picks: Pick[] | null | undefined, slot: Slot): Game | undefined {
  const pick = picks?.find((p) => p.status === slot);
  if (!pick) return undefined;
  return games.find((g) => g.appid === pick.appid) ?? {
    appid: pick.appid,
    name: `App ${pick.appid}`,
    owned: false,
    playtime: 0,
  };
}

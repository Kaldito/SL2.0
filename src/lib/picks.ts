import type { Game } from "@/lib/games";

export type Slot = "main" | "secondary";

/** Una vez que terminó el juego. `goal_hours` y `started_at` sólo si esa vuelta tenía meta propia; `played`, en minutos. */
export type Playthrough = {
  id: number;
  /** No recuerda cuándo lo terminó: `finished_at` es sólo cuándo lo registró. */
  undated?: boolean;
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
 * la última vez; `history` las trae todas, de la más vieja a la más nueva
 * (las que no tienen fecha van primero).
 */
export type Pick = {
  appid: number;
  status: Slot | "banned" | "completed" | "unfinished" | "sidelined";
  replay?: boolean;
  /** No cuenta como completado aunque pasó la meta de horas, y puede salir en Descubrir; si no tiene otro estado, `status` es `unfinished`. */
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

/** Cuántas veces terminado guarda el servidor por juego (`MAX_PLAYTHROUGHS` en server/src/index.ts). */
export const MAX_PLAYTHROUGHS = 20;

/** Lo que se contesta a «¿Cuándo lo terminaste?»; `day` es `AAAA-MM-DD` y sólo cuenta con `date`. */
export type FinishedWhen = { when: "today" | "date" | "unknown"; day: string };

/** El día local, como lo usa `<input type="date">`. */
export function dayOf(seconds: number) {
  const d = new Date(seconds * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const shortDay = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });

/** La respuesta como la espera el servidor, o `null` si la fecha falta o es futura. `original`: la vez que se edita. */
export function resolveFinished({ when, day }: FinishedWhen, original?: Playthrough) {
  if (when === "unknown") return { finished_at: null, undated: true };
  const now = Math.floor(Date.now() / 1000);
  if (when === "today") return { finished_at: now, undated: false };
  // Si no cambió el día conserva la hora, que ordena los del mismo día.
  if (original && dayOf(original.finished_at) === day) return { finished_at: original.finished_at, undated: false };
  // Mediodía: que otra zona horaria no la mueva de día.
  const noon = Math.floor(new Date(`${day}T12:00`).getTime() / 1000);
  // Escrita a mano puede venir incompleta o no existir (`2025-12`, `2026-02-31`), y `Date` la acepta como otro día.
  if (!(noon > 0) || dayOf(noon) !== day || day > dayOf(now)) return null;
  return { finished_at: Math.min(noon, now), undated: false };
}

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

/**
 * Cuánto lleva de la meta. `percent` sigue subiendo después de 100 y no dice 100 antes de llegar; `fill` es lo que se llena la
 * barra y `notch`, dónde queda la meta en ella cuando ya la pasó.
 */
export function goalProgress(minutes: number, goalHours: number) {
  const exact = goalHours > 0 ? (minutes / (goalHours * 60)) * 100 : 100;
  return { percent: Math.floor(exact), fill: Math.min(100, exact), notch: exact > 100 ? 10_000 / exact : null };
}

/** Lo terminó, aunque lo esté volviendo a jugar. */
export const isFinished = (p?: Pick) => p?.status === "completed" || Boolean(p?.replay);

/** Cuenta como completado: lo terminó o llegó a la meta de horas, salvo que haya elegido que no cuente o esté fuera de juego. */
export const isGameCompleted = (game: Game, pick: Pick | undefined, completedHours: number) =>
  !pick?.sidelined && (isFinished(pick) || (game.playtime >= completedHours * 60 && !pick?.unfinished));

/** Los que dejan de contar como completados, o empiezan a contar, si la meta pasa de `from` a `to` horas. */
export function changedByGoal(games: Game[], picks: Pick[] | null | undefined, from: number, to: number) {
  const pickByApp = new Map(picks?.map((p) => [p.appid, p]));
  return games.filter((g) => {
    const pick = pickByApp.get(g.appid);
    return isGameCompleted(g, pick, from) !== isGameCompleted(g, pick, to);
  });
}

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

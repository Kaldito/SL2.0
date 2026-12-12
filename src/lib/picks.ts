import type { Game } from "@/lib/games";

export type Slot = "main" | "secondary";

/**
 * Se guarda en el servidor. `banned` no vuelve a salir en las tiradas; `replay`, un principal o secundario ya terminado.
 * Uno terminado puede tener calificación (`rating`, de 1 a 5 en medias), reseña y `steam`, si la publicó en Steam.
 */
export type Pick = {
  appid: number;
  status: Slot | "banned" | "completed" | "unfinished" | "sidelined";
  replay?: boolean;
  /** Pasó la meta de horas sin terminarlo; si no tiene otro estado, `status` es `unfinished`. */
  unfinished?: boolean;
  /** Fuera de juego: no se puede terminar y no cuenta como sin jugar, en curso ni completado; sin otro estado, `status` es `sidelined`. */
  sidelined?: boolean;
  rating?: number | null;
  review?: string | null;
  steam?: boolean;
};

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

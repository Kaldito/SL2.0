import type { Game } from "@/lib/games";

export type Slot = "main" | "secondary";

/** Se guarda en el servidor. `banned` no vuelve a salir en las tiradas. */
export type Pick = { appid: number; status: Slot | "banned" | "completed" };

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

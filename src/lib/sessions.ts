import type { Game } from "@/lib/games";
import type { Playtime } from "@/lib/goals";
import { type Pick, progressOf, resolveSlot, type Slot } from "@/lib/picks";

/** Lo que Rust necesita de cada juego en curso para vigilar sus sesiones (`Slot` en crates/core/src/sessions.rs). */
export type TrackedSlot = { appid: number; name: string; slot: Slot; minutes: number; goal_hours: number };

/** Una sesión que acaba de terminar: llevaba `minutes` antes de ella, duró `session` y la app aún no contaba `added`. */
export type EndedSession = TrackedSlot & { session: number; added: number };

/** Lo que recibe la ventana del aviso (`Toast` en src-tauri/src/lib.rs); `playtime`, sólo con los últimos días. */
export type ToastSession = EndedSession & { playtime?: Playtime | null };

/** Dónde deja el aviso de fin de sesión el `appid` del juego por calificar: comparte `localStorage` con la ventana principal. */
export const FINISH_KEY = "finishGame";

export function slotsOf(games: Game[], picks: Pick[] | null, completedHours: number): TrackedSlot[] {
  return (["main", "secondary"] as const).flatMap((slot) => {
    const game = resolveSlot(games, picks, slot);
    if (!game) return [];
    const { minutes, goalHours } = progressOf(game, picks?.find((p) => p.status === slot), completedHours);
    return [{ appid: game.appid, name: game.name, slot, minutes, goal_hours: goalHours }];
  });
}

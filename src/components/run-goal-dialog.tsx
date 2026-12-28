import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { decimal, type Game } from "@/lib/games";
import type { Pick, Slot } from "@/lib/picks";

/**
 * Lo deja como principal o secundario y, con `goalHours`, empieza su vuelta desde las horas que tiene ahora. Devuelve todos
 * los juegos elegidos, como `set_pick`.
 */
export async function choosePick(game: Game, slot: Slot, goalHours?: number) {
  const picks = await invoke<Pick[] | null>("set_pick", { appid: game.appid, status: slot });
  if (!picks || goalHours === undefined) return picks;
  return invoke<Pick[] | null>("start_run", { appid: game.appid, goalHours, playtime: game.playtime });
}

/** Se monta al abrirlo: cada vez empieza con la meta de siempre. */
function RunGoalForm({ game, defaultHours, onConfirm }: { game: Game; defaultHours: number; onConfirm: (hours: number) => void }) {
  const [value, setValue] = useState(String(defaultHours));
  const hours = Number(value);
  const valid = hours >= 1 && hours <= 100_000;
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onConfirm(hours);
      }}
    >
      <DialogHeader>
        <DialogTitle className="pr-8 break-words">¿Cuál es tu meta para esta vuelta de {game.name}?</DialogTitle>
        <DialogDescription>
          Ya lo terminaste o ya pasaste tu meta de horas, así que el progreso de esta vuelta empieza en cero y se mide
          contra la meta que pongas aquí.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-2">
        <label htmlFor="run-goal-input" className="type-label text-foreground">
          Meta de esta vuelta
        </label>
        <input
          id="run-goal-input"
          type="text"
          inputMode="decimal"
          maxLength={20}
          autoFocus
          value={value}
          onChange={(e) => setValue(decimal(e.target.value))}
          className="h-8 w-20 rounded-lg border border-input bg-background/70 px-2.5 text-right text-sm text-foreground tabular-nums outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
        />
        <span className="type-caption text-muted-foreground">h</span>
      </div>

      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancelar</DialogClose>
        <Button type="submit" variant="ember" disabled={!valid}>
          <Repeat data-icon="inline-start" />
          Empezar la vuelta
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Antes de elegir un juego que ya terminó o que ya pasó la meta: pregunta la meta de horas de esta vuelta, con la de
 * siempre (`defaultHours`) ya puesta. Cerrarlo sin confirmar no lo elige.
 */
export function RunGoalDialog({
  game,
  defaultHours,
  onConfirm,
  onOpenChange,
}: {
  game: Game | null;
  defaultHours: number;
  onConfirm: (hours: number) => void;
  onOpenChange: (open: boolean) => void;
}) {
  // Mientras se anima el cierre `game` ya es `null`: sigue mostrando el último.
  const [last, setLast] = useState(game);
  if (game && game !== last) setLast(game);
  const shown = game ?? last;
  return (
    <Dialog open={Boolean(game)} onOpenChange={onOpenChange}>
      <DialogContent>
        {shown && <RunGoalForm key={shown.appid} game={shown} defaultHours={defaultHours} onConfirm={onConfirm} />}
      </DialogContent>
    </Dialog>
  );
}

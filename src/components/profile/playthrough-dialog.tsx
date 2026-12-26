import { useId, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Trash2 } from "lucide-react";
import { FinishedDateField } from "@/components/finished-date-field";
import { MAX_REVIEW, StarRating } from "@/components/rate-game-dialog";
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
import { type ConsoleRun, CONSOLES } from "@/lib/console";
import type { Game } from "@/lib/games";
import { dayOf, type FinishedWhen, type Pick, type Playthrough, resolveFinished } from "@/lib/picks";

/** Una vez que terminó `game`; sin `entry` se agrega otra. `pick` falta si es un juego de consola que aún no está en el Diario. */
export type PlaythroughTarget = { game: Game; pick?: Pick; entry?: Playthrough };

/** Edita, agrega o borra una de las veces que terminó un juego ya calificado, sin tocar su estado ni su vuelta en curso. */
export function PlaythroughDialog({
  target,
  onClose,
  onPicksChange,
  onConsoleChange,
}: {
  target: PlaythroughTarget | null;
  onClose: () => void;
  onPicksChange: (next: Pick[] | null) => void;
  onConsoleChange?: (next: ConsoleRun[]) => void;
}) {
  // Mientras se anima el cierre `target` ya es `null`: sigue mostrando el último.
  const [last, setLast] = useState(target);
  if (target && target !== last) setLast(target);
  const shown = target ?? last;

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {shown && (
          <PlaythroughForm
            key={`${shown.game.appid}-${shown.entry?.id ?? "new"}`}
            {...shown}
            onSaved={(next) => {
              onPicksChange(next);
              onClose();
            }}
            onConsoleSaved={(next) => {
              // `null`: el servidor ya no reconoce al usuario, igual que en los de Steam.
              if (next) onConsoleChange?.(next);
              else onPicksChange(null);
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PlaythroughForm({
  game,
  pick,
  entry,
  onSaved,
  onConsoleSaved,
}: PlaythroughTarget & {
  onSaved: (next: Pick[] | null) => void;
  onConsoleSaved: (next: ConsoleRun[] | null) => void;
}) {
  const [rating, setRating] = useState(entry?.rating ?? 0);
  const [review, setReview] = useState(entry?.review ?? "");
  const [when, setWhen] = useState<FinishedWhen>(
    entry
      ? { when: entry.undated ? "unknown" : "date", day: entry.undated ? "" : dayOf(entry.finished_at) }
      : { when: "date", day: game.last_played ? dayOf(game.last_played) : "" },
  );
  const [hours, setHours] = useState(entry?.played ? String(entry.played / 60) : "");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const reviewId = useId();
  const hoursId = useId();
  const finished = resolveFinished(when, entry);
  const played = hours ? Math.round(Number(hours) * 60) : null;
  const playedValid = played === null || (played > 0 && played <= 100_000 * 60);
  // De consola se puede borrar la única: no está en Biblioteca para desmarcarla.
  const deletable = entry && (game.console || pick!.history!.length > 1);

  /** Guarda `verdict` o, sin él, borra esta vez. */
  async function send(verdict?: Record<string, unknown>) {
    setError(undefined);
    setBusy(true);
    try {
      if (game.console) {
        // `consolePicks` pone el `id` en negativo.
        const id = entry && -entry.id;
        onConsoleSaved(
          await (!verdict
            ? invoke<ConsoleRun[] | null>("delete_console", { id })
            : id
              ? invoke<ConsoleRun[] | null>("edit_console", { id, verdict })
              : invoke<ConsoleRun[] | null>("add_console", { game: game.console, verdict })),
        );
      } else {
        const target = { appid: game.appid, id: entry?.id ?? null };
        onSaved(
          await (verdict
            ? invoke<Pick[] | null>("save_playthrough", { ...target, verdict })
            : invoke<Pick[] | null>("delete_playthrough", target)),
        );
      }
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8 break-words">{game.name}</DialogTitle>
        <DialogDescription>
          {entry
            ? "Edita esta vez que lo terminaste."
            : game.console
              ? `Agrégalo a tu Diario como terminado en ${CONSOLES[game.console.console]}.`
              : "Agrega otra vez que lo terminaste. No cambia tu partida en curso."}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-3.5">
        <StarRating value={rating} onChange={setRating} starClassName="size-6" />
        <FinishedDateField value={when} onChange={setWhen} lastPlayed={game.last_played} />
        {game.console && (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-card/55 px-3.5 py-2.5">
            <label htmlFor={hoursId} className="mr-auto type-label text-foreground">
              ¿Cuántas horas te tomó? <span className="text-muted-foreground">(opcional)</span>
            </label>
            <input
              id={hoursId}
              type="number"
              min={0}
              step="any"
              value={hours}
              aria-invalid={!playedValid}
              onChange={(e) => setHours(e.target.value)}
              className="h-8 w-20 rounded-lg border border-input bg-background/65 px-2.5 text-right type-body text-foreground tabular-nums outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65 aria-invalid:border-destructive"
            />
            <span className="type-caption text-muted-foreground">h</span>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={reviewId} className="type-label text-foreground">
            Reseña <span className="text-muted-foreground">(opcional)</span>
          </label>
          <textarea
            id={reviewId}
            value={review}
            maxLength={MAX_REVIEW}
            rows={4}
            onChange={(e) => setReview(e.target.value)}
            className="w-full resize-none rounded-xl border border-input bg-background/65 px-3.5 py-2.5 type-body text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
          />
        </div>
        {pick?.steam && <p className="type-caption text-muted-foreground">La reseña que publicaste en Steam no cambia.</p>}
        {entry && !deletable && (
          <p className="type-caption text-muted-foreground">
            Es la única vez que lo terminaste: para borrarla, usa «Desmarcar terminado» en Biblioteca.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
            {error}
          </p>
        )}
      </div>

      <DialogFooter>
        {deletable && (
          <Button
            variant="destructive"
            disabled={busy}
            className="sm:mr-auto"
            onClick={() => (confirming ? void send() : setConfirming(true))}
          >
            <Trash2 data-icon="inline-start" />
            {confirming ? "Sí, borrar esta vez" : "Borrar"}
          </Button>
        )}
        <DialogClose render={<Button variant="outline" disabled={busy} />}>Cancelar</DialogClose>
        <Button
          disabled={!rating || !finished || !playedValid || busy}
          onClick={() => void send({ rating, review: review.trim() || null, ...finished, ...(game.console && { played }) })}
        >
          {entry ? "Guardar" : "Agregar"}
        </Button>
      </DialogFooter>
    </>
  );
}

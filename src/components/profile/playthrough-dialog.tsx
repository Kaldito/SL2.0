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
import type { Game } from "@/lib/games";
import { dayOf, type FinishedWhen, type Pick, type Playthrough, resolveFinished } from "@/lib/picks";

/** Una vez que terminó `game`; sin `entry` se agrega otra. */
export type PlaythroughTarget = { game: Game; pick: Pick; entry?: Playthrough };

/** Edita, agrega o borra una de las veces que terminó un juego ya calificado, sin tocar su estado ni su vuelta en curso. */
export function PlaythroughDialog({
  target,
  onClose,
  onPicksChange,
}: {
  target: PlaythroughTarget | null;
  onClose: () => void;
  onPicksChange: (next: Pick[] | null) => void;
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
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PlaythroughForm({ game, pick, entry, onSaved }: PlaythroughTarget & { onSaved: (next: Pick[] | null) => void }) {
  const [rating, setRating] = useState(entry?.rating ?? 0);
  const [review, setReview] = useState(entry?.review ?? "");
  const [when, setWhen] = useState<FinishedWhen>(
    entry
      ? { when: entry.undated ? "unknown" : "date", day: entry.undated ? "" : dayOf(entry.finished_at) }
      : { when: "date", day: game.last_played ? dayOf(game.last_played) : "" },
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const reviewId = useId();
  const finished = resolveFinished(when, entry);

  async function send(command: "save_playthrough" | "delete_playthrough", args: Record<string, unknown>) {
    setError(undefined);
    setBusy(true);
    try {
      onSaved(await invoke<Pick[] | null>(command, { appid: game.appid, id: entry?.id ?? null, ...args }));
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
          {entry ? "Edita esta vez que lo terminaste." : "Agrega otra vez que lo terminaste. No cambia tu partida en curso."}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-3.5">
        <StarRating value={rating} onChange={setRating} starClassName="size-6" />
        <FinishedDateField value={when} onChange={setWhen} lastPlayed={game.last_played} />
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
        {pick.steam && <p className="type-caption text-muted-foreground">La reseña que publicaste en Steam no cambia.</p>}
        {entry && pick.history!.length < 2 && (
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
        {entry && pick.history!.length > 1 && (
          <Button
            variant="destructive"
            disabled={busy}
            className="sm:mr-auto"
            onClick={() => (confirming ? void send("delete_playthrough", {}) : setConfirming(true))}
          >
            <Trash2 data-icon="inline-start" />
            {confirming ? "Sí, borrar esta vez" : "Borrar"}
          </Button>
        )}
        <DialogClose render={<Button variant="outline" disabled={busy} />}>Cancelar</DialogClose>
        <Button
          disabled={!rating || !finished || busy}
          onClick={() => void send("save_playthrough", { verdict: { rating, review: review.trim() || null, ...finished } })}
        >
          {entry ? "Guardar" : "Agregar"}
        </Button>
      </DialogFooter>
    </>
  );
}

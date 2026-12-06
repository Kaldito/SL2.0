import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, MessageSquareText, RotateCcw, Star, Trophy } from "lucide-react";
import { StarRating } from "@/components/rate-game-dialog";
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
import type { Pick } from "@/lib/picks";

/**
 * Antes de desmarcar un juego terminado: dice todo lo que se borra. Si publicó la reseña en Steam, la borra de Steam
 * antes de llamar a `onConfirm`, que quita el estado del juego.
 */
export function UnmarkCompletedDialog({
  game,
  pick,
  open,
  onOpenChange,
  onConfirm,
}: {
  game: Game;
  pick?: Pick;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function confirm() {
    setError(undefined);
    setBusy(true);
    try {
      if (pick?.steam) await invoke("delete_steam_review", { appid: game.appid });
      onOpenChange(false);
      onConfirm();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="pr-8 break-words">¿Desmarcar {game.name} como terminado?</DialogTitle>
          <DialogDescription>Se borrará:</DialogDescription>
        </DialogHeader>

        <ul aria-label="Lo que se borrará" className="flex flex-col gap-2.5 type-body text-foreground">
          <li className="flex items-center gap-2.5">
            <Trophy className="size-4 shrink-0 text-ember-text" aria-hidden="true" />
            La marca de terminado.
          </li>
          {pick?.rating != null && (
            <li className="flex flex-wrap items-center gap-2.5">
              <Star className="size-4 shrink-0 text-ember-text" aria-hidden="true" />
              Tu calificación:
              <StarRating value={pick.rating} />
            </li>
          )}
          {pick?.review && (
            <li className="flex items-start gap-2.5">
              <MessageSquareText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="flex min-w-0 flex-col gap-1">
                Tu reseña:
                <q className="line-clamp-3 break-words whitespace-pre-line type-caption text-muted-foreground">
                  {pick.review}
                </q>
              </div>
            </li>
          )}
          {pick?.steam && (
            <li className="flex items-start gap-2.5 text-destructive-text">
              <Globe className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Tu reseña pública en Steam, con sus votos y comentarios.
            </li>
          )}
        </ul>

        <p className="type-caption text-muted-foreground">No se puede deshacer.</p>

        {error && (
          <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
            {error}
          </p>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={busy} />}>Cancelar</DialogClose>
          <Button variant="destructive" disabled={busy} onClick={confirm}>
            <RotateCcw data-icon="inline-start" />
            Desmarcar y borrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

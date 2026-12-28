import { useId, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { invoke } from "@tauri-apps/api/core";
import { cn } from "cn";
import { Award, Clock, Trash2, X } from "lucide-react";
import { FinishedDateField } from "@/components/finished-date-field";
import { HeroBannerArtwork, PosterArtwork, PosterBloomImage } from "@/components/library/game-artwork";
import { ConsoleBadge, ConsoleLogo } from "@/components/profile/console-brand";
import { MAX_REVIEW, MonolithFoilLayers, RATE_SCROLL, StarRating } from "@/components/rate-game-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { useSpatialTilt } from "@/hooks/use-spatial-tilt";
import { type ConsoleRun, CONSOLES } from "@/lib/console";
import { decimal, type Game, num } from "@/lib/games";
import { dayOf, type FinishedWhen, type Pick, type Playthrough, resolveFinished } from "@/lib/picks";

/** Una vez que terminó `game`; sin `entry` se agrega otra. `pick` falta si es un juego de consola que aún no está en el Diario. */
export type PlaythroughTarget = { game: Game; pick?: Pick; entry?: Playthrough };

function resonanceFor(rating: number): "neutral" | "cold" | "warm" | "masterpiece" {
  if (rating <= 0) return "neutral";
  if (rating >= 4.5) return "masterpiece";
  if (rating >= 3) return "warm";
  return "cold";
}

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
      <DialogPortal>
        <DialogOverlay className="bg-background/72 supports-backdrop-filter:backdrop-blur-lg" />
        <DialogPrimitive.Popup
          data-slot="dialog-content"
          className={cn(
            "fixed top-1/2 left-1/2 w-full max-w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 bg-transparent outline-none sm:max-w-3xl md:max-w-[50rem] data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            RATE_SCROLL,
          )}
        >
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
        </DialogPrimitive.Popup>
      </DialogPortal>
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
  const monolithRef = useRef<HTMLDivElement | null>(null);
  const [rating, setRating] = useState(entry?.rating ?? 0);
  const [previewRating, setPreviewRating] = useState<number>();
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

  const { onPointerEnter, onPointerMove, onPointerLeave } = useSpatialTilt(monolithRef);

  const finished = resolveFinished(when, entry);
  const played = hours ? Math.round(Number(hours) * 60) : null;
  const playedValid = played === null || (played > 0 && played <= 100_000 * 60);
  // De consola se puede borrar la única: no está en Biblioteca para desmarcarla.
  const deletable = entry && (game.console || pick!.history!.length > 1);
  const shownRating = previewRating ?? rating;
  const resonance = resonanceFor(shownRating);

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
    <div
      data-resonance={resonance}
      className="consecration-stage relative flex w-full flex-col items-center md:flex-row md:items-stretch"
    >
      {/* Aura teatral reactiva detrás de ambos cuerpos */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 -z-10 rounded-3xl opacity-80 blur-3xl"
        style={{
          background: "radial-gradient(62% 68% at 26% 50%, var(--consecration-aura), transparent 74%)",
        }}
      />

      {/* CUERPO 1: Monolito 2:3 solapado al borde izquierdo del Prisma (misma silueta que RateGameDialog) */}
      <div className="relative -mb-8 shrink-0 md:my-5 md:-mr-6 md:self-center">
        <div
          aria-hidden="true"
          className="poster-bloom pointer-events-none absolute -inset-1.5 z-0 overflow-hidden rounded-2xl blur-xl saturate-125"
        >
          <PosterBloomImage appid={game.appid} />
        </div>

        <div
          ref={monolithRef}
          onPointerEnter={onPointerEnter}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          className="relative z-20"
        >
          <div
            data-console={game.console?.console}
            className="consecration-monolith group relative aspect-[2/3] w-32 overflow-hidden rounded-2xl bg-poster-surface sm:w-40 md:w-44"
          >
            <PosterArtwork appid={game.appid} name={game.name} />
            <MonolithFoilLayers active={resonance === "masterpiece"} />
            <div aria-hidden="true" className="monolith-specular-lens" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl [box-shadow:inset_0_1px_0_oklch(1_0_0/26%)]"
            />

            <div className="poster-glass-pill pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-1.5 rounded-4xl px-2.5 py-1 type-caption tabular-nums">
              <span className="inline-flex items-center gap-1 font-medium">
                <Award className={cn("size-3.5 shrink-0", shownRating >= 3 ? "text-ember" : "text-primary-text")} />
                <span>{shownRating ? `★ ${num(shownRating)}` : "Calificar"}</span>
              </span>
              {game.console ? (
                <span
                  className="inline-flex min-w-0 items-center gap-1 font-medium"
                  style={{ color: "var(--c-text)" }}
                >
                  <ConsoleLogo console={game.console.console} className="size-3 shrink-0" />
                  <span className="truncate">{CONSOLES[game.console.console]}</span>
                </span>
              ) : (
                <span className="truncate text-poster-fg-muted">Diario</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* CUERPO 2: Prisma Liquid Glass (misma arquitectura que RateGameDialog) */}
      <div className="consecration-prism relative z-10 flex w-full min-w-0 flex-1 flex-col overflow-hidden rounded-3xl p-5 pt-11 sm:p-6 sm:pt-12 md:py-5 md:pr-6 md:pl-11">
        <DialogClose
          render={
            <button
              type="button"
              aria-label="Cerrar"
              className="poster-glass-pill absolute top-3.5 right-3.5 z-30 inline-flex size-8 cursor-pointer items-center justify-center rounded-4xl transition-colors duration-120 hover:bg-poster-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/75"
            />
          }
        >
          <X className="size-4" />
        </DialogClose>

        {/* Cabecera atmosférica desenfocada (hero en Steam, bloom de portada en consola) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 overflow-hidden opacity-22"
          style={{
            maskImage: "radial-gradient(92% 100% at 74% 0%, black 0%, rgb(0 0 0 / 0.5) 54%, transparent 96%)",
            WebkitMaskImage: "radial-gradient(92% 100% at 74% 0%, black 0%, rgb(0 0 0 / 0.5) 54%, transparent 96%)",
          }}
        >
          {game.console ? (
            <div className="h-full w-full scale-125 blur-xl saturate-125">
              <PosterBloomImage appid={game.appid} />
            </div>
          ) : (
            <HeroBannerArtwork appid={game.appid} className="scale-110 blur-[6px] saturate-120" />
          )}
        </div>

        {/* Luz interna reactiva a la calificación */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: "radial-gradient(75% 60% at 78% 0%, var(--consecration-aura), transparent 72%)",
          }}
        />

        {/* Filo especular superior 1px */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 rounded-3xl [box-shadow:inset_0_1px_0_var(--glass-highlight)]"
        />

        <div className="relative z-10 flex flex-col gap-3.5">
          {/* Franja superior sobre el arte atmosférico */}
          <div className="flex flex-col gap-1 pr-9">
            <div className="flex flex-wrap items-center gap-2">
              {game.console ? (
                <ConsoleBadge console={game.console.console} size="sm" interactive />
              ) : (
                <span className="inline-flex h-5 items-center rounded-4xl border border-border bg-secondary/80 px-2 type-caption font-medium text-secondary-foreground">
                  En tu biblioteca
                </span>
              )}
              {!game.console && (
                <span className="font-mono text-[11px] text-subtle-foreground tabular-nums">AppID {game.appid}</span>
              )}
            </div>
            <DialogPrimitive.Title className="font-heading type-title text-foreground break-words">
              {game.name}
            </DialogPrimitive.Title>
          </div>

          {/* Sub-tarjeta interior del formulario (misma estructura que ConsecrationVerdictDeck) */}
          <div className="flex flex-col gap-3.5 rounded-2xl border border-border bg-card/55 p-4">
            <div className="flex flex-col gap-0.5">
              <span className="type-eyebrow text-primary-text">
                {entry ? "Editar registro" : "Registro en el Diario"}
              </span>
              <DialogPrimitive.Description className="type-caption text-muted-foreground">
                {entry
                  ? "Edita esta vez que lo terminaste."
                  : game.console
                    ? `Agrégalo a tu Diario como terminado en ${CONSOLES[game.console.console]}.`
                    : "Agrega otra vez que lo terminaste. No cambia tu partida en curso."}
              </DialogPrimitive.Description>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card/55 px-3.5 py-2.5">
              <StarRating
                value={rating}
                onChange={setRating}
                onPreviewChange={setPreviewRating}
                thermodynamic
                starClassName="size-6"
              />
              <span
                className={cn(
                  "type-caption tabular-nums transition-colors duration-150",
                  shownRating >= 3
                    ? "font-medium text-ember-text"
                    : shownRating > 0
                      ? "font-medium text-primary-text"
                      : "text-muted-foreground",
                )}
              >
                {shownRating > 0 ? `${num(shownRating)} / 5` : "Elige de 0.5 a 5"}
              </span>
            </div>

            <FinishedDateField value={when} onChange={setWhen} lastPlayed={game.last_played} />

            {game.console && (
              <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card/55 px-3.5 py-2.5">
                <Clock aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />
                <label htmlFor={hoursId} className="mr-auto type-label text-foreground">
                  ¿Cuántas horas te tomó? <span className="text-muted-foreground">(opcional)</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id={hoursId}
                    type="text"
                    inputMode="decimal"
                    maxLength={20}
                    value={hours}
                    aria-invalid={!playedValid}
                    onChange={(e) => setHours(decimal(e.target.value))}
                    className="h-8 w-20 rounded-lg border border-input bg-background/65 px-2.5 text-right type-body text-foreground tabular-nums outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65 aria-invalid:border-destructive"
                  />
                  <span className="type-caption text-muted-foreground">h</span>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={reviewId} className="type-label text-foreground">
                  Reseña <span className="text-muted-foreground">(opcional)</span>
                </label>
                {review.length > 0 && (
                  <span className="type-caption text-subtle-foreground tabular-nums">
                    {review.length} / {MAX_REVIEW}
                  </span>
                )}
              </div>
              <textarea
                id={reviewId}
                value={review}
                maxLength={MAX_REVIEW}
                rows={3}
                placeholder="¿Qué te dejó este juego?"
                onChange={(e) => setReview(e.target.value)}
                className="w-full resize-none rounded-xl border border-input bg-background/65 px-3.5 py-2.5 type-body text-foreground placeholder:text-subtle-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
              />
            </div>

            {pick?.steam && (
              <p className="type-caption text-muted-foreground">La reseña que publicaste en Steam no cambia.</p>
            )}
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

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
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
                onClick={() =>
                  void send({ rating, review: review.trim() || null, ...finished, ...(game.console && { played }) })
                }
              >
                {entry ? "Guardar" : "Agregar"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

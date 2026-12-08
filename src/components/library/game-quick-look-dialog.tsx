import { useState } from "react";
import { Ban, Flame, Hourglass, RotateCcw, Star, Trophy, Users, X, XIcon } from "lucide-react";
import { cn } from "cn";
import { RateGameDialog, StarRating } from "@/components/rate-game-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { type Game, hours, num } from "@/lib/games";
import { isFinished, type Pick, type Slot } from "@/lib/picks";
import { HeroBannerArtwork, PosterArtwork } from "./game-artwork";
import { isGameCompleted, progressPercent } from "./library-types";
import { UnmarkCompletedDialog } from "./unmark-completed-dialog";

type GameQuickLookDialogProps = {
  game: Game | null;
  /** Su fila en el servidor: con la calificación y la reseña que le dio al terminarlo, si las tiene. */
  pick?: Pick;
  completedHours: number;
  picksLoaded: boolean;
  joinedServer: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (game: Game, slot: Slot) => void;
  onDrop: (game: Game) => void;
  /** Lo terminó y lo calificó: todos los juegos elegidos. */
  onRated: (picks: Pick[] | null) => void;
  onBan: (game: Game) => void;
  /** Quita el estado del juego (veto o terminado). */
  onClear: (game: Game) => void;
  /** Marca o desmarca «aún no lo termino» en uno que pasó la meta de horas. */
  onUnfinished: (game: Game, unfinished: boolean) => void;
};

/**
 * Quick Look en Liquid Glass (Nivel 3) al seleccionar una portada o fila en Biblioteca:
 * muestra banner `library_hero.jpg`, póster 2:3, progreso hacia la meta de horas
 * y acciones completas (principal, secundario, completar, vetar o dejar de jugarlo).
 */
export function GameQuickLookDialog({
  game,
  pick,
  completedHours,
  picksLoaded,
  joinedServer,
  busy = false,
  onOpenChange,
  onChoose,
  onDrop,
  onRated,
  onBan,
  onClear,
  onUnfinished,
}: GameQuickLookDialogProps) {
  const [rateOpen, setRateOpen] = useState(false);
  const [unmarkOpen, setUnmarkOpen] = useState(false);
  if (!game) {
    return <Dialog open={false} onOpenChange={onOpenChange} />;
  }

  const status = pick?.status;
  const completed = isGameCompleted(game, completedHours, pick);
  const reachedGoal = game.playtime >= completedHours * 60;
  const progress = progressPercent(game.playtime, completedHours);
  const remainingMinutes = Math.max(0, completedHours * 60 - game.playtime);
  const isMain = status === "main";
  const isSecondary = status === "secondary";
  const isBanned = status === "banned";
  const isMarkedCompleted = status === "completed";
  const rating = pick?.rating;
  // Los que llegaron a la meta cuentan como terminados sin pulsar «¡Lo terminé!»: también se pueden calificar.
  const canRate = rating == null && (isMarkedCompleted || (reachedGoal && !status));

  return (
    <Dialog open={Boolean(game)} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:max-w-lg">
        {/* Cabecera panorámica con library_hero.jpg y degradado al cristal del diálogo */}
        <div className="relative h-44 w-full overflow-hidden">
          <HeroBannerArtwork appid={game.appid} />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-popover via-popover/45 to-transparent"
          />
          <DialogClose
            render={
              <button
                type="button"
                aria-label="Cerrar"
                className="poster-glass-pill absolute top-3.5 right-3.5 inline-flex size-8 items-center justify-center rounded-4xl transition-colors duration-120 hover:bg-poster-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/75"
              />
            }
          >
            <XIcon className="size-4" />
          </DialogClose>
        </div>

        {/* Cuerpo principal con póster solapado */}
        <div className="relative -mt-14 flex flex-col gap-5 px-6 pb-6">
          <div className="flex items-end gap-4">
            <div className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-glass-rim bg-poster-surface [box-shadow:var(--elevation-lg)]">
              <PosterArtwork appid={game.appid} name={game.name} />
            </div>

            <DialogHeader className="min-w-0 flex-1 pb-0.5">
              <div className="flex flex-wrap items-center gap-1.5 pb-1">
                {isMain && (
                  <Badge variant="ember">
                    <Flame data-icon="inline-start" />
                    Juego principal
                  </Badge>
                )}
                {isSecondary && <Badge variant="teal">Juego secundario</Badge>}
                {(isMarkedCompleted || pick?.replay) && (
                  <Badge variant="completed">
                    <Trophy data-icon="inline-start" />
                    {pick?.replay ? "Rejugando" : "Terminado"}
                  </Badge>
                )}
                {isBanned && (
                  <Badge variant="destructive">
                    <Ban data-icon="inline-start" />
                    Vetado
                  </Badge>
                )}
                <Badge variant="family">
                  {!game.owned && <Users data-icon="inline-start" />}
                  {game.owned ? "En tu biblioteca" : "Préstamo familiar"}
                </Badge>
              </div>

              <DialogTitle className="line-clamp-2 break-words" title={game.name}>
                {game.name}
              </DialogTitle>
              <DialogDescription className="type-caption text-subtle-foreground tabular-nums">
                AppID {game.appid}
              </DialogDescription>
            </DialogHeader>
          </div>

          {/* Progreso de horas hacia la meta */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/75 px-4 py-3.5">
            <div className="flex items-baseline justify-between gap-3 tabular-nums">
              <div className="flex items-baseline gap-2">
                <span className="type-title text-foreground">{hours(game.playtime)}</span>
                <span className="type-caption text-muted-foreground">jugadas</span>
              </div>
              <span className="type-caption text-muted-foreground">
                Meta: {num(completedHours)} h ({progress} %)
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-4xl bg-muted">
              <div
                className={cn(
                  "h-full rounded-4xl transition-[width] duration-300 ease-out",
                  completed || isMain ? "bg-ember" : isSecondary ? "bg-teal" : "bg-primary",
                )}
                style={{ width: `${progress}%` }}
              />
            </div>

            <p className="inline-flex items-center gap-1.5 type-caption text-muted-foreground tabular-nums">
              {completed ? (
                <>
                  <Trophy className="size-3.5 shrink-0 text-ember-text" aria-hidden="true" />
                  <span>
                    {pick?.replay
                      ? "Ya lo terminaste: lo estás volviendo a jugar."
                      : reachedGoal
                        ? `Meta de ${num(completedHours)} h alcanzada.`
                        : "Marcado como terminado."}
                  </span>
                  {rating != null && <StarRating value={rating} />}
                </>
              ) : game.playtime === 0 ? (
                <span>Todavía sin estrenar.</span>
              ) : reachedGoal ? (
                <span>Pasaste la meta, pero aún no lo terminas.</span>
              ) : (
                <span>Faltan {hours(remainingMinutes)} para alcanzar la meta.</span>
              )}
            </p>
          </div>

          {/* Acciones de estado */}
          {picksLoaded && joinedServer ? (
            <div className="flex flex-col gap-2.5">
              {(!isMain || !isSecondary) && (
                <div className="flex flex-wrap items-center gap-2">
                  {!isMain && (
                    <Button
                      variant="ember"
                      disabled={busy}
                      className="flex-1"
                      onClick={() => onChoose(game, "main")}
                    >
                      <Flame data-icon="inline-start" />
                      Elegir como principal
                    </Button>
                  )}
                  {!isSecondary && (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      className="flex-1"
                      onClick={() => onChoose(game, "secondary")}
                    >
                      <span className="size-2 shrink-0 rounded-4xl bg-teal" aria-hidden="true" />
                      Elegir como secundario
                    </Button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {(isMain || isSecondary) && (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => onDrop(game)}>
                      <X data-icon="inline-start" />
                      Dejar de jugarlo
                    </Button>
                  )}
                  {/* Sin exigir la meta de horas: hay juegos cuya historia dura menos. Al alcanzarla ya cuenta como terminado. */}
                  {isMarkedCompleted ? (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => setUnmarkOpen(true)}>
                      <RotateCcw data-icon="inline-start" />
                      Desmarcar terminado
                    </Button>
                  ) : (
                    // Uno que vuelve a jugar ya está terminado: sólo se deja (y regresa a terminado).
                    !completed && (
                      <Button variant="outline" size="sm" disabled={busy} onClick={() => setRateOpen(true)}>
                        <Trophy className="text-ember-text" data-icon="inline-start" />
                        ¡Lo terminé!
                      </Button>
                    )
                  )}
                  {canRate && (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => setRateOpen(true)}>
                      <Star className="text-ember-text" data-icon="inline-start" />
                      Calificar
                    </Button>
                  )}
                  {/* Al pasar la meta cuenta como terminado; esta marca lo deja pendiente y lo regresa a Descubrir. */}
                  {reachedGoal && !isFinished(pick) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => onUnfinished(game, !pick?.unfinished)}
                    >
                      {pick?.unfinished ? (
                        <>
                          <RotateCcw data-icon="inline-start" />
                          Contar como terminado
                        </>
                      ) : (
                        <>
                          <Hourglass data-icon="inline-start" />
                          Aún no lo termino
                        </>
                      )}
                    </Button>
                  )}
                </div>

                {isBanned ? (
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => onClear(game)}>
                    <RotateCcw data-icon="inline-start" />
                    Quitar veto
                  </Button>
                ) : (
                  !isMain &&
                  !isSecondary &&
                  !completed && (
                    <Button variant="destructive" size="sm" disabled={busy} onClick={() => onBan(game)}>
                      <Ban data-icon="inline-start" />
                      Vetar de Descubrir
                    </Button>
                  )
                )}
              </div>
            </div>
          ) : picksLoaded && !joinedServer ? (
            <p className="rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 type-caption text-muted-foreground">
              Únete a SL2.0 en la pestaña Usuarios para marcar tu juego principal, secundario o vetar títulos de
              Descubrir.
            </p>
          ) : null}
        </div>

        {/* Dentro del Quick Look: así Base UI lo apila encima sin cerrarlo. */}
        <RateGameDialog game={rateOpen ? game : null} onOpenChange={setRateOpen} onRated={onRated} />
        <UnmarkCompletedDialog
          game={game}
          pick={pick}
          open={unmarkOpen}
          onOpenChange={setUnmarkOpen}
          onConfirm={() => onClear(game)}
        />
      </DialogContent>
    </Dialog>
  );
}

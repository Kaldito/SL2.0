import { useMemo, useState } from "react";
import { FileText, Plus, RotateCw, Sparkles, X } from "lucide-react";
import { cn } from "cn";
import { HeroBannerArtwork, PosterArtwork } from "@/components/library/game-artwork";
import { ConsoleBadge, ConsoleLogo } from "@/components/profile/console-brand";
import { MonolithFoilLayers, PlaythroughList, ratingEpithet, StarRating } from "@/components/rate-game-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONSOLES } from "@/lib/console";
import { type Game, num } from "@/lib/games";
import { MAX_PLAYTHROUGHS, type Pick } from "@/lib/picks";
import type { SpotlightTone } from "./campaign-stage";
import type { PlaythroughTarget } from "./playthrough-dialog";

/**
 * Estante de Veredictos (evolución de «Calificaciones»):
 * agrupa los juegos por calificación como vitrinas de pósters 2:3:
 * - Obras maestras (4.5–5★) con mayor escala y brillo Foil Ember.
 * - Estantes inferiores más compactos y escaneables.
 * - Al seleccionar cualquier póster se despliega in-situ su ficha cinematográfica con todas sus vueltas y reseñas.
 */
export function VerdictWall({
  rated,
  gameOf,
  onAddRun,
  onEdit,
  onSpotlightChange,
  onSpotlightReset,
}: {
  rated: (Pick & { rating: number })[];
  gameOf: (appid: number) => Game;
  onAddRun?: (target: PlaythroughTarget) => void;
  onEdit?: (target: PlaythroughTarget) => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
}) {
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);

  const tiers = useMemo(() => {
    const map = new Map<number, (Pick & { rating: number })[]>();
    for (const pick of rated) {
      const list = map.get(pick.rating);
      if (list) list.push(pick);
      else map.set(pick.rating, [pick]);
    }
    return [...map].sort((a, b) => b[0] - a[0]);
  }, [rated]);

  return (
    <div aria-label="Veredictos" className="flex flex-col gap-8">
      {tiers.map(([rating, picks]) => {
        const isMasterpiece = rating >= 4.5;
        const epithet = ratingEpithet(rating);
        const selectedInTier = picks.find((p) => p.appid === selectedAppId);

        return (
          <section key={rating} aria-label={`${num(rating)} estrellas`} className="flex flex-col gap-3.5">
            {/* Cabecera editorial del estante */}
            <header className="flex items-center gap-3 px-1">
              <div className="inline-flex items-center gap-2">
                <StarRating value={rating} thermodynamic />
                <h3 className={cn("type-subhead font-semibold", isMasterpiece ? "text-ember-text" : "text-foreground")}>
                  {num(rating)} ★{epithet ? ` · ${epithet}` : ""}
                </h3>
              </div>
              <div
                aria-hidden="true"
                className={cn(
                  "h-px flex-1 bg-gradient-to-r to-transparent",
                  isMasterpiece ? "from-ember/40 via-border" : "from-border-strong via-border",
                )}
              />
              <span className="shrink-0 type-caption text-subtle-foreground tabular-nums">
                {num(picks.length)} {picks.length === 1 ? "juego" : "juegos"}
              </span>
            </header>

            {/* Muro de pósters 2:3 */}
            <ul
              aria-label={`Juegos con ${num(rating)} estrellas`}
              className={cn(
                "grid gap-3.5",
                isMasterpiece
                  ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
                  : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5",
              )}
            >
              {picks.map((pick) => {
                const game = gameOf(pick.appid);
                const runCount = pick.history?.length ?? 1;
                const hasReview = Boolean(pick.review || pick.history?.some((h) => Boolean(h.review)));
                const isSelected = selectedAppId === pick.appid;
                const canAddMore = Boolean(onAddRun && (pick.history?.length ?? 0) < MAX_PLAYTHROUGHS);
                const tone: SpotlightTone = isMasterpiece ? "ember" : runCount > 1 ? "teal" : "cobalt";

                return (
                  <li
                    key={pick.appid}
                    onPointerEnter={() => onSpotlightChange?.(pick.appid, tone)}
                    onPointerLeave={() => onSpotlightReset?.()}
                    className="group/card relative flex flex-col gap-1.5"
                  >
                    <div
                      className={cn(
                        "relative aspect-[2/3] w-full rounded-2xl transition-[transform,border-color,box-shadow] duration-220 ease-[var(--ease-out-expo)] group-hover/card:-translate-y-1",
                        isMasterpiece
                          ? cn("monolith-foil-frame p-px shadow-[var(--elevation-ember)]", isSelected && "ring-2 ring-ember/55")
                          : cn(
                              "overflow-hidden border shadow-[var(--poster-shadow)]",
                              isSelected
                                ? "border-ember/60 ring-2 ring-ember/45"
                                : "border-glass-rim group-hover/card:border-border-strong",
                            ),
                      )}
                    >
                      <div
                        className={cn(
                          "relative size-full overflow-hidden bg-poster-surface",
                          // Mismo radio que el marco, no 1px menos: compensa el antialiasing, que adelgaza el borde en la curva.
                          isMasterpiece && "rounded-2xl",
                        )}
                      >
                        <button
                          type="button"
                          aria-expanded={isSelected}
                          aria-label={`${game.name}${game.console ? ` (${CONSOLES[game.console.console]})` : ""} — ${num(rating)} estrellas`}
                          onClick={() => setSelectedAppId((cur) => (cur === pick.appid ? null : pick.appid))}
                          className="relative block size-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/65"
                        >
                          <PosterArtwork appid={pick.appid} name={game.name} />
                          {isMasterpiece && (
                            <MonolithFoilLayers active showIdleSilk={false} showBezel={false} />
                          )}

                          {/* Scrim inferior para título y micro-badges */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5"
                            style={{
                              background:
                                "linear-gradient(180deg, transparent 0%, oklch(0.11 0.016 250 / 78%) 55%, oklch(0.11 0.016 250 / 95%) 100%)",
                            }}
                          />

                          {/* Badges superiores discretos */}
                          <div className="pointer-events-none absolute top-2 left-2 right-10 flex flex-wrap items-center gap-1">
                            {runCount > 1 && (
                              <span className="inline-flex items-center gap-1 rounded-4xl border border-teal/40 bg-poster-pill px-2 py-0.5 text-[11px] font-medium text-teal-text tabular-nums backdrop-blur-md">
                                <RotateCw className="size-2.5" aria-hidden="true" />
                                ×{runCount}
                              </span>
                            )}
                            {hasReview && (
                              <span
                                title="Tiene reseña"
                                className="inline-flex size-5 items-center justify-center rounded-4xl border border-poster-pill-border bg-poster-pill text-poster-fg backdrop-blur-md"
                              >
                                <FileText className="size-2.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>

                          {/* Pie sobre el póster */}
                          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex flex-col gap-1">
                            <span className="line-clamp-2 type-label font-semibold leading-tight text-poster-fg">
                              {game.name}
                            </span>
                            {game.console ? (
                              <span className="inline-flex w-fit items-center gap-1 rounded-4xl border border-poster-pill-border bg-poster-pill px-2 py-0.5 text-[10px] font-medium text-poster-fg backdrop-blur-md">
                                <ConsoleLogo console={game.console.console} className="size-2.5 opacity-90" />
                                <span>{CONSOLES[game.console.console]}</span>
                              </span>
                            ) : (
                              pick.steam && (
                                <span className="type-eyebrow text-[9px] text-poster-fg-muted">
                                  En Steam
                                </span>
                              )
                            )}
                          </div>
                        </button>

                        {/* Acción rápida + otra vuelta */}
                        {canAddMore && (
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Agregar otra vez que terminaste ${game.name}`}
                            title="Agregar otra vez que lo terminaste"
                            onClick={() => onAddRun!({ game, pick })}
                            className="absolute top-2 right-2 z-10 rounded-4xl border border-poster-pill-border bg-poster-pill text-poster-fg opacity-85 backdrop-blur-md transition-opacity hover:bg-poster-pill hover:opacity-100"
                          >
                            <Plus />
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Panel cinematográfico in-situ al seleccionar un póster de este estante */}
            {selectedInTier && (
              <VerdictInspector
                game={gameOf(selectedInTier.appid)}
                pick={selectedInTier}
                onClose={() => setSelectedAppId(null)}
                onAddRun={
                  onAddRun && (selectedInTier.history?.length ?? 0) < MAX_PLAYTHROUGHS
                    ? () => onAddRun({ game: gameOf(selectedInTier.appid), pick: selectedInTier })
                    : undefined
                }
                onEditLatest={
                  onEdit && selectedInTier.history?.length
                    ? () =>
                        onEdit({
                          game: gameOf(selectedInTier.appid),
                          pick: selectedInTier,
                          entry: selectedInTier.history!.at(-1),
                        })
                    : undefined
                }
              />
            )}
          </section>
        );
      })}
    </div>
  );
}

function VerdictInspector({
  game,
  pick,
  onClose,
  onAddRun,
  onEditLatest,
}: {
  game: Game;
  pick: Pick & { rating: number };
  onClose: () => void;
  onAddRun?: () => void;
  onEditLatest?: () => void;
}) {
  const isMasterpiece = pick.rating >= 4.5;

  return (
    <div
      className={cn(
        "diary-scene-enter relative overflow-hidden rounded-2xl border bg-card/95 shadow-lg",
        isMasterpiece ? "border-ember/30" : "border-border-strong",
      )}
    >
      {/* Atmósfera cromática difuminada derivada del arte del juego (sin recortes bruscos) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <HeroBannerArtwork
          appid={pick.appid}
          className="h-full w-full scale-125 opacity-[0.16] blur-2xl saturate-150"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, transparent 0%, color-mix(in oklch, var(--card) 82%, transparent) 48%, var(--card) 100%)",
          }}
        />
      </div>

      {/* Cabecera editorial con póster 2:3 nítido */}
      <div className="relative z-1 flex items-start gap-3.5 border-b border-border/70 p-4 sm:gap-4 sm:p-5">
        <div
          className={cn(
            "relative h-[78px] w-[52px] shrink-0 overflow-hidden rounded-lg border",
            isMasterpiece ? "border-ember/45" : "border-glass-rim",
          )}
          style={{ boxShadow: "var(--poster-shadow)" }}
        >
          <PosterArtwork appid={pick.appid} name={game.name} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={isMasterpiece ? "ember" : "secondary"}>
              {isMasterpiece && <Sparkles data-icon="inline-start" />}
              {num(pick.rating)} ★ · {ratingEpithet(pick.rating)}
            </Badge>
            {game.console ? (
              <ConsoleBadge console={game.console.console} size="sm" interactive />
            ) : (
              pick.steam && <Badge variant="outline">En Steam</Badge>
            )}
          </div>
          <h3 className="truncate type-title text-foreground">{game.name}</h3>
        </div>

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Cerrar detalle"
          onClick={onClose}
          className="shrink-0 text-muted-foreground hover:text-foreground"
        >
          <X />
        </Button>
      </div>

      <div className="relative z-1 flex flex-col gap-4 p-4 sm:p-5">
        {(pick.history?.length ?? 0) > 1 ? (
          <PlaythroughList history={pick.history!} />
        ) : pick.review ? (
          <blockquote className="max-w-prose border-l-2 border-ember/50 pl-4 type-body leading-relaxed break-words whitespace-pre-line text-foreground/92">
            {pick.review}
          </blockquote>
        ) : (
          <p className="type-caption italic text-subtle-foreground">Sin reseña escrita todavía.</p>
        )}

        {(onAddRun || onEditLatest) && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {onAddRun && (
              <Button variant="outline" size="sm" onClick={onAddRun}>
                <Plus data-icon="inline-start" />
                Agregar otra vuelta
              </Button>
            )}
            {onEditLatest && (
              <Button variant="secondary" size="sm" onClick={onEditLatest}>
                Editar última vuelta
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

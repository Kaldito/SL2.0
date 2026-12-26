import { useMemo, useState, type CSSProperties } from "react";
import {
  ChevronDown,
  Clock,
  FileText,
  Pencil,
  Plus,
  RotateCw,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { cn } from "cn";
import { GameLogoArtwork, HeroBannerArtwork, PosterArtwork } from "@/components/library/game-artwork";
import { formatRunRoman, ratingEpithet, StarRating } from "@/components/rate-game-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONSOLES } from "@/lib/console";
import { type Game, hours, num } from "@/lib/games";
import { MAX_PLAYTHROUGHS, type Pick, type Playthrough, shortDay } from "@/lib/picks";
import type { SpotlightTone } from "./campaign-stage";
import type { PlaythroughTarget } from "./playthrough-dialog";

export type DiaryEntry = {
  pick: Pick;
  entry: Playthrough;
  run: number;
  prevRating: number | null;
};

const UNDATED = "Sin fecha";

const monthOf = (t: Playthrough) =>
  t.undated ? UNDATED : new Date(t.finished_at * 1000).toLocaleDateString("es", { month: "long", year: "numeric" });

const dayKeyOf = (t: Playthrough) => {
  if (t.undated) return "undated";
  const d = new Date(t.finished_at * 1000);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

const weekdayShort = (epochSeconds: number) =>
  new Date(epochSeconds * 1000)
    .toLocaleDateString("es", { weekday: "short" })
    .replace(/\.$/, "")
    .slice(0, 3)
    .toUpperCase();

function splitMonthTitle(label: string): { primary: string; year: string | null } {
  if (label === UNDATED) return { primary: UNDATED, year: null };
  const match = label.match(/^(.+?)\s+de\s+(\d{4})$/i);
  if (match) return { primary: match[1], year: match[2] };
  return { primary: label, year: null };
}

/** Construye la lista cronológica de vueltas con el delta respecto a la vuelta anterior del mismo juego. */
export function buildDiaryEntries(rated: Pick[]): DiaryEntry[] {
  return rated
    .flatMap((pick) => {
      const history = pick.history ?? [];
      return history.map((entry, i) => ({
        pick,
        entry,
        run: i + 1,
        prevRating: i > 0 ? history[i - 1].rating : null,
      }));
    })
    .sort(
      (a, b) =>
        Number(a.entry.undated ?? false) - Number(b.entry.undated ?? false) ||
        b.entry.finished_at - a.entry.finished_at ||
        b.entry.id - a.entry.id,
    );
}

/**
 * El Almanaque Cinematográfico (Diario rediseñado):
 * - Titulares de mes monumentales directo sobre el lienzo con resumen del mes.
 * - Sellos de calendario escultóricos que agrupan múltiples entradas del mismo día con un hilo luminoso.
 * - Pósters verticales 2:3, semántica Ice Teal para rejugadas, Arco de Rejugada (delta de estrellas)
 *   y Despliegue de Escena in-situ con `HeroBannerArtwork` + `GameLogoArtwork`.
 */
export function GameDiary({
  entries,
  gameOf,
  onEdit,
  onAddRun,
  onSpotlightChange,
  onSpotlightReset,
}: {
  entries: DiaryEntry[];
  gameOf: (appid: number) => Game;
  /** Sin esto (perfil ajeno) no se pueden editar ni agregar vueltas. */
  onEdit?: (target: PlaythroughTarget) => void;
  onAddRun?: (target: PlaythroughTarget) => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const months = useMemo(() => {
    const map = new Map<string, DiaryEntry[]>();
    for (const item of entries) {
      const month = monthOf(item.entry);
      const list = map.get(month);
      if (list) list.push(item);
      else map.set(month, [item]);
    }
    return [...map].map(([month, items]) => {
      const dayGroups: { key: string; undated: boolean; finishedAt: number; items: DiaryEntry[] }[] = [];
      for (const item of items) {
        const key = dayKeyOf(item.entry);
        const last = dayGroups.at(-1);
        if (last && last.key === key && !item.entry.undated) {
          last.items.push(item);
        } else {
          dayGroups.push({
            key: item.entry.undated ? `undated-${item.entry.id}` : key,
            undated: Boolean(item.entry.undated),
            finishedAt: item.entry.finished_at,
            items: [item],
          });
        }
      }
      const avgRating = items.reduce((sum, x) => sum + x.entry.rating, 0) / items.length;
      return { month, items, dayGroups, avgRating };
    });
  }, [entries]);

  return (
    <div className="flex flex-col gap-9">
      {months.map(({ month, items, dayGroups, avgRating }) => {
        const { primary, year } = splitMonthTitle(month);
        return (
          <section key={month} aria-label={month} className="flex flex-col gap-3">
            {/* Titular monumental del mes directamente sobre el lienzo */}
            <header className="flex items-baseline gap-3 px-1">
              <h3 className="type-title capitalize text-foreground">{primary}</h3>
              {year && <span className="type-caption font-medium text-subtle-foreground tabular-nums">{year}</span>}
              <div aria-hidden="true" className="h-px flex-1 bg-gradient-to-r from-border-strong via-border to-transparent" />
              <span className="shrink-0 type-caption text-subtle-foreground tabular-nums">
                {num(items.length)} {items.length === 1 ? "título" : "títulos"} · ★ {avgRating.toFixed(1)}
              </span>
            </header>

            <ul className="flex flex-col gap-2.5">
              {dayGroups.map((group) => {
                const multiDay = group.items.length > 1;
                const dateObj = new Date(group.finishedAt * 1000);
                const dayNumber = dateObj.getDate();
                const weekday = weekdayShort(group.finishedAt);

                return group.items.map((item, idxInDay) => {
                  const { pick, entry, run, prevRating } = item;
                  const game = gameOf(pick.appid);
                  const expanded = expandedId === entry.id;
                  const isMasterpiece = entry.rating >= 4.5;
                  const isFirstOfDay = idxInDay === 0;
                  const isLastOfDay = idxInDay === group.items.length - 1;
                  const delta = prevRating != null ? Number((entry.rating - prevRating).toFixed(1)) : null;
                  const canAddMore = Boolean(onAddRun && (pick.history?.length ?? 0) < MAX_PLAYTHROUGHS);
                  const spotlightTone: SpotlightTone = isMasterpiece ? "ember" : run > 1 ? "teal" : "cobalt";

                  return (
                    <li
                      key={entry.id}
                      onPointerEnter={() => onSpotlightChange?.(pick.appid, spotlightTone)}
                      onPointerLeave={() => onSpotlightReset?.()}
                      className="flex items-stretch gap-3 sm:gap-4"
                    >
                      {/* Columna fija de Sello de Calendario (agrupa entradas del mismo día con hilo luminoso) */}
                      <div className="relative flex w-12 shrink-0 flex-col items-center sm:w-14">
                        {!group.undated ? (
                          isFirstOfDay ? (
                            <time
                              dateTime={dateObj.toISOString()}
                              className={cn(
                                "relative z-1 flex w-12 flex-col items-center justify-center rounded-2xl border px-1 py-2 text-center transition-colors duration-160 sm:w-13",
                                isMasterpiece
                                  ? "border-ember/30 bg-ember-soft/60 text-foreground"
                                  : "border-glass-rim bg-card/75 text-foreground",
                              )}
                            >
                              <span className="type-title leading-none tabular-nums">{dayNumber}</span>
                              <span className="mt-1 type-eyebrow text-[10px] text-subtle-foreground">{weekday}</span>
                            </time>
                          ) : (
                            <div aria-hidden="true" className="relative flex h-full w-full items-center justify-center">
                              <span className="size-2 rounded-4xl border border-ember/50 bg-background" />
                            </div>
                          )
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-12 w-12 items-center justify-center rounded-2xl border border-dashed border-border bg-card/40 type-caption text-subtle-foreground"
                          >
                            —
                          </div>
                        )}

                        {/* Hilo luminoso que conecta múltiples juegos terminados el mismo día */}
                        {!group.undated && multiDay && !isLastOfDay && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute top-13 -bottom-3 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-ember/45 via-border-strong to-ember/35"
                          />
                        )}
                        {!group.undated && multiDay && !isFirstOfDay && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-3 bottom-1/2 left-1/2 w-px -translate-x-1/2 bg-border-strong"
                          />
                        )}
                      </div>

                      {/* Lámina de Diario (Diary Plate) */}
                      <div
                        className={cn(
                          "group/plate relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border transition-[border-color,background-color,box-shadow] duration-180 ease-out",
                          expanded
                            ? "border-ember/35 bg-card/90 shadow-lg"
                            : isMasterpiece
                              ? "border-ember/20 bg-card/72 hover:border-ember/40 hover:bg-card/88"
                              : "border-border bg-card/65 hover:border-border-strong hover:bg-card/85",
                        )}
                        style={
                          expanded
                            ? ({ boxShadow: "inset 0 1px 0 var(--specular), var(--elevation-lg)" } as CSSProperties)
                            : ({ boxShadow: "inset 0 1px 0 var(--specular)" } as CSSProperties)
                        }
                      >
                        {/* Fila compacta y escaneable (alineación fija tipo Letterboxd) */}
                        <div className="flex items-center gap-3.5 px-3 py-2.5 sm:gap-4 sm:px-3.5">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => setExpandedId((cur) => (cur === entry.id ? null : entry.id))}
                            onKeyDown={(e) => {
                              if (e.key === "Escape" && expanded) {
                                e.stopPropagation();
                                setExpandedId(null);
                              }
                            }}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/65 focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-xl sm:gap-4"
                          >
                            {/* Póster 2:3 con elevación táctil */}
                            <div
                              className={cn(
                                "relative h-[66px] w-11 shrink-0 overflow-hidden rounded-lg border transition-transform duration-200 ease-[var(--ease-out-expo)] group-hover/plate:-translate-y-0.5 group-hover/plate:scale-[1.03] sm:h-[72px] sm:w-12",
                                isMasterpiece ? "border-ember/45" : "border-glass-rim",
                              )}
                              style={{ boxShadow: "var(--poster-shadow)" }}
                            >
                              <PosterArtwork appid={pick.appid} name={game.name} />
                            </div>

                            {/* Bloque editorial central */}
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="truncate type-subhead font-semibold text-foreground">{game.name}</span>
                                {run > 1 && (
                                  <Badge variant="teal">
                                    <RotateCw data-icon="inline-start" />
                                    Vuelta {formatRunRoman(run)}
                                  </Badge>
                                )}
                                {game.console && <Badge variant="outline">{CONSOLES[game.console.console]}</Badge>}
                                {pick.steam && (
                                  <Badge variant="outline" className="hidden sm:inline-flex">
                                    En Steam
                                  </Badge>
                                )}
                              </div>

                              {/* Metadatos: horas, meta y Arco de Rejugada */}
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 type-caption text-subtle-foreground tabular-nums">
                                {Boolean(entry.played) && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="size-3" aria-hidden="true" />
                                    {hours(entry.played!)}
                                  </span>
                                )}
                                {entry.goal_hours != null && (
                                  <span className="inline-flex items-center gap-1">
                                    <Target className="size-3" aria-hidden="true" />
                                    Meta {num(entry.goal_hours)} h
                                  </span>
                                )}
                                {delta !== null && delta !== 0 && (
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1 font-medium",
                                      delta > 0 ? "text-ember-text" : "text-primary-text",
                                    )}
                                  >
                                    {delta > 0 ? (
                                      <TrendingUp className="size-3" aria-hidden="true" />
                                    ) : (
                                      <TrendingDown className="size-3" aria-hidden="true" />
                                    )}
                                    {delta > 0 ? `+${num(delta)}` : num(delta)}★ vs Vuelta {formatRunRoman(run - 1)}
                                  </span>
                                )}
                                {entry.review && !expanded && (
                                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                                    <FileText className="size-3" aria-hidden="true" />
                                    Reseña
                                  </span>
                                )}
                              </div>

                              {/* Extracto de reseña (máx. 2 líneas) cuando está colapsado */}
                              {entry.review && !expanded && (
                                <p className="line-clamp-2 type-caption text-muted-foreground">{entry.review}</p>
                              )}
                            </div>

                            {/* Bloque derecho fijo: Estrellas + indicador de despliegue */}
                            <div className="flex shrink-0 items-center gap-2.5 pl-1">
                              <div className="flex flex-col items-end gap-0.5">
                                <StarRating value={entry.rating} thermodynamic />
                                {isMasterpiece && (
                                  <span className="hidden type-eyebrow text-[10px] text-ember-text sm:inline">
                                    {ratingEpithet(entry.rating)}
                                  </span>
                                )}
                              </div>
                              <ChevronDown
                                aria-hidden="true"
                                className={cn(
                                  "size-4 text-subtle-foreground transition-transform duration-200 ease-[var(--ease-out-expo)]",
                                  expanded && "rotate-180 text-foreground",
                                )}
                              />
                            </div>
                          </button>

                          {/* Botón de edición rápido (fuera del botón expansor para accesibilidad y cero conflictos) */}
                          {onEdit && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Editar ${game.name}`}
                              title="Editar"
                              onClick={() => onEdit({ game, pick, entry })}
                              className="shrink-0 text-muted-foreground hover:text-foreground"
                            >
                              <Pencil />
                            </Button>
                          )}
                        </div>

                        {/* Despliegue de Escena Cinematográfica (Inline Cinema Expansion) */}
                        {expanded && (
                          <DiaryExpandedScene
                            game={game}
                            pick={pick}
                            entry={entry}
                            run={run}
                            onEdit={onEdit ? () => onEdit({ game, pick, entry }) : undefined}
                            onAddRun={canAddMore ? () => onAddRun!({ game, pick }) : undefined}
                          />
                        )}
                      </div>
                    </li>
                  );
                });
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function DiaryExpandedScene({
  game,
  pick,
  entry,
  run,
  onEdit,
  onAddRun,
}: {
  game: Game;
  pick: Pick;
  entry: Playthrough;
  run: number;
  onEdit?: () => void;
  onAddRun?: () => void;
}) {
  const [hasLogo, setHasLogo] = useState(false);
  const history = pick.history ?? [];
  const epithet = ratingEpithet(entry.rating);

  return (
    <div className="diary-scene-enter border-t border-border">
      {/* Cabecera cinematográfica con HeroBannerArtwork + GameLogoArtwork */}
      <div className="relative h-36 overflow-hidden sm:h-40">
        <HeroBannerArtwork appid={pick.appid} className="absolute inset-0 scale-102" />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, oklch(0.11 0.016 250 / 28%) 0%, oklch(0.11 0.016 250 / 82%) 72%, oklch(0.11 0.016 250 / 96%) 100%)",
          }}
        />
        <div className="relative z-1 flex h-full flex-col justify-between p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={entry.rating >= 4.5 ? "ember" : "secondary"}>
                {entry.rating >= 4.5 && <Sparkles data-icon="inline-start" />}
                {num(entry.rating)} ★ · {epithet}
              </Badge>
              <Badge variant={run > 1 ? "teal" : "outline"} className={run === 1 ? "border-poster-pill-border bg-poster-pill text-poster-fg" : undefined}>
                {run === 1 ? "Primera vuelta" : `Vuelta ${formatRunRoman(run)}`}
              </Badge>
            </div>
            <span className="rounded-4xl border border-poster-pill-border bg-poster-pill px-2.5 py-0.5 type-caption text-poster-fg tabular-nums backdrop-blur-md">
              {entry.undated ? "Sin fecha" : shortDay(entry.finished_at)}
            </span>
          </div>

          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <GameLogoArtwork appid={pick.appid} onReadyChange={setHasLogo} className="max-h-11 sm:max-h-12" />
              {!hasLogo && <p className="truncate type-title text-poster-fg">{game.name}</p>}
            </div>
            {Boolean(entry.played) && (
              <span className="shrink-0 type-caption text-poster-fg-muted tabular-nums">
                {hours(entry.played!)}
                {entry.goal_hours != null ? ` / ${num(entry.goal_hours)} h` : ""}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Cuerpo editorial de la reseña + evolución de vueltas */}
      <div className="flex flex-col gap-4 bg-card/95 p-4 sm:p-5">
        {entry.review ? (
          <blockquote className="max-w-prose border-l-2 border-ember/45 pl-4 type-body leading-relaxed break-words whitespace-pre-line text-foreground/92">
            {entry.review}
          </blockquote>
        ) : (
          <p className="type-caption italic text-subtle-foreground">
            Sin reseña escrita para esta vuelta.
          </p>
        )}

        {/* Arco de todas las vueltas si lo terminó más de una vez */}
        {history.length > 1 && (
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-background/45 p-3">
            <p className="type-eyebrow text-subtle-foreground">Evolución por vuelta</p>
            <div className="flex flex-wrap items-center gap-2">
              {history.map((h, i) => {
                const isCurrent = h.id === entry.id;
                return (
                  <span
                    key={h.id}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-4xl border px-2.5 py-1 type-caption tabular-nums",
                      isCurrent
                        ? "border-ember/45 bg-ember-soft text-ember-text font-medium"
                        : "border-border bg-card/70 text-muted-foreground",
                    )}
                  >
                    <span>{i === 0 ? "Vuelta I" : `Vuelta ${formatRunRoman(i + 1)}`}</span>
                    <span aria-hidden="true" className="opacity-45">·</span>
                    <span>★ {num(h.rating)}</span>
                    {!h.undated && (
                      <>
                        <span aria-hidden="true" className="opacity-45">·</span>
                        <span>{new Date(h.finished_at * 1000).getFullYear()}</span>
                      </>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {(onEdit || onAddRun) && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {onAddRun && (
              <Button variant="outline" size="sm" onClick={onAddRun}>
                <Plus data-icon="inline-start" />
                Registrar otra vuelta
              </Button>
            )}
            {onEdit && (
              <Button variant="secondary" size="sm" onClick={onEdit}>
                <Pencil data-icon="inline-start" />
                Editar esta vuelta
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

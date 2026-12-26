import { useMemo, useState } from "react";
import { BookOpen, FileText, Gamepad2, Plus, RotateCw, Search, Sparkles, Star, X } from "lucide-react";
import { cn } from "cn";
import { PosterArtwork } from "@/components/library/game-artwork";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { consolePicks, type ConsoleRun, CONSOLES } from "@/lib/console";
import { type Game, num } from "@/lib/games";
import { MAX_PLAYTHROUGHS, type Pick } from "@/lib/picks";
import type { SpotlightTone } from "./campaign-stage";
import { ConsoleSearchDialog } from "./console-search-dialog";
import { buildDiaryEntries, GameDiary } from "./game-diary";
import { PlaythroughDialog, type PlaythroughTarget } from "./playthrough-dialog";
import { VerdictWall } from "./verdict-wall";

const RATING_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5] as const;

type YearFilter = "all" | "undated" | number;

/**
 * Sección Diario y Veredictos (evolución espacial inspirada en el Diario de Letterboxd):
 * - Barra flotante de comando en Liquid Glass con selector Diario/Veredictos, histograma Ember interactivo,
 *   píldoras de año, filtros rápidos («Con reseña», «Rejugados») y botón «+ Registrar vuelta».
 * - Contenido edge-to-edge sobre el lienzo sin cajas pesadas.
 */
export function GameReviews({
  games,
  picks,
  consoleRuns,
  other,
  onPicksChange,
  onConsoleChange,
  onSpotlightChange,
  onSpotlightReset,
}: {
  games: Game[];
  picks: Pick[] | null | undefined;
  /** Los juegos de consola que terminó: salen mezclados con los de Steam. */
  consoleRuns?: ConsoleRun[] | null;
  /** Es el perfil de otro usuario: los textos van en tercera persona y sin controles de edición. */
  other?: boolean;
  /** Sin esto (perfil ajeno) no se pueden editar ni agregar. */
  onPicksChange?: (next: Pick[] | null) => void;
  onConsoleChange?: (next: ConsoleRun[]) => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
}) {
  const [view, setView] = useState("diary");
  const [target, setTarget] = useState<PlaythroughTarget | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);

  // Filtros interactivos compartidos entre Diario y Veredictos
  const [yearFilter, setYearFilter] = useState<YearFilter>("all");
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [onlyReviewed, setOnlyReviewed] = useState(false);
  const [onlyReplays, setOnlyReplays] = useState(false);

  const onConsole = useMemo(() => consolePicks(consoleRuns ?? []), [consoleRuns]);

  const rated = useMemo(
    () =>
      [...(picks ?? []), ...onConsole.picks]
        .filter((p): p is Pick & { rating: number } => p.rating != null)
        .sort((a, b) => b.rating - a.rating),
    [picks, onConsole],
  );

  const gameMap = useMemo(
    () => new Map([...games, ...onConsole.games].map((g) => [g.appid, g])),
    [games, onConsole],
  );
  const gameOf = (appid: number): Game =>
    gameMap.get(appid) ?? { appid, name: `App ${appid}`, owned: false, playtime: 0 };

  const allEntries = useMemo(() => buildDiaryEntries(rated), [rated]);

  // Años disponibles y si existen entradas sin fecha
  const { years, hasUndated } = useMemo(() => {
    const yearSet = new Set<number>();
    let undated = false;
    for (const item of allEntries) {
      if (item.entry.undated) undated = true;
      else yearSet.add(new Date(item.entry.finished_at * 1000).getFullYear());
    }
    return { years: [...yearSet].sort((a, b) => b - a), hasUndated: undated };
  }, [allEntries]);

  // Distribución de calificaciones (para el histograma Ember interactivo)
  const distribution = useMemo(() => {
    const counts = new Map<number, number>();
    if (view === "diary") {
      for (const item of allEntries) {
        counts.set(item.entry.rating, (counts.get(item.entry.rating) ?? 0) + 1);
      }
    } else {
      for (const pick of rated) {
        counts.set(pick.rating, (counts.get(pick.rating) ?? 0) + 1);
      }
    }
    let max = 0;
    for (const c of counts.values()) if (c > max) max = c;
    return { counts, max };
  }, [allEntries, rated, view]);

  const filteredEntries = useMemo(() => {
    return allEntries.filter(({ entry, run }) => {
      if (yearFilter === "undated" && !entry.undated) return false;
      if (typeof yearFilter === "number") {
        if (entry.undated || new Date(entry.finished_at * 1000).getFullYear() !== yearFilter) return false;
      }
      if (ratingFilter !== null && entry.rating !== ratingFilter) return false;
      if (onlyReviewed && !entry.review) return false;
      if (onlyReplays && run < 2) return false;
      return true;
    });
  }, [allEntries, yearFilter, ratingFilter, onlyReviewed, onlyReplays]);

  const filteredRated = useMemo(() => {
    return rated.filter((pick) => {
      if (ratingFilter !== null && pick.rating !== ratingFilter) return false;
      if (onlyReviewed && !pick.review && !pick.history?.some((h) => Boolean(h.review))) return false;
      if (onlyReplays && (pick.history?.length ?? 0) < 2) return false;
      return true;
    });
  }, [rated, ratingFilter, onlyReviewed, onlyReplays]);

  const hasActiveFilters =
    (view === "diary" && yearFilter !== "all") || ratingFilter !== null || onlyReviewed || onlyReplays;

  const clearFilters = () => {
    setYearFilter("all");
    setRatingFilter(null);
    setOnlyReviewed(false);
    setOnlyReplays(false);
  };

  const eligibleForNewRun = useMemo(
    () => rated.filter((p) => (p.history?.length ?? 0) < MAX_PLAYTHROUGHS),
    [rated],
  );

  const consoleButton = onConsoleChange && picks && (
    <Button variant="outline" size="sm" onClick={() => setConsoleOpen(true)}>
      <Gamepad2 data-icon="inline-start" />
      Agregar de consola
    </Button>
  );
  const dialogs = onPicksChange && (
    <>
      <PlaythroughDialog
        target={target}
        onClose={() => setTarget(null)}
        onPicksChange={onPicksChange}
        onConsoleChange={onConsoleChange}
      />
      <QuickRunPickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        picks={eligibleForNewRun}
        gameOf={gameOf}
        onSelect={(pick) => {
          setPickerOpen(false);
          setTarget({ game: gameOf(pick.appid), pick });
        }}
      />
      <ConsoleSearchDialog open={consoleOpen} onClose={() => setConsoleOpen(false)} onSelect={(game) => setTarget({ game })} />
    </>
  );

  if (!rated.length) {
    return (
      <Card variant="glass" className="flex-row items-center gap-3.5 px-6 py-7">
        <div
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-ember/25 bg-ember-soft text-ember-text"
        >
          <Star className="size-4.5" />
        </div>
        <p className="flex-1 type-body text-muted-foreground">
          {picks === null
            ? "Únete en Usuarios para calificar los juegos que termines."
            : other
              ? "Todavía no ha calificado ningún juego."
              : "Todavía no has calificado ningún juego. Te lo pediremos al terminar uno."}
          {consoleButton &&
            " SL2.0 está pensada para usarse con Steam, pero también puedes registrar los juegos de consola que son importantes para ti."}
        </p>
        {consoleButton}
        {dialogs}
      </Card>
    );
  }

  const totalShown = view === "diary" ? filteredEntries.length : filteredRated.length;
  const totalBase = view === "diary" ? allEntries.length : rated.length;
  const avgRating =
    view === "diary"
      ? allEntries.length
        ? allEntries.reduce((s, x) => s + x.entry.rating, 0) / allEntries.length
        : 0
      : rated.reduce((s, p) => s + p.rating, 0) / rated.length;

  const showYearStrip = view === "diary" && (years.length > 1 || (years.length === 1 && hasUndated));

  return (
    <div className="flex flex-col gap-6">
      <Tabs value={view} onValueChange={setView} className="gap-6">
        {/* Barra de Comando Flotante en Liquid Glass */}
        <div className="flex flex-col gap-3.5 rounded-3xl liquid-glass p-3.5 sm:p-4">
          {/* Fila 1: Selector de lente + métricas + CTA + Registrar vuelta */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="diary">
                <BookOpen className="size-3.5" aria-hidden="true" />
                Diario
              </TabsTrigger>
              <TabsTrigger value="ratings">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Veredictos
              </TabsTrigger>
            </TabsList>

            <div className="flex flex-wrap items-center gap-2.5">
              <p className="type-caption text-subtle-foreground tabular-nums">
                {hasActiveFilters
                  ? `${num(totalShown)} de ${num(totalBase)}`
                  : view === "diary"
                    ? `${num(totalBase)} ${totalBase === 1 ? "vez terminado" : "veces terminado"}`
                    : `${num(totalBase)} ${totalBase === 1 ? "juego" : "juegos"}`}
                {avgRating > 0 && ` · ★ ${avgRating.toFixed(1)}`}
              </p>

              {consoleButton}
              {onPicksChange && eligibleForNewRun.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (eligibleForNewRun.length === 1) {
                      const only = eligibleForNewRun[0];
                      setTarget({ game: gameOf(only.appid), pick: only });
                    } else {
                      setPickerOpen(true);
                    }
                  }}
                >
                  <Plus data-icon="inline-start" />
                  Registrar vuelta
                </Button>
              )}
            </div>
          </div>

          {/* Fila 2: Histograma Ember Interactivo + Filtros de Año / Rápidos */}
          <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-end sm:justify-between">
            {/* Espectro de calificaciones interactivo estilo Letterboxd en Ember Gold */}
            <div className="flex items-end gap-2">
              <div
                role="group"
                aria-label="Filtrar por calificación"
                className="flex h-10 items-end gap-1 rounded-xl border border-border bg-background/45 px-2.5 py-1.5"
              >
                {RATING_STEPS.map((step) => {
                  const count = distribution.counts.get(step) ?? 0;
                  const active = ratingFilter === step;
                  const pct = distribution.max > 0 ? Math.max(count > 0 ? 22 : 8, (count / distribution.max) * 100) : 8;
                  return (
                    <button
                      key={step}
                      type="button"
                      disabled={count === 0 && !active}
                      aria-pressed={active}
                      aria-label={`${num(step)} estrellas: ${num(count)} ${count === 1 ? "entrada" : "entradas"}`}
                      title={`${num(step)}★ (${num(count)})`}
                      onClick={() => setRatingFilter((cur) => (cur === step ? null : step))}
                      className={cn(
                        "group/bar relative flex h-full w-3 items-end justify-center rounded-xs outline-none transition-transform duration-140 focus-visible:ring-2 focus-visible:ring-ring/65",
                        count > 0 ? "cursor-pointer hover:scale-y-110" : "cursor-default opacity-35",
                      )}
                    >
                      <span
                        className={cn(
                          "block w-2 rounded-t-xs transition-[background-color,box-shadow,height] duration-180",
                          active
                            ? "bg-ember shadow-[0_0_10px_oklch(0.785_0.162_72/0.65)]"
                            : count > 0
                              ? step >= 4.5
                                ? "bg-ember/75 group-hover/bar:bg-ember"
                                : "bg-primary-text/55 group-hover/bar:bg-ember/80"
                              : "bg-muted-foreground/25",
                        )}
                        style={{ height: `${pct}%` }}
                      />
                    </button>
                  );
                })}
              </div>
              {ratingFilter !== null && (
                <Badge variant="ember" className="self-center tabular-nums">
                  {num(ratingFilter)} ★
                </Badge>
              )}
            </div>

            {/* Píldoras de año + filtros rápidos */}
            <div className="flex flex-wrap items-center gap-1.5">
              {showYearStrip && (
                <>
                  <FilterPill active={yearFilter === "all"} onClick={() => setYearFilter("all")}>
                    Todos
                  </FilterPill>
                  {years.map((y) => (
                    <FilterPill key={y} active={yearFilter === y} onClick={() => setYearFilter(y)}>
                      {y}
                    </FilterPill>
                  ))}
                  {hasUndated && (
                    <FilterPill active={yearFilter === "undated"} onClick={() => setYearFilter("undated")}>
                      Sin fecha
                    </FilterPill>
                  )}
                  <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-border-strong" />
                </>
              )}

              <FilterPill active={onlyReviewed} onClick={() => setOnlyReviewed((v) => !v)}>
                <FileText className="size-3" aria-hidden="true" />
                Con reseña
              </FilterPill>
              <FilterPill active={onlyReplays} onClick={() => setOnlyReplays((v) => !v)} tone="teal">
                <RotateCw className="size-3" aria-hidden="true" />
                Rejugados
              </FilterPill>

              {hasActiveFilters && (
                <Button variant="ghost" size="xs" onClick={clearFilters} className="text-muted-foreground">
                  <X data-icon="inline-start" />
                  Limpiar
                </Button>
              )}
            </div>
          </div>
        </div>

        <TabsContent value="diary">
          {filteredEntries.length > 0 ? (
            <GameDiary
              entries={filteredEntries}
              gameOf={gameOf}
              onEdit={onPicksChange ? setTarget : undefined}
              onAddRun={onPicksChange ? setTarget : undefined}
              onSpotlightChange={onSpotlightChange}
              onSpotlightReset={onSpotlightReset}
            />
          ) : (
            <FilteredEmpty onClear={clearFilters} />
          )}
        </TabsContent>

        <TabsContent value="ratings">
          {filteredRated.length > 0 ? (
            <VerdictWall
              rated={filteredRated}
              gameOf={gameOf}
              onAddRun={onPicksChange ? setTarget : undefined}
              onEdit={onPicksChange ? setTarget : undefined}
              onSpotlightChange={onSpotlightChange}
              onSpotlightReset={onSpotlightReset}
            />
          ) : (
            <FilteredEmpty onClear={clearFilters} />
          )}
        </TabsContent>
      </Tabs>

      {dialogs}
    </div>
  );
}

function FilterPill({
  active,
  tone = "default",
  onClick,
  children,
}: {
  active: boolean;
  tone?: "default" | "teal";
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-4xl border px-2.5 type-caption font-medium tabular-nums transition-colors duration-140 outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
        active
          ? tone === "teal"
            ? "border-teal/45 bg-teal-soft text-teal-text"
            : "border-ember/40 bg-ember-soft text-ember-text"
          : "border-border bg-card/55 text-muted-foreground hover:border-border-strong hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function FilteredEmpty({ onClear }: { onClear: () => void }) {
  return (
    <Card variant="glass" className="items-center justify-between gap-4 px-6 py-7 sm:flex-row">
      <p className="type-body text-muted-foreground">Ninguna entrada coincide con los filtros actuales.</p>
      <Button variant="outline" size="sm" onClick={onClear}>
        Limpiar filtros
      </Button>
    </Card>
  );
}

/** Selector rápido con búsqueda para registrar una nueva vuelta desde el Diario en 1 clic. */
function QuickRunPickerDialog({
  open,
  onClose,
  picks,
  gameOf,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  picks: (Pick & { rating: number })[];
  gameOf: (appid: number) => Game;
  onSelect: (pick: Pick) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches = useMemo(
    () => picks.filter((p) => !q || gameOf(p.appid).name.toLowerCase().includes(q)),
    [picks, q, gameOf],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setQuery("");
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar otra vuelta</DialogTitle>
          <DialogDescription>Elige uno de tus juegos terminados para anotar una nueva partida en el Diario.</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar juego…"
            className="h-9 w-full rounded-xl border border-input bg-background/65 pr-3 pl-9 type-body text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
          />
        </div>

        <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
          {matches.map((pick) => {
            const game = gameOf(pick.appid);
            const runs = pick.history?.length ?? 1;
            return (
              <li key={pick.appid}>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    onSelect(pick);
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors duration-120 hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-ring/65 outline-none"
                >
                  <div className="h-11 w-[30px] shrink-0 overflow-hidden rounded-md border border-glass-rim">
                    <PosterArtwork appid={pick.appid} name={game.name} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate type-label text-foreground">{game.name}</p>
                    <p className="type-caption text-subtle-foreground tabular-nums">
                      {num(runs)} {runs === 1 ? "vuelta" : "vueltas"} · ★ {num(pick.rating)}
                      {game.console && ` · ${CONSOLES[game.console.console]}`}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
          {matches.length === 0 && (
            <li className="py-6 text-center type-caption text-muted-foreground">Sin coincidencias.</li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { confirm } from "@tauri-apps/plugin-dialog";
import { SearchX, Sparkles, Trophy } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { GamePosterCard } from "@/components/library/game-poster-card";
import { GameQuickLookDialog } from "@/components/library/game-quick-look-dialog";
import { GameRow } from "@/components/library/game-row";
import { LibraryToolbar, type FilterCounts } from "@/components/library/library-toolbar";
import {
  GRID_DENSITY_CLASSES,
  isGameCompleted,
  LIBRARY_SORTS,
  savedGridDensity,
  savedLibrarySort,
  savedViewMode,
  SLOT_LABELS,
  type GridDensity,
  type LibraryFilter,
  type LibrarySort,
  type LibraryViewMode,
} from "@/components/library/library-types";
import { type Pick, type Slot, track } from "@/Discover";
import { type Game, hours, num } from "@/lib/games";

// Sin mayúsculas ni acentos, para que "pokemon" encuentre "Pokémon".
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Escenario vivo de Biblioteca (Apple TV × Steam Deck):
 * cabecera editorial + progreso de colección, dock de búsqueda/filtros/zoom en Liquid Glass,
 * muro de portadas 2:3 (o lista editorial), atmósfera reactiva y Quick Look al seleccionar un juego.
 */
export function Library({
  games,
  completedHours = 10,
  picks: externalPicks,
  onPicksChange,
  onAmbientAppChange,
}: {
  games: Game[];
  completedHours?: number;
  picks?: Pick[] | null;
  onPicksChange?: (next: Pick[] | null) => void;
  onAmbientAppChange?: (appid: number | null) => void;
}) {
  // `null`: todavía no se unió al servidor y no hay dónde guardarlos. `undefined`: cargando.
  const [localPicks, setLocalPicks] = useState<Pick[] | null>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [sort, setSort] = useState<LibrarySort>(savedLibrarySort);
  const [viewMode, setViewMode] = useState<LibraryViewMode>(savedViewMode);
  const [density, setDensity] = useState<GridDensity>(savedGridDensity);
  const [inspectedAppId, setInspectedAppId] = useState<number | null>(null);
  const [hoveredAppId, setHoveredAppId] = useState<number | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const hoverTimerRef = useRef<number | undefined>(undefined);
  const blurTimerRef = useRef<number | undefined>(undefined);

  const controlled = onPicksChange !== undefined;
  const picks = controlled ? externalPicks : localPicks;
  const updatePicks = controlled ? onPicksChange : setLocalPicks;

  useEffect(() => {
    if (controlled) return;
    invoke<Pick[] | null>("get_picks").then(setLocalPicks, (e) => setError(String(e)));
  }, [controlled]);

  // Atajos de teclado locales de Biblioteca: `/` o `Ctrl+F` enfoca buscar; `Esc` limpia búsqueda.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === "/" && !inField) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape" && document.activeElement === searchRef.current) {
        if (query) setQuery("");
        searchRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [query]);

  useEffect(
    () => () => {
      window.clearTimeout(hoverTimerRef.current);
      window.clearTimeout(blurTimerRef.current);
    },
    [],
  );

  const statusByApp = useMemo(() => {
    const map = new Map<number, Pick["status"]>();
    if (picks) {
      for (const p of picks) map.set(p.appid, p.status);
    }
    return map;
  }, [picks]);

  // Estadísticas editoriales de toda la biblioteca
  const stats = useMemo(() => {
    let played = 0;
    let completed = 0;
    let totalMinutes = 0;
    let family = 0;
    let banned = 0;
    let topPlayed: Game | undefined;

    for (const g of games) {
      const st = statusByApp.get(g.appid);
      totalMinutes += g.playtime;
      if (g.playtime > 0) played += 1;
      if (isGameCompleted(g, completedHours, st)) completed += 1;
      if (!g.owned) family += 1;
      if (st === "banned") banned += 1;
      if (g.playtime > 0 && (!topPlayed || g.playtime > topPlayed.playtime)) topPlayed = g;
    }

    const total = games.length;
    const playedPct = total ? Math.round((played / total) * 100) : 0;
    const completedPct = total ? Math.round((completed / total) * 100) : 0;
    const playingCount = games.filter((g) => {
      const st = statusByApp.get(g.appid);
      return g.playtime > 0 && !isGameCompleted(g, completedHours, st);
    }).length;
    const unplayedCount = total - played;

    const counts: FilterCounts = {
      all: total,
      unplayed: unplayedCount,
      playing: playingCount,
      completed,
      family,
      banned,
    };

    return { total, played, playedPct, completed, completedPct, totalMinutes, counts, topPlayed };
  }, [games, completedHours, statusByApp]);

  // Si un filtro opcional (p. ej. Vetados) queda vacío tras cambiar un pick, volvemos a "all".
  useEffect(() => {
    if ((filter === "banned" && stats.counts.banned === 0) || (filter === "family" && stats.counts.family === 0)) {
      setFilter("all");
    }
  }, [filter, stats.counts.banned, stats.counts.family]);

  // Atmósfera dinámica de fondo: juego inspeccionado -> juego en hover -> Principal -> Secundario -> más jugado.
  const defaultAmbientAppId = useMemo(() => {
    const main = picks?.find((p) => p.status === "main")?.appid;
    if (main && games.some((g) => g.appid === main)) return main;
    const secondary = picks?.find((p) => p.status === "secondary")?.appid;
    if (secondary && games.some((g) => g.appid === secondary)) return secondary;
    return stats.topPlayed?.appid ?? games[0]?.appid ?? null;
  }, [games, picks, stats.topPlayed]);

  useEffect(() => {
    onAmbientAppChange?.(inspectedAppId ?? hoveredAppId ?? defaultAmbientAppId);
  }, [inspectedAppId, hoveredAppId, defaultAmbientAppId, onAmbientAppChange]);

  const handleAmbientFocus = useCallback((appid: number) => {
    window.clearTimeout(blurTimerRef.current);
    window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => setHoveredAppId(appid), 220);
  }, []);

  const handleAmbientBlur = useCallback((appid: number) => {
    window.clearTimeout(hoverTimerRef.current);
    window.clearTimeout(blurTimerRef.current);
    // Espera breve al cruzar el espacio entre tarjetas para no volver al fondo por defecto entre juego y juego.
    blurTimerRef.current = window.setTimeout(() => {
      setHoveredAppId((prev) => (prev === appid ? null : prev));
    }, 360);
  }, []);

  const handleSortChange = useCallback((next: LibrarySort) => {
    setSort(next);
    localStorage.setItem("sort", next);
  }, []);

  const handleViewModeChange = useCallback((next: LibraryViewMode) => {
    setViewMode(next);
    localStorage.setItem("libraryView", next);
  }, []);

  const handleDensityChange = useCallback((next: GridDensity) => {
    setDensity(next);
    localStorage.setItem("libraryDensity", next);
  }, []);

  const visibleGames = useMemo(() => {
    const q = fold(query.trim());
    const filtered = games.filter((g) => {
      if (q && !fold(g.name).includes(q)) return false;
      const st = statusByApp.get(g.appid);
      switch (filter) {
        case "unplayed":
          return g.playtime === 0;
        case "playing":
          return g.playtime > 0 && !isGameCompleted(g, completedHours, st);
        case "completed":
          return isGameCompleted(g, completedHours, st);
        case "family":
          return !g.owned;
        case "banned":
          return st === "banned";
        default:
          return true;
      }
    });
    return [...filtered].sort(LIBRARY_SORTS[sort][1]);
  }, [games, query, filter, sort, completedHours, statusByApp]);

  const inspectedGame = useMemo(
    () => (inspectedAppId !== null ? (games.find((g) => g.appid === inspectedAppId) ?? null) : null),
    [games, inspectedAppId],
  );

  const choose = useCallback(
    async (g: Game, slot: Slot) => {
      setError(undefined);
      const current = picks?.find((p) => p.status === slot);
      const name = current && (games.find((x) => x.appid === current.appid)?.name ?? `App ${current.appid}`);
      setBusy(true);
      try {
        const replace = `Tu juego ${SLOT_LABELS[slot]} es ${name}. ¿Lo cambias por ${g.name}?`;
        if (
          name &&
          !(await confirm(replace, { title: "SL2.0", kind: "warning", okLabel: "Cambiar", cancelLabel: "Cancelar" }))
        ) {
          return;
        }
        // El servidor quita al que estaba en ese lugar.
        updatePicks(await invoke<Pick[] | null>("set_pick", { appid: g.appid, status: slot }));
        track(`library_${slot}`, g.appid);
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [games, picks, updatePicks],
  );

  const updateStatus = useCallback(
    async (g: Game, nextStatus: Pick["status"] | null, action?: "complete" | "ban" | "drop") => {
      setError(undefined);
      setBusy(true);
      try {
        updatePicks(await invoke<Pick[] | null>("set_pick", { appid: g.appid, status: nextStatus }));
        if (action) track(action, g.appid);
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [updatePicks],
  );

  const canPick = Boolean(picks);

  return (
    <div className="flex flex-col gap-6">
      {/* Cabecera editorial + franja de métricas integrada al lienzo */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="type-hero text-foreground">Biblioteca</h1>
          {picks === null && (
            <p className="inline-flex items-center gap-1.5 type-caption text-muted-foreground">
              <Sparkles className="size-3.5 text-ember-text" aria-hidden="true" />
              Únete en Usuarios para elegir tu juego principal y secundario.
            </p>
          )}
        </div>

        {/* Editorial Metric Strip */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2.5 tabular-nums">
            <div className="flex items-baseline gap-2">
              <span className="type-title text-foreground">{num(stats.total)}</span>
              <span className="type-caption text-muted-foreground">juegos</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="type-title text-foreground">
                {num(stats.played)}/{num(stats.total)}
              </span>
              <span className="type-caption text-muted-foreground">jugados ({stats.playedPct} %)</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="inline-flex items-center gap-1.5 type-title text-foreground">
                <Trophy className="size-4 text-ember-text" aria-hidden="true" />
                {num(stats.completed)}
              </span>
              <span className="type-caption text-muted-foreground">completados</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="type-title text-foreground">{hours(stats.totalMinutes)}</span>
              <span className="type-caption text-muted-foreground">en total</span>
            </div>
          </div>

          {/* Separador vivo de progreso de colección (Ember = completados, Cobalt = jugados en curso) */}
          <div aria-hidden="true" className="relative h-0.5 w-full overflow-hidden rounded-4xl bg-border">
            <div
              className="absolute inset-y-0 left-0 bg-primary/70 transition-[width] duration-300 ease-out"
              style={{ width: `${stats.playedPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-ember transition-[width] duration-300 ease-out"
              style={{ width: `${stats.completedPct}%` }}
            />
          </div>
        </div>
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive-soft px-4 py-2.5 type-body text-destructive-text"
        >
          {error}
        </p>
      )}

      {/* Dock unificado Liquid Glass */}
      <LibraryToolbar
        searchRef={searchRef}
        query={query}
        onQueryChange={setQuery}
        filter={filter}
        onFilterChange={setFilter}
        counts={stats.counts}
        visibleCount={visibleGames.length}
        totalCount={stats.total}
        sort={sort}
        onSortChange={handleSortChange}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        density={density}
        onDensityChange={handleDensityChange}
      />

      {/* Estantería de portadas 2:3 o Lista editorial */}
      {games.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card/55 px-6 py-16 text-center">
          <p className="type-heading text-foreground">Tu biblioteca está vacía</p>
          <p className="max-w-sm type-body text-muted-foreground">
            Cuando añadas juegos a tu cuenta o te unas a una familia de Steam, aparecerán aquí.
          </p>
        </div>
      ) : visibleGames.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card/55 px-6 py-16 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-border bg-muted/70 text-muted-foreground">
            <SearchX className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="type-heading text-foreground">Sin coincidencias</p>
            <p className="mt-1 type-body text-muted-foreground">
              {query.trim()
                ? `No encontramos juegos que coincidan con “${query.trim()}”.`
                : "No hay juegos en esta categoría todavía."}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            Limpiar filtros
          </Button>
        </div>
      ) : viewMode === "grid" ? (
        <ul
          aria-label="Juegos de la biblioteca"
          className={cn("relative z-[1] grid", GRID_DENSITY_CLASSES[density])}
        >
          {visibleGames.map((g) => (
            <GamePosterCard
              key={g.appid}
              game={g}
              status={statusByApp.get(g.appid)}
              completedHours={completedHours}
              canPick={canPick}
              compact={density === "compact"}
              onInspect={(game) => setInspectedAppId(game.appid)}
              onChoose={choose}
              onAmbientFocus={handleAmbientFocus}
              onAmbientBlur={handleAmbientBlur}
            />
          ))}
        </ul>
      ) : (
        <ul
          aria-label="Juegos de la biblioteca"
          className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card/65 backdrop-blur-md [box-shadow:inset_0_1px_0_var(--specular),var(--elevation-sm)]"
        >
          {visibleGames.map((g) => (
            <GameRow
              key={g.appid}
              game={g}
              status={statusByApp.get(g.appid)}
              completedHours={completedHours}
              canPick={canPick}
              onInspect={(game) => setInspectedAppId(game.appid)}
              onChoose={choose}
              onAmbientFocus={handleAmbientFocus}
              onAmbientBlur={handleAmbientBlur}
            />
          ))}
        </ul>
      )}

      {/* Quick Look en Liquid Glass */}
      <GameQuickLookDialog
        game={inspectedGame}
        status={inspectedGame ? statusByApp.get(inspectedGame.appid) : undefined}
        completedHours={completedHours}
        picksLoaded={picks !== undefined}
        joinedServer={picks !== null}
        busy={busy}
        onOpenChange={(open) => {
          if (!open) setInspectedAppId(null);
        }}
        onChoose={choose}
        onDrop={(g) => updateStatus(g, null, "drop")}
        onComplete={(g) => updateStatus(g, "completed", "complete")}
        onBan={(g) => updateStatus(g, "banned", "ban")}
        onUnban={(g) => updateStatus(g, null)}
      />
    </div>
  );
}

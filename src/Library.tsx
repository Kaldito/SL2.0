import { memo, type Ref, useCallback, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { confirm } from "@tauri-apps/plugin-dialog";
import { SearchX, Sparkles, Trophy } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { GamePosterCard } from "@/components/library/game-poster-card";
import { GameQuickLookDialog, type LaunchOrigin } from "@/components/library/game-quick-look-dialog";
import { GameRow } from "@/components/library/game-row";
import { LibraryToolbar, type FilterCounts } from "@/components/library/library-toolbar";
import {
  GRID_DENSITY_CLASSES,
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
import { useVirtualWindow } from "@/components/library/use-virtual-window";
import { type Pick, type Slot, track } from "@/Discover";
import { type Game, hours, num } from "@/lib/games";
import { hasRun, isGameCompleted, needsRun, resolveSlot } from "@/lib/picks";
import { RateGameDialog } from "@/components/rate-game-dialog";
import { choosePick, RunGoalDialog } from "@/components/run-goal-dialog";

// Sin mayúsculas ni acentos, para que "pokemon" encuentre "Pokémon".
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export type LibraryHandle = {
  /** Abre la ficha de un juego encima de la vista actual, aunque Biblioteca esté oculta. */
  inspect: (game: Game, origin?: LaunchOrigin) => void;
};

/**
 * Escenario vivo de Biblioteca (Apple TV × Steam Deck):
 * cabecera editorial + progreso de colección, dock de búsqueda/filtros/zoom en Liquid Glass,
 * muro virtualizado de portadas 2:3 (o lista editorial), atmósfera reactiva y Quick Look.
 */
export const Library = memo(function Library({
  games,
  completedHours = 10,
  picks: externalPicks,
  onPicksChange,
  onAmbientAppChange,
  active = true,
  ref,
}: {
  games: Game[];
  completedHours?: number;
  picks?: Pick[] | null;
  onPicksChange?: (next: Pick[] | null) => void;
  onAmbientAppChange?: (appid: number | null) => void;
  active?: boolean;
  ref?: Ref<LibraryHandle>;
}) {
  // `null`: todavía no se unió al servidor y no hay dónde guardarlos. `undefined`: cargando.
  const [localPicks, setLocalPicks] = useState<Pick[] | null>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [sort, setSort] = useState<LibrarySort>(savedLibrarySort);
  const [viewMode, setViewMode] = useState<LibraryViewMode>(savedViewMode);
  const [density, setDensity] = useState<GridDensity>(savedGridDensity);
  const [inspectedAppId, setInspectedAppId] = useState<number | null>(null);
  const [launchOrigin, setLaunchOrigin] = useState<LaunchOrigin | null>(null);
  const [afterglow, setAfterglow] = useState<{ appid: number; key: number } | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const hoverTimerRef = useRef<number | undefined>(undefined);
  const blurTimerRef = useRef<number | undefined>(undefined);
  const afterglowTimerRef = useRef<number | undefined>(undefined);
  const pendingAfterglowAppIdRef = useRef<number | null>(null);

  // Hover ambiental sin estado React para evitar re-renderizar toda la biblioteca al pasar el cursor.
  const hoveredAppIdRef = useRef<number | null>(null);
  const inspectedAppIdRef = useRef<number | null>(null);
  const defaultAmbientAppIdRef = useRef<number | null>(null);
  const activeRef = useRef(active);
  const onAmbientAppChangeRef = useRef(onAmbientAppChange);

  const controlled = onPicksChange !== undefined;
  const picks = controlled ? externalPicks : localPicks;
  const updatePicks = controlled ? onPicksChange : setLocalPicks;

  const gamesRef = useRef(games);
  const picksRef = useRef(picks);
  gamesRef.current = games;
  picksRef.current = picks;
  inspectedAppIdRef.current = inspectedAppId;
  activeRef.current = active;
  onAmbientAppChangeRef.current = onAmbientAppChange;

  useEffect(() => {
    if (controlled) return;
    invoke<Pick[] | null>("get_picks").then(setLocalPicks, (e) => setError(String(e)));
  }, [controlled]);

  // Atajos de teclado locales de Biblioteca: `/` o `Ctrl+F` enfoca buscar; `Esc` limpia búsqueda.
  useEffect(() => {
    if (!active) return;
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
        if (searchRef.current?.value) setQuery("");
        searchRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  useEffect(
    () => () => {
      window.clearTimeout(hoverTimerRef.current);
      window.clearTimeout(blurTimerRef.current);
      window.clearTimeout(afterglowTimerRef.current);
    },
    [],
  );

  const triggerShelfAfterglow = useCallback((appid: number) => {
    window.clearTimeout(afterglowTimerRef.current);
    setAfterglow((prev) => ({ appid, key: (prev?.key ?? 0) + 1 }));
    afterglowTimerRef.current = window.setTimeout(() => {
      setAfterglow(null);
    }, 2000);
  }, []);

  // Precomputa nombres normalizados una sola vez al cargar la biblioteca.
  const foldedNameByApp = useMemo(() => {
    const map = new Map<number, string>();
    for (const g of games) map.set(g.appid, fold(g.name));
    return map;
  }, [games]);

  const pickByApp = useMemo(() => new Map((picks ?? []).map((p) => [p.appid, p])), [picks]);

  // Estadísticas editoriales de toda la biblioteca en una sola pasada.
  const stats = useMemo(() => {
    let played = 0;
    let completed = 0;
    let playingCount = 0;
    let totalMinutes = 0;
    let family = 0;
    let banned = 0;
    let sidelined = 0;
    let unplayed = 0;
    let topPlayed: Game | undefined;

    for (const g of games) {
      const pick = pickByApp.get(g.appid);
      const isDone = isGameCompleted(g, pick, completedHours);
      const isSidelined = Boolean(pick?.sidelined);
      totalMinutes += g.playtime;
      if (g.playtime > 0 && (!topPlayed || g.playtime > topPlayed.playtime)) topPlayed = g;
      // Fuera de juego no cuenta como sin jugar, en curso ni completado (ni en los porcentajes).
      if (isSidelined) sidelined += 1;
      else if (g.playtime > 0) {
        played += 1;
        if (!isDone) playingCount += 1;
      } else unplayed += 1;
      if (isDone) completed += 1;
      if (!g.owned) family += 1;
      if (pick?.status === "banned") banned += 1;
    }

    const total = games.length;
    const counted = total - sidelined;
    const playedPct = counted ? Math.round((played / counted) * 100) : 0;
    const completedPct = counted ? Math.round((completed / counted) * 100) : 0;

    const counts: FilterCounts = {
      all: total,
      unplayed,
      playing: playingCount,
      completed,
      family,
      banned,
      sidelined,
    };

    return { total, counted, played, playedPct, completed, completedPct, totalMinutes, counts, topPlayed };
  }, [games, pickByApp, completedHours]);

  // Si un filtro opcional (p. ej. Vetados) queda vacío tras cambiar un pick, volvemos a "all".
  useEffect(() => {
    if ((filter === "banned" || filter === "family" || filter === "sidelined") && stats.counts[filter] === 0) {
      setFilter("all");
    }
  }, [filter, stats.counts]);

  // Atmósfera dinámica de fondo: juego inspeccionado -> juego en hover -> Principal -> Secundario -> más jugado.
  const defaultAmbientAppId = useMemo(() => {
    const main = picks?.find((p) => p.status === "main")?.appid;
    if (main && games.some((g) => g.appid === main)) return main;
    const secondary = picks?.find((p) => p.status === "secondary")?.appid;
    if (secondary && games.some((g) => g.appid === secondary)) return secondary;
    return stats.topPlayed?.appid ?? games[0]?.appid ?? null;
  }, [games, picks, stats.topPlayed]);

  defaultAmbientAppIdRef.current = defaultAmbientAppId;

  const emitAmbient = useCallback(() => {
    if (!activeRef.current) return;
    onAmbientAppChangeRef.current?.(
      inspectedAppIdRef.current ?? hoveredAppIdRef.current ?? defaultAmbientAppIdRef.current,
    );
  }, []);

  useEffect(() => {
    if (!active) {
      window.clearTimeout(hoverTimerRef.current);
      window.clearTimeout(blurTimerRef.current);
      hoveredAppIdRef.current = null;
      return;
    }
    emitAmbient();
  }, [active, inspectedAppId, defaultAmbientAppId, onAmbientAppChange, emitAmbient]);

  const handleAmbientFocus = useCallback(
    (appid: number) => {
      window.clearTimeout(blurTimerRef.current);
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = window.setTimeout(() => {
        if (hoveredAppIdRef.current === appid) return;
        hoveredAppIdRef.current = appid;
        emitAmbient();
      }, 220);
    },
    [emitAmbient],
  );

  const handleAmbientBlur = useCallback(
    (appid: number) => {
      window.clearTimeout(hoverTimerRef.current);
      window.clearTimeout(blurTimerRef.current);
      // Espera breve al cruzar el espacio entre tarjetas para no volver al fondo por defecto entre juego y juego.
      blurTimerRef.current = window.setTimeout(() => {
        if (hoveredAppIdRef.current !== appid) return;
        hoveredAppIdRef.current = null;
        emitAmbient();
      }, 360);
    },
    [emitAmbient],
  );

  const scrollToListTop = useCallback(() => {
    const listEl = listRef.current;
    const scrollEl = listEl?.closest<HTMLElement>("[data-scroll-container]");
    if (!listEl || !scrollEl) return;
    const listTop = listEl.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop;
    const targetTop = Math.max(0, listTop - 168);
    if (scrollEl.scrollTop > targetTop) {
      scrollEl.scrollTop = targetTop;
    }
  }, []);

  const handleQueryChange = useCallback(
    (next: string) => {
      setQuery(next);
      scrollToListTop();
    },
    [scrollToListTop],
  );

  const handleFilterChange = useCallback(
    (next: LibraryFilter) => {
      setFilter(next);
      scrollToListTop();
    },
    [scrollToListTop],
  );

  const handleSortChange = useCallback(
    (next: LibrarySort) => {
      setSort(next);
      localStorage.setItem("sort", next);
      scrollToListTop();
    },
    [scrollToListTop],
  );

  const handleViewModeChange = useCallback((next: LibraryViewMode) => {
    setViewMode(next);
    localStorage.setItem("libraryView", next);
  }, []);

  const handleDensityChange = useCallback((next: GridDensity) => {
    setDensity(next);
    localStorage.setItem("libraryDensity", next);
  }, []);

  const handleInspect = useCallback((game: Game, origin?: LaunchOrigin) => {
    setError(undefined);
    setLaunchOrigin(origin ?? null);
    setInspectedAppId(game.appid);
  }, []);
  useImperativeHandle(ref, () => ({ inspect: handleInspect }), [handleInspect]);

  const handleQuickLookOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        setError(undefined);
        setInspectedAppId(null);
        setLaunchOrigin(null);
        if (pendingAfterglowAppIdRef.current !== null) {
          const targetAppId = pendingAfterglowAppIdRef.current;
          pendingAfterglowAppIdRef.current = null;
          triggerShelfAfterglow(targetAppId);
        }
      }
    },
    [triggerShelfAfterglow],
  );

  const visibleGames = useMemo(() => {
    const q = fold(deferredQuery.trim());
    const filtered = games.filter((g) => {
      if (q && !(foldedNameByApp.get(g.appid) ?? "").includes(q)) return false;
      const pick = pickByApp.get(g.appid);
      switch (filter) {
        case "unplayed":
          return g.playtime === 0 && !pick?.sidelined;
        case "playing":
          return g.playtime > 0 && !pick?.sidelined && !isGameCompleted(g, pick, completedHours);
        case "completed":
          return isGameCompleted(g, pick, completedHours);
        case "family":
          return !g.owned;
        case "banned":
          return pick?.status === "banned";
        case "sidelined":
          return Boolean(pick?.sidelined);
        default:
          return true;
      }
    });
    return filtered.sort(LIBRARY_SORTS[sort][1]);
  }, [games, foldedNameByApp, deferredQuery, filter, sort, pickByApp, completedHours]);

  const virtualWindow = useVirtualWindow({
    listRef,
    itemCount: visibleGames.length,
    mode: viewMode,
    density,
    active,
  });

  const renderedGames = useMemo(
    () => visibleGames.slice(virtualWindow.startIndex, virtualWindow.endIndex),
    [visibleGames, virtualWindow.startIndex, virtualWindow.endIndex],
  );

  const inspectedGame = useMemo(
    () => (inspectedAppId !== null ? (games.find((g) => g.appid === inspectedAppId) ?? null) : null),
    [games, inspectedAppId],
  );

  const activeSlots = useMemo(
    () => ({
      main: resolveSlot(games, picks, "main"),
      secondary: resolveSlot(games, picks, "secondary"),
    }),
    [games, picks],
  );

  /** Guarda el juego en la ranura; con `goalHours`, empieza su vuelta. */
  const saveSlot = useCallback(
    async (g: Game, slot: Slot, goalHours?: number) => {
      setError(undefined);
      setBusy(true);
      try {
        updatePicks(await choosePick(g, slot, goalHours));
        track(`library_${slot}`, g.appid);
      } catch (e) {
        setError(String(e));
        // Los pasos de `slotFlow` cierran la ficha: fuera de Biblioteca se reabre, que es donde se ve el error.
        if (!activeRef.current) setInspectedAppId(g.appid);
      } finally {
        setBusy(false);
      }
    },
    [updatePicks],
  );

  // Lo que falta antes de dejar `game` en `slot`: cerrar la vuelta de `closing`, el que ocupa el lugar, y luego ponerle
  // meta a la vuelta de `game`, si la necesita.
  const [slotFlow, setSlotFlow] = useState<{ game: Game; slot: Slot; closing?: Game } | null>(null);

  /** Deja el juego en la ranura (tras el Duelo de Relevo in-glass o con ranura libre), con los pasos de `slotFlow` si hacen falta. */
  const commitSlot = useCallback(
    async (g: Game, slot: Slot) => {
      const incumbent = picksRef.current?.find((p) => p.status === slot && p.appid !== g.appid);
      const closing = hasRun(incumbent)
        ? (gamesRef.current.find((x) => x.appid === incumbent!.appid) ?? {
            appid: incumbent!.appid,
            name: `App ${incumbent!.appid}`,
            owned: false,
            playtime: incumbent!.start_playtime ?? 0,
          })
        : undefined;
      const pick = picksRef.current?.find((p) => p.appid === g.appid);
      if (!closing && !needsRun(g, pick, completedHours)) return saveSlot(g, slot);
      // Los pasos son diálogos aparte: la ficha se cierra para no apilarlos.
      setInspectedAppId(null);
      setSlotFlow({ game: g, slot, closing });
    },
    [completedHours, saveSlot],
  );

  const choose = useCallback(
    async (g: Game, slot: Slot) => {
      setError(undefined);
      const current = picksRef.current?.find((p) => p.status === slot);
      const name = current && (gamesRef.current.find((x) => x.appid === current.appid)?.name ?? `App ${current.appid}`);
      if (name) {
        const replace = `Tu juego ${SLOT_LABELS[slot]} es ${name}. ¿Lo cambias por ${g.name}?`;
        if (!(await confirm(replace, { title: "SL2.0", kind: "warning", okLabel: "Cambiar", cancelLabel: "Cancelar" }))) {
          return;
        }
      }
      await commitSlot(g, slot);
    },
    [commitSlot],
  );

  const updateStatus = useCallback(
    async (g: Game, nextStatus: Pick["status"] | null, action?: "ban" | "drop") => {
      setError(undefined);
      setBusy(true);
      const pick = picksRef.current?.find((p) => p.appid === g.appid);
      try {
        // Al desmarcar un terminado que pasó la meta: sin esto seguiría contando por sus horas.
        if (nextStatus === null && pick?.status === "completed" && !pick.unfinished && g.playtime >= completedHours * 60) {
          await invoke("set_unfinished", { appid: g.appid, unfinished: true });
        }
        updatePicks(await invoke<Pick[] | null>("set_pick", { appid: g.appid, status: nextStatus }));
        if (action) track(action, g.appid);
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [completedHours, updatePicks],
  );

  const handleDrop = useCallback((g: Game) => updateStatus(g, null, "drop"), [updateStatus]);
  const handleBan = useCallback((g: Game) => updateStatus(g, "banned", "ban"), [updateStatus]);
  const handleClear = useCallback((g: Game) => updateStatus(g, null), [updateStatus]);

  const setMark = useCallback(
    async (g: Game, mark: "unfinished" | "sidelined" | "replayable", on: boolean) => {
      setError(undefined);
      setBusy(true);
      try {
        updatePicks(await invoke<Pick[] | null>(`set_${mark}`, { appid: g.appid, [mark]: on }));
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
    },
    [updatePicks],
  );
  const handleUnfinished = useCallback((g: Game, on: boolean) => setMark(g, "unfinished", on), [setMark]);
  const handleSidelined = useCallback((g: Game, on: boolean) => setMark(g, "sidelined", on), [setMark]);
  const handleReplayable = useCallback((g: Game, on: boolean) => setMark(g, "replayable", on), [setMark]);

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
                {num(stats.played)}/{num(stats.counted)}
              </span>
              <span className="type-caption text-muted-foreground">jugados ({stats.playedPct} %)</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span
                key={afterglow ? `trophy-count-${afterglow.key}` : "trophy-count"}
                className={cn(
                  "inline-flex items-center gap-1.5 type-title text-foreground",
                  afterglow && "star-node-pop",
                )}
              >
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

      {error && !inspectedGame && (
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
        onQueryChange={handleQueryChange}
        filter={filter}
        onFilterChange={handleFilterChange}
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

      {/* Estantería virtualizada de portadas 2:3 o Lista editorial */}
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
          ref={listRef}
          aria-label="Juegos de la biblioteca"
          className={cn("relative z-[1] grid", GRID_DENSITY_CLASSES[density])}
          style={{
            paddingTop: virtualWindow.paddingTop,
            paddingBottom: virtualWindow.paddingBottom,
          }}
        >
          {renderedGames.map((g) => (
            <GamePosterCard
              key={g.appid}
              game={g}
              pick={pickByApp.get(g.appid)}
              completedHours={completedHours}
              canPick={canPick}
              compact={density === "compact"}
              afterglowKey={afterglow?.appid === g.appid ? afterglow.key : 0}
              onInspect={handleInspect}
              onChoose={choose}
              onAmbientFocus={handleAmbientFocus}
              onAmbientBlur={handleAmbientBlur}
            />
          ))}
        </ul>
      ) : (
        <ul
          ref={listRef}
          aria-label="Juegos de la biblioteca"
          className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card/85 [box-shadow:inset_0_1px_0_var(--specular),var(--elevation-sm)]"
          style={{
            paddingTop: virtualWindow.paddingTop,
            paddingBottom: virtualWindow.paddingBottom,
          }}
        >
          {renderedGames.map((g) => (
            <GameRow
              key={g.appid}
              game={g}
              pick={pickByApp.get(g.appid)}
              completedHours={completedHours}
              canPick={canPick}
              afterglowKey={afterglow?.appid === g.appid ? afterglow.key : 0}
              onInspect={handleInspect}
              onChoose={choose}
              onAmbientFocus={handleAmbientFocus}
              onAmbientBlur={handleAmbientBlur}
            />
          ))}
        </ul>
      )}

      {/* El Relicario Espacial en Liquid Glass */}
      <GameQuickLookDialog
        game={inspectedGame}
        pick={inspectedGame ? pickByApp.get(inspectedGame.appid) : undefined}
        activeSlots={activeSlots}
        launchOrigin={launchOrigin}
        completedHours={completedHours}
        picksLoaded={picks !== undefined}
        joinedServer={picks !== null}
        busy={busy}
        error={error}
        onOpenChange={handleQuickLookOpenChange}
        onChoose={commitSlot}
        onDrop={handleDrop}
        onRated={updatePicks}
        onConsecrated={(snapshot) => {
          pendingAfterglowAppIdRef.current = snapshot.game.appid;
        }}
        onBan={handleBan}
        onClear={handleClear}
        onUnfinished={handleUnfinished}
        onSidelined={handleSidelined}
        onReplayable={handleReplayable}
      />

      <RateGameDialog
        game={slotFlow?.closing ?? null}
        pick={slotFlow?.closing && pickByApp.get(slotFlow.closing.appid)}
        completedHours={completedHours}
        // Al guardar ya se avanzó al siguiente paso (sin `closing`): sólo cancelar deja todo como estaba.
        onOpenChange={(open) => !open && setSlotFlow((f) => (f?.closing ? null : f))}
        onConsecrated={(snapshot) => triggerShelfAfterglow(snapshot.game.appid)}
        onRated={(next) => {
          updatePicks(next);
          if (!slotFlow) return;
          const { game, slot } = slotFlow;
          if (needsRun(game, next?.find((p) => p.appid === game.appid), completedHours)) {
            setSlotFlow({ game, slot });
          } else {
            setSlotFlow(null);
            void saveSlot(game, slot);
          }
        }}
      />
      <RunGoalDialog
        game={slotFlow && !slotFlow.closing ? slotFlow.game : null}
        defaultHours={completedHours}
        onOpenChange={(open) => !open && setSlotFlow(null)}
        onConfirm={(goalHours) => {
          if (slotFlow) void saveSlot(slotFlow.game, slotFlow.slot, goalHours);
          setSlotFlow(null);
        }}
      />
    </div>
  );
});

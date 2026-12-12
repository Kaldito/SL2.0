import { memo, type RefObject } from "react";
import { ArrowUpDown, LayoutGrid, List, Search, Trophy, X, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "cn";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { num } from "@/lib/games";
import {
  GRID_DENSITY_ORDER,
  LIBRARY_SORTS,
  type GridDensity,
  type LibraryFilter,
  type LibrarySort,
  type LibraryViewMode,
} from "./library-types";

export type FilterCounts = Record<LibraryFilter, number>;

type LibraryToolbarProps = {
  searchRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  filter: LibraryFilter;
  onFilterChange: (filter: LibraryFilter) => void;
  counts: FilterCounts;
  visibleCount: number;
  totalCount: number;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  viewMode: LibraryViewMode;
  onViewModeChange: (mode: LibraryViewMode) => void;
  density: GridDensity;
  onDensityChange: (density: GridDensity) => void;
};

type FilterChipDef = {
  id: LibraryFilter;
  label: string;
  trophy?: boolean;
  hideWhenEmpty?: boolean;
};

const FILTER_CHIPS: FilterChipDef[] = [
  { id: "all", label: "Todos" },
  { id: "unplayed", label: "Sin jugar" },
  { id: "playing", label: "En curso" },
  { id: "completed", label: "Completados", trophy: true },
  { id: "family", label: "Familia", hideWhenEmpty: true },
  { id: "banned", label: "Vetados", hideWhenEmpty: true },
  { id: "sidelined", label: "Fuera de juego", hideWhenEmpty: true },
];

/**
 * Dock flotante de control en Liquid Glass para Biblioteca:
 * búsqueda con atajo `/`, filtros rápidos, ordenación y zoom/modo de vista.
 */
export const LibraryToolbar = memo(function LibraryToolbar({
  searchRef,
  query,
  onQueryChange,
  filter,
  onFilterChange,
  counts,
  visibleCount,
  totalCount,
  sort,
  onSortChange,
  viewMode,
  onViewModeChange,
  density,
  onDensityChange,
}: LibraryToolbarProps) {
  const densityIdx = GRID_DENSITY_ORDER.indexOf(density);
  const canZoomIn = densityIdx > 0;
  const canZoomOut = densityIdx < GRID_DENSITY_ORDER.length - 1;
  const hasActiveFilter = query.trim().length > 0 || filter !== "all";

  return (
    <div className="sticky top-[74px] z-[5] flex flex-col gap-2.5 rounded-2xl liquid-glass p-2.5">
      {/* Fila superior: búsqueda + orden + controles de vista */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex min-w-48 flex-1 items-center">
          <Search
            className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            type="search"
            aria-label="Buscar"
            placeholder="Buscar en tu biblioteca…"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            className="h-9 w-full rounded-4xl border border-border bg-background/55 pr-9 pl-9 text-sm text-foreground placeholder:text-subtle-foreground outline-none transition-colors duration-120 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => {
                onQueryChange("");
                searchRef.current?.focus();
              }}
              className="absolute right-2 inline-flex size-6 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 hidden rounded-sm border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] leading-none text-subtle-foreground sm:inline"
            >
              /
            </kbd>
          )}
        </div>

        {/* Selector de orden */}
        <div className="relative flex items-center">
          <ArrowUpDown
            className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <select
            aria-label="Ordenar"
            value={sort}
            onChange={(e) => onSortChange(e.target.value as LibrarySort)}
            className="h-9 rounded-4xl border border-border bg-secondary/65 pr-3.5 pl-8 type-label text-foreground outline-none transition-colors duration-120 hover:bg-accent/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
          >
            {Object.entries(LIBRARY_SORTS).map(([value, [label]]) => (
              <option key={value} value={value} className="bg-popover text-popover-foreground">
                {label}
              </option>
            ))}
          </select>
        </div>

        {/* Zoom de estantería (sólo en modo cuadrícula) */}
        {viewMode === "grid" && (
          <div
            role="group"
            aria-label="Tamaño de portadas"
            className="hidden items-center gap-0.5 rounded-4xl border border-border bg-muted/70 p-0.5 sm:flex"
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Portadas más compactas"
                    disabled={!canZoomOut}
                    onClick={() => canZoomOut && onDensityChange(GRID_DENSITY_ORDER[densityIdx + 1])}
                    className="inline-flex size-7 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                  />
                }
              >
                <ZoomOut className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="bottom">Más portadas por fila</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Portadas más grandes"
                    disabled={!canZoomIn}
                    onClick={() => canZoomIn && onDensityChange(GRID_DENSITY_ORDER[densityIdx - 1])}
                    className="inline-flex size-7 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                  />
                }
              >
                <ZoomIn className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="bottom">Portadas más grandes</TooltipContent>
            </Tooltip>
          </div>
        )}

        {/* Toggle Cuadrícula / Lista */}
        <div
          role="group"
          aria-label="Modo de vista"
          className="flex items-center gap-0.5 rounded-4xl border border-border bg-muted/70 p-0.5"
        >
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Vista en cuadrícula"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => onViewModeChange("grid")}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-4xl px-2.5 type-caption font-medium transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                    viewMode === "grid"
                      ? "bg-glass-lens text-foreground [box-shadow:var(--elevation-lens)]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                />
              }
            >
              <LayoutGrid className="size-3.5" />
              <span className="hidden md:inline">Portadas</span>
            </TooltipTrigger>
            <TooltipContent side="bottom">Vista de portadas</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Vista en lista"
                  aria-pressed={viewMode === "list"}
                  onClick={() => onViewModeChange("list")}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-4xl px-2.5 type-caption font-medium transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                    viewMode === "list"
                      ? "bg-glass-lens text-foreground [box-shadow:var(--elevation-lens)]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                />
              }
            >
              <List className="size-3.5" />
              <span className="hidden md:inline">Lista</span>
            </TooltipTrigger>
            <TooltipContent side="bottom">Vista en lista</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Fila inferior: chips de estantería + contador activo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Filtrar biblioteca" className="flex flex-wrap items-center gap-1">
          {FILTER_CHIPS.filter((chip) => !chip.hideWhenEmpty || counts[chip.id] > 0).map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(chip.id)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-4xl px-2.5 type-caption font-medium transition-colors duration-120 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/65",
                  active
                    ? "bg-glass-lens text-foreground [box-shadow:var(--elevation-lens)]"
                    : "text-muted-foreground hover:bg-accent/55 hover:text-foreground",
                )}
              >
                {chip.trophy && <Trophy className="size-3 text-ember-text" aria-hidden="true" />}
                <span>{chip.label}</span>
                <span
                  className={cn(
                    "tabular-nums",
                    active ? "text-muted-foreground" : "text-subtle-foreground",
                  )}
                >
                  {num(counts[chip.id])}
                </span>
              </button>
            );
          })}
        </div>

        {hasActiveFilter && (
          <div className="flex items-center gap-2 pr-1">
            <span className="type-caption text-muted-foreground tabular-nums">
              {num(visibleCount)} de {num(totalCount)}
            </span>
            <button
              type="button"
              onClick={() => {
                onQueryChange("");
                onFilterChange("all");
              }}
              className="type-caption font-medium text-primary-text transition-colors duration-120 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
            >
              Limpiar
            </button>
          </div>
        )}
      </div>
    </div>
  );
});

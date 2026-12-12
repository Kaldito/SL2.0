import type { Game } from "@/lib/games";
import { isFinished, type Pick, type Slot } from "@/lib/picks";

export type LibraryFilter = "all" | "unplayed" | "playing" | "completed" | "family" | "banned" | "sidelined";
export type LibraryViewMode = "grid" | "list";
export type GridDensity = "cozy" | "standard" | "compact";

export const SLOT_LABELS = {
  main: "principal",
  secondary: "secundario",
} satisfies Record<Slot, string>;

const esCollator = new Intl.Collator("es");

// Con horas empatadas, `sort` es estable y deja el orden alfabético que manda el backend.
export const LIBRARY_SORTS = {
  "name-asc": ["Nombre (A-Z)", (a, b) => esCollator.compare(a.name, b.name)],
  "name-desc": ["Nombre (Z-A)", (a, b) => esCollator.compare(b.name, a.name)],
  "playtime-desc": ["Más horas jugadas", (a, b) => b.playtime - a.playtime],
  "playtime-asc": ["Menos horas jugadas", (a, b) => a.playtime - b.playtime],
} satisfies Record<string, [string, (a: Game, b: Game) => number]>;

export type LibrarySort = keyof typeof LIBRARY_SORTS;

export function savedLibrarySort(): LibrarySort {
  const saved = localStorage.getItem("sort");
  return saved && Object.hasOwn(LIBRARY_SORTS, saved) ? (saved as LibrarySort) : "name-asc";
}

export function savedViewMode(): LibraryViewMode {
  return localStorage.getItem("libraryView") === "list" ? "list" : "grid";
}

export function savedGridDensity(): GridDensity {
  const saved = localStorage.getItem("libraryDensity");
  return saved === "cozy" || saved === "compact" ? saved : "standard";
}

export function isGameCompleted(game: Game, completedHours: number, pick?: Pick): boolean {
  return !pick?.sidelined && (isFinished(pick) || (game.playtime >= completedHours * 60 && !pick?.unfinished));
}

export function progressPercent(playtimeMinutes: number, completedHours: number): number {
  const target = completedHours * 60;
  if (target <= 0) return 100;
  return Math.min(100, Math.round((playtimeMinutes / target) * 100));
}

export const GRID_DENSITY_CLASSES: Record<GridDensity, string> = {
  cozy: "grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4",
  standard: "grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5",
  compact: "grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7",
};

export const GRID_DENSITY_ORDER: GridDensity[] = ["cozy", "standard", "compact"];

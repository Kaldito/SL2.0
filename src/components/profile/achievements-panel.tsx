import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal, flushSync } from "react-dom";
import { ArrowLeft, ArrowUpRight, Lock, Maximize2, Minimize2, Search, Sparkles, Target, Trophy, X } from "lucide-react";
import { cn } from "cn";
import { HeroBannerArtwork, PosterArtwork } from "@/components/library/game-artwork";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { type Game, num } from "@/lib/games";
import { shortDay } from "@/lib/picks";

/** Como los manda `get_achievements`: los conseguidos del más reciente al más viejo y luego los pendientes. */
export type Achievement = {
  id: string;
  name: string;
  /** Vacía si es un logro oculto sin conseguir. */
  description: string;
  icon: string;
  percent: number;
  unlocked: boolean;
  unlocked_at: number | null;
  /** 0 es el juego base; los demás son DLC o actualizaciones, en el orden de Steam. */
  group: number;
  /** Vacío en el juego base. */
  group_name: string;
};

/** Por appid; `null` si no se pudieron cargar. */
export type AchievementsByGame = Record<number, Achievement[] | null>;

export type AchievementTone = "ember" | "teal";

const RARE_THRESHOLD = 10;
const MYTHIC_THRESHOLD = 5;

export const isRareAchievement = (a: Achievement) => a.unlocked && a.percent > 0 && a.percent < RARE_THRESHOLD;
export const isMythicAchievement = (a: Achievement) => a.unlocked && a.percent > 0 && a.percent < MYTHIC_THRESHOLD;

const describe = (a: Achievement) => a.description || (a.unlocked ? "" : "Logro oculto");

function rarityLabel(a: Achievement): string {
  if (a.percent > 0 && a.percent < MYTHIC_THRESHOLD) return `Mítico · ${num(a.percent)} %`;
  if (a.percent > 0 && a.percent < RARE_THRESHOLD) return `Raro · ${num(a.percent)} %`;
  return `${num(a.percent)} % de jugadores`;
}

/** Calcula el porcentaje de logros conseguidos (0–100) o `null` si el juego no tiene logros cargados. */
export function achievementRatio(achievements?: Achievement[] | null): number | null {
  if (!achievements?.length) return null;
  const unlocked = achievements.filter((a) => a.unlocked).length;
  return (unlocked / achievements.length) * 100;
}

/**
 * Cinta Magnética de Reliquias incrustada en la base de cada tarjeta de campaña:
 * - Efecto lupa tipo Dock al deslizar el cursor sobre los iconos reales.
 * - Visor editorial en vivo integrado encima de la cinta (cero tooltips que tapen la tarjeta).
 * - Para juegos con 0 logros conseguidos, muestra los «Próximos objetivos» más alcanzables (mayor % global).
 */
export function RelicRibbon({
  game,
  achievements,
  tone,
  variant,
  onOpenVault,
}: {
  game: Game;
  achievements?: Achievement[] | null;
  tone: AchievementTone;
  variant: "main" | "secondary";
  onOpenVault: (initialId?: string) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const { unlocked, recentShown, nextShown, showcase, isOnlyNext, hiddenCount } = useMemo(() => {
    if (!achievements?.length) {
      return {
        unlocked: [] as Achievement[],
        recentShown: [] as Achievement[],
        nextShown: [] as Achievement[],
        showcase: [] as Achievement[],
        isOnlyNext: false,
        hiddenCount: 0,
      };
    }
    const done = achievements.filter((a) => a.unlocked);
    const pendingByLikelihood = achievements
      .filter((a) => !a.unlocked)
      .sort((a, b) => b.percent - a.percent);

    if (done.length === 0) {
      const next = pendingByLikelihood.slice(0, variant === "main" ? 6 : 3);
      return {
        unlocked: done,
        recentShown: [] as Achievement[],
        nextShown: next,
        showcase: next,
        isOnlyNext: true,
        hiddenCount: Math.max(0, achievements.length - next.length),
      };
    }

    if (pendingByLikelihood.length === 0) {
      const recent = done.slice(0, variant === "main" ? 9 : 4);
      return {
        unlocked: done,
        recentShown: recent,
        nextShown: [] as Achievement[],
        showcase: recent,
        isOnlyNext: false,
        hiddenCount: Math.max(0, achievements.length - recent.length),
      };
    }

    // «La Frontera»: últimos conseguidos a color │ próximos más probables (mayor % global) en gris.
    const recent = done.slice(0, variant === "main" ? 6 : 2);
    const next = pendingByLikelihood.slice(0, variant === "main" ? 3 : 2);
    const combined = [...recent, ...next];
    return {
      unlocked: done,
      recentShown: recent,
      nextShown: next,
      showcase: combined,
      isOnlyNext: false,
      hiddenCount: Math.max(0, achievements.length - combined.length),
    };
  }, [achievements, variant]);

  if (achievements === undefined) return null;

  if (achievements === null) {
    return (
      <div className="relative border-t border-glass-rim/70 bg-background/15 px-5 py-2.5 sm:px-6">
        <p role="alert" className="type-caption text-destructive-text">
          No se pudieron cargar los logros de {game.name}.
        </p>
      </div>
    );
  }

  if (!achievements.length) return null;

  const pct = Math.round((unlocked.length / achievements.length) * 100);
  const hoveredIndex = hoveredId ? showcase.findIndex((a) => a.id === hoveredId) : -1;
  const active = hoveredIndex >= 0 ? showcase[hoveredIndex] : showcase[0];
  const isHovering = hoveredIndex >= 0;
  const accentText = tone === "ember" ? "text-ember-text" : "text-teal-text";
  const accentBorder = tone === "ember" ? "border-ember/50" : "border-teal/50";

  return (
    <div
      aria-label={`Logros de ${game.name}`}
      className={cn(
        "relative flex flex-col gap-2.5 border-t border-glass-rim/70 bg-background/18",
        variant === "main" ? "px-5 py-3.5 sm:px-6" : "px-5 py-3.5",
      )}
    >
      {/* Franja editorial viva: cambia instantáneamente al recorrer la cinta */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          {isHovering && active && !active.unlocked ? (
            <Target className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : active && isRareAchievement(active) ? (
            <Sparkles className={cn("size-3 shrink-0", accentText)} aria-hidden="true" />
          ) : (
            <Trophy className={cn("size-3 shrink-0", accentText)} aria-hidden="true" />
          )}

          {isHovering && active ? (
            <p className="truncate type-caption text-foreground">
              {!active.unlocked && <span className="text-subtle-foreground">Próximo · </span>}
              <span className="font-medium">{active.name}</span>
              {describe(active) && <span className="text-muted-foreground"> · {describe(active)}</span>}
            </p>
          ) : isOnlyNext ? (
            <p className="truncate type-caption text-muted-foreground">
              <span className="font-medium text-foreground">Próximos objetivos</span>
              {variant === "main" && active && <span> · {active.name}</span>}
            </p>
          ) : (
            <p className="truncate type-caption text-muted-foreground">
              <span className="text-subtle-foreground">Último · </span>
              <span className="font-medium text-foreground">{active?.name}</span>
              {variant === "main" && active?.unlocked_at && (
                <span className="text-subtle-foreground"> · {shortDay(active.unlocked_at)}</span>
              )}
            </p>
          )}
        </div>

        {/* Métrica compacta o rareza en vivo al hacer hover */}
        <span className={cn("shrink-0 font-mono text-[11px] font-medium tabular-nums", accentText)}>
          {isHovering && active
            ? `${num(active.percent)} %`
            : `${unlocked.length}/${achievements.length} · ${pct} %`}
        </span>
      </div>

      {/* Cinta Magnética tipo Dock con «La Frontera» (recientes │ próximos) + apertura de la Bóveda */}
      <div className="flex items-center justify-between gap-2">
        <ul
          aria-label={isOnlyNext ? `Próximos logros de ${game.name}` : `Últimos y próximos logros de ${game.name}`}
          onPointerLeave={() => setHoveredId(null)}
          className="flex min-w-0 items-center gap-2 py-1"
        >
          {showcase.map((a, idx) => {
            const dist = hoveredIndex >= 0 ? Math.abs(hoveredIndex - idx) : -1;
            const dockDist = dist === 0 ? "0" : dist === 1 ? "1" : undefined;
            const rare = isRareAchievement(a);
            const isHeroRelic = variant === "main" && idx === 0 && a.unlocked;
            const showFrontier = recentShown.length > 0 && nextShown.length > 0 && idx === recentShown.length;

            return (
              <li key={a.id} className="flex shrink-0 items-center gap-2">
                {showFrontier && (
                  <span
                    aria-hidden="true"
                    className="mx-0.5 h-6 w-px shrink-0 bg-border-strong/80"
                  />
                )}
                <button
                  type="button"
                  data-dock-dist={dockDist}
                  aria-label={`${!a.unlocked ? "Próximo objetivo: " : ""}${a.name}${describe(a) ? `. ${describe(a)}` : ""}. ${rarityLabel(a)}`}
                  onPointerEnter={() => setHoveredId(a.id)}
                  onFocus={() => setHoveredId(a.id)}
                  onBlur={() => setHoveredId((prev) => (prev === a.id ? null : prev))}
                  onClick={() => onOpenVault(a.id)}
                  className={cn(
                    "relic-dock-item isolate relative block cursor-pointer rounded-none border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                    isHeroRelic ? "size-10" : variant === "main" ? "size-9" : "size-8",
                    rare
                      ? "relic-rare"
                      : isHeroRelic
                        ? accentBorder
                        : "border-glass-rim hover:border-border-strong",
                  )}
                >
                  <span className="relative block size-full overflow-hidden">
                    <img
                      src={a.icon}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className={cn(
                        "size-full object-cover transition-opacity duration-160",
                        !a.unlocked && "opacity-75 grayscale hover:opacity-100",
                      )}
                    />
                    {rare && <span aria-hidden="true" className="relic-rare-sheen" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          aria-label={`Abrir bóveda de logros de ${game.name} (${unlocked.length} de ${achievements.length})`}
          onClick={() => onOpenVault()}
          className={cn(
            "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-4xl border border-glass-rim bg-glass-surface px-2.5 py-1.5 font-mono text-[11px] font-medium text-foreground tabular-nums transition-[background-color,border-color,transform] duration-140 hover:border-border-strong hover:bg-accent active:translate-y-px focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none",
          )}
        >
          <span>{hiddenCount > 0 ? `+${hiddenCount}` : `${achievements.length}`}</span>
          <ArrowUpRight className={cn("size-3", accentText)} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

type VaultFilter = "all" | "unlocked" | "rare" | "pending";
type VaultMode = "gallery" | "spectrum" | "dlc";

const TIERS = [
  { id: "mythic", title: "Míticos · < 5 %" },
  { id: "rare", title: "Raros · 5 – 10 %" },
  { id: "common", title: "Comunes · > 10 %" },
] as const;

function tierOf(a: Achievement): (typeof TIERS)[number]["id"] {
  if (a.percent > 0 && a.percent < MYTHIC_THRESHOLD) return "mythic";
  if (a.percent > 0 && a.percent < RARE_THRESHOLD) return "rare";
  return "common";
}

/** El juego base y cada DLC con logros, en el orden de Steam. */
function dlcGroups(achievements: Achievement[]) {
  const names = new Map(achievements.map((a) => [a.group, a.group_name]));
  return [...names]
    .sort(([a], [b]) => a - b)
    .map(([id, name]) => ({ id, title: id === 0 ? "Juego base" : name || "Contenido adicional" }));
}

/** Con `memo`, mover la selección sólo re-renderiza dos iconos y no los cientos de la galería. */
const VaultIcon = memo(function VaultIcon({
  achievement: a,
  active,
  tone,
  onSelect,
}: {
  achievement: Achievement;
  active: boolean;
  tone: AchievementTone;
  onSelect: (id: string) => void;
}) {
  const rare = isRareAchievement(a);
  return (
    <li>
      <button
        type="button"
        aria-label={[a.name, describe(a), a.unlocked_at ? shortDay(a.unlocked_at) : undefined, rarityLabel(a)]
          .filter(Boolean)
          .join(". ")}
        aria-pressed={active}
        onPointerEnter={() => onSelect(a.id)}
        onFocus={() => onSelect(a.id)}
        onClick={() => onSelect(a.id)}
        className={cn(
          "isolate relative block size-11 cursor-pointer group-data-expanded/vault:size-14 rounded-none border bg-muted transition-[transform,border-color,box-shadow] duration-140 ease-[var(--ease-out-expo)] hover:scale-108 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none",
          rare
            ? cn(
                "relic-rare",
                active &&
                  (tone === "ember"
                    ? "[box-shadow:0_0_0_1px_var(--ember),0_0_16px_oklch(0.785_0.162_72/58%)]"
                    : "[box-shadow:0_0_0_1px_var(--teal),0_0_16px_oklch(0.755_0.125_178/45%)]"),
              )
            : active
              ? tone === "ember"
                ? "border-ember [box-shadow:0_0_0_1px_var(--ember)]"
                : "border-teal [box-shadow:0_0_0_1px_var(--teal)]"
              : "border-glass-rim hover:border-border-strong",
        )}
      >
        <span className="relative block size-full overflow-hidden">
          <img
            src={a.icon}
            alt=""
            loading="lazy"
            decoding="async"
            className={cn("size-full object-cover", !a.unlocked && "opacity-70 grayscale")}
          />
          {rare && <span aria-hidden="true" className="relic-rare-sheen" />}
          {!a.unlocked && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0.5 bottom-0.5 inline-flex size-3.5 items-center justify-center rounded-sm bg-background/80 text-muted-foreground"
            >
              <Lock className="size-2.5" />
            </span>
          )}
        </span>
      </button>
    </li>
  );
});

/**
 * Bóveda In-Situ de Logros:
 * expande la tarjeta del juego a ancho completo dentro de `CampaignStage` con scroll interno contenido,
 * filtros instantáneos, modo «Espectro de Rareza» y un Inspector de Reliquia lateral fijo.
 * «Expandir» la convierte en un modal con el mismo contenido y estado.
 */
export function AchievementVault({
  game,
  achievements,
  tone,
  slotLabel,
  initialId,
  onClose,
}: {
  game: Game;
  achievements: Achievement[];
  tone: AchievementTone;
  slotLabel: "Principal" | "Secundario";
  initialId?: string | null;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<VaultFilter>("all");
  const dlcs = useMemo(() => dlcGroups(achievements), [achievements]);
  const [mode, setMode] = useState<VaultMode>(dlcs.length > 1 ? "dlc" : "gallery");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? achievements[0]?.id ?? null);
  const [expanded, setExpanded] = useState(false);
  /** Alto de la tarjeta al expandirla: reserva su hueco para que la página no salte detrás del modal. */
  const [cardHeight, setCardHeight] = useState<number>();
  /** Nodo con el contenido, que se mueve entre tarjeta y modal: volver a montar los iconos retrasaba la animación. */
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.className = "contents";
    return el;
  });
  const placeHost = useCallback((slot: HTMLDivElement | null) => void slot?.appendChild(host), [host]);
  const cardRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const toggleExpanded = (next: boolean) => {
    const apply = () => {
      flushSync(() => {
        if (next) setCardHeight(cardRef.current?.offsetHeight);
        setExpanded(next);
      });
      toggleRef.current?.focus({ preventScroll: true });
      // Al mover el nodo la lista pierde su scroll: deja a la vista el logro que se estaba mirando.
      const list = scrollRef.current;
      const selected = list?.querySelector('[aria-pressed="true"]');
      if (list && selected) {
        list.scrollTop +=
          selected.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
      }
    };
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) apply();
    else document.startViewTransition(apply);
  };

  useEffect(() => {
    if (expanded) return; // El modal atiende su propio Escape.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded, onClose]);

  const counts = useMemo(() => {
    let unlocked = 0;
    let rare = 0;
    let pending = 0;
    for (const a of achievements) {
      if (a.unlocked) {
        unlocked += 1;
        if (isRareAchievement(a)) rare += 1;
      } else {
        pending += 1;
      }
    }
    return { all: achievements.length, unlocked, rare, pending };
  }, [achievements]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = achievements.filter((a) => {
      if (filter === "unlocked" && !a.unlocked) return false;
      if (filter === "rare" && !isRareAchievement(a)) return false;
      if (filter === "pending" && a.unlocked) return false;
      if (q && !a.name.toLowerCase().includes(q) && !a.description.toLowerCase().includes(q)) return false;
      return true;
    });
    // Al filtrar por «Por conseguir», mostrar primero los más probables (mayor % global).
    return filter === "pending" ? [...list].sort((a, b) => b.percent - a.percent) : list;
  }, [achievements, filter, query]);

  // El conteo es sobre todo el juego: con el filtro «Conseguidos» siempre daría 100 %.
  const sections = useMemo(() => {
    const groups: readonly { id: string | number; title: string }[] = mode === "dlc" ? dlcs : TIERS;
    const groupOf = mode === "dlc" ? (a: Achievement) => a.group : tierOf;
    return groups
      .map((group) => {
        const all = achievements.filter((a) => groupOf(a) === group.id);
        return {
          ...group,
          items: filtered.filter((a) => groupOf(a) === group.id),
          total: all.length,
          unlocked: all.filter((a) => a.unlocked).length,
        };
      })
      .filter((g) => g.items.length > 0);
  }, [achievements, dlcs, filtered, mode]);

  const inspected = useMemo(
    () => filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? achievements[0],
    [achievements, filtered, selectedId],
  );

  const ratio = achievements.length > 0 ? (counts.unlocked / achievements.length) * 100 : 0;
  const accentText = tone === "ember" ? "text-ember-text" : "text-teal-text";
  const accentBar = tone === "ember" ? "bg-ember" : "bg-teal";

  const renderIcon = (a: Achievement) => (
    <VaultIcon key={a.id} achievement={a} active={inspected?.id === a.id} tone={tone} onSelect={setSelectedId} />
  );

  const filterPills: { id: VaultFilter; label: string; count: number }[] = [
    { id: "all", label: "Todos", count: counts.all },
    { id: "unlocked", label: "Conseguidos", count: counts.unlocked },
    { id: "rare", label: "Raros", count: counts.rare },
    { id: "pending", label: "Por conseguir", count: counts.pending },
  ];

  const label = `Bóveda de logros de ${game.name}`;
  const content = (
    <>
      {/* Fondo atmosférico difuminado del juego */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden opacity-24"
        style={{
          maskImage: "linear-gradient(120deg, black 0%, rgb(0 0 0 / 0.45) 55%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(120deg, black 0%, rgb(0 0 0 / 0.45) 55%, transparent 100%)",
        }}
      >
        <HeroBannerArtwork appid={game.appid} className="blur-[3px] saturate-130" />
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col gap-3.5 p-5">
        {/* Cabecera de la Bóveda */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {!expanded && (
              <Button variant="outline" size="sm" onClick={onClose} aria-label="Volver al escenario">
                <ArrowLeft data-icon="inline-start" />
                Volver
              </Button>
            )}

            <div className="relative aspect-[2/3] w-7 shrink-0 overflow-hidden rounded-md border border-glass-rim">
              <PosterArtwork appid={game.appid} name={game.name} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate type-heading text-foreground">{game.name}</h2>
                <Badge variant={tone === "ember" ? "ember" : "teal"} className="hidden sm:inline-flex">
                  {slotLabel}
                </Badge>
              </div>
              <p className="type-caption text-muted-foreground tabular-nums">
                <span className="font-medium text-foreground">{counts.unlocked}</span> de {counts.all} logros
                <span className={cn("ml-1.5 font-medium", accentText)}>· {num(ratio)} %</span>
                {counts.rare > 0 && (
                  <span className="ml-1.5 text-subtle-foreground">· {counts.rare} raros</span>
                )}
              </p>
            </div>
          </div>

          {/* Barra de progreso compacta + Toggle Por DLC / Galería / Espectro */}
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center rounded-4xl border border-glass-rim bg-glass-surface p-0.5">
              {dlcs.length > 1 && (
                <button
                  type="button"
                  aria-pressed={mode === "dlc"}
                  onClick={() => setMode("dlc")}
                  className={cn(
                    "cursor-pointer rounded-4xl px-2.5 py-1 type-caption font-medium transition-colors duration-140",
                    mode === "dlc" ? "bg-glass-lens text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Por DLC
                </button>
              )}
              <button
                type="button"
                aria-pressed={mode === "gallery"}
                onClick={() => setMode("gallery")}
                className={cn(
                  "cursor-pointer rounded-4xl px-2.5 py-1 type-caption font-medium transition-colors duration-140",
                  mode === "gallery" ? "bg-glass-lens text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Galería
              </button>
              <button
                type="button"
                aria-pressed={mode === "spectrum"}
                onClick={() => setMode("spectrum")}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-4xl px-2.5 py-1 type-caption font-medium transition-colors duration-140",
                  mode === "spectrum" ? "bg-glass-lens text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Sparkles className={cn("size-3", accentText)} aria-hidden="true" />
                Espectro
              </button>
            </div>
            <Button
              ref={toggleRef}
              variant="outline"
              size="icon-sm"
              aria-label={expanded ? "Contraer bóveda" : "Expandir bóveda"}
              title={expanded ? "Contraer (Esc)" : "Expandir"}
              onClick={() => toggleExpanded(!expanded)}
            >
              {expanded ? <Minimize2 /> : <Maximize2 />}
            </Button>
          </div>
        </div>

        {/* Filtros + Buscador instantáneo */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div role="group" aria-label="Filtrar logros" className="flex flex-wrap items-center gap-1.5">
            {filterPills.map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(pill.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-4xl border px-2.5 py-1 type-caption font-medium tabular-nums transition-colors duration-140 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none",
                    active
                      ? tone === "ember"
                        ? "border-ember/45 bg-ember-soft text-ember-text"
                        : "border-teal/45 bg-teal-soft text-teal-text"
                      : "border-glass-rim bg-glass-surface text-muted-foreground hover:border-border-strong hover:text-foreground",
                  )}
                >
                  <span>{pill.label}</span>
                  <span className="opacity-75">{pill.count}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-52">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar logro…"
              aria-label="Buscar logro"
              className="h-7 w-full rounded-4xl border border-input bg-glass-surface pr-7 pl-8 type-caption text-foreground placeholder:text-subtle-foreground focus-visible:border-border-strong focus-visible:ring-2 focus-visible:ring-ring/65 focus-visible:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Cuerpo dividido: Galería/Espectro con scroll interno contenido + Inspector de Reliquia */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[1fr_250px] group-data-expanded/vault:grid-cols-[1fr_250px] group-data-expanded/vault:grid-rows-[minmax(0,1fr)] lg:group-data-expanded/vault:grid-cols-[1fr_320px]">
          {/* `will-change-transform`: capa propia; sin ella el scroll repinta la galería en cada frame. */}
          <div
            ref={scrollRef}
            className="h-[214px] overflow-y-auto will-change-transform group-data-expanded/vault:h-full rounded-2xl border border-glass-rim/65 bg-background/25 p-3"
          >
            {filtered.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
                <p className="type-label text-foreground">Sin coincidencias</p>
                <p className="type-caption text-muted-foreground">Prueba con otro filtro o búsqueda.</p>
              </div>
            ) : mode === "gallery" ? (
              <ul aria-label="Lista de logros" className="flex flex-wrap gap-2">
                {filtered.map(renderIcon)}
              </ul>
            ) : (
              <div className="space-y-3.5">
                {sections.map((group) => (
                  <section key={group.id} aria-label={group.title} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <h3
                        className={cn(
                          "type-eyebrow",
                          group.id === "mythic" ? accentText : "text-muted-foreground",
                        )}
                      >
                        {group.title}
                      </h3>
                      <span className="font-mono text-[11px] text-subtle-foreground tabular-nums">
                        <span className="font-medium text-foreground">{group.unlocked}</span> de {group.total} ·{" "}
                        {num((group.unlocked / group.total) * 100)} %
                      </span>
                    </div>
                    <ul aria-label={group.title} className="flex flex-wrap gap-2">
                      {group.items.map(renderIcon)}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>

          {/* Inspector lateral fijo de la reliquia seleccionada */}
          {inspected && (
            <aside
              aria-label="Detalle del logro"
              className="flex flex-col justify-between gap-3 rounded-2xl border border-glass-rim/75 bg-background/35 p-3.5"
            >
              <div className="space-y-2.5">
                <div className="flex items-start gap-3">
                  <div
                    className={cn(
                      "isolate relative size-14 shrink-0 rounded-none border bg-muted",
                      isRareAchievement(inspected)
                        ? "relic-rare"
                        : inspected.unlocked
                          ? tone === "ember"
                            ? "border-ember/55"
                            : "border-teal/55"
                          : "border-glass-rim",
                    )}
                  >
                    <span className="relative block size-full overflow-hidden">
                      <img
                        src={inspected.icon}
                        alt=""
                        className={cn("size-full object-cover", !inspected.unlocked && "grayscale")}
                      />
                      {isRareAchievement(inspected) && <span aria-hidden="true" className="relic-rare-sheen" />}
                    </span>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="type-eyebrow text-subtle-foreground">
                      {inspected.unlocked
                        ? inspected.unlocked_at
                          ? shortDay(inspected.unlocked_at)
                          : "Conseguido"
                        : "Por conseguir"}
                    </p>
                    <h3 className="line-clamp-2 type-subhead text-foreground">{inspected.name}</h3>
                  </div>
                </div>

                <p className="line-clamp-3 type-caption text-muted-foreground group-data-expanded/vault:line-clamp-none">
                  {describe(inspected) || "Logro desbloqueado en Steam."}
                </p>
              </div>

              {/* Barra de rareza global */}
              <div className="space-y-1.5 border-t border-glass-rim/60 pt-2.5">
                <div className="flex items-center justify-between gap-2 type-caption tabular-nums">
                  <span className="text-subtle-foreground">Rareza global</span>
                  <span
                    className={cn(
                      "font-mono text-[11px] font-medium",
                      isRareAchievement(inspected) ? accentText : "text-foreground",
                    )}
                  >
                    {num(inspected.percent)} %
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-4xl bg-muted/90">
                  <div
                    className={cn("h-full rounded-4xl transition-[width] duration-240 ease-[var(--ease-out-expo)]", accentBar)}
                    style={{ width: `${Math.max(2, Math.min(100, inspected.percent))}%` } as CSSProperties}
                  />
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </>
  );

  return (
    <>
      {expanded ? (
        <>
          <div aria-hidden="true" style={{ height: cardHeight }} />
          <Dialog open onOpenChange={(open) => !open && toggleExpanded(false)}>
            <DialogContent
              aria-label={label}
              data-expanded=""
              showCloseButton={false}
              initialFocus={toggleRef}
              finalFocus={toggleRef}
              className="group/vault relic-vault-morph flex h-[calc(100vh-4rem)] max-w-[calc(100%-4rem)] flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-[min(80rem,calc(100%-4rem))] data-open:animate-none"
            >
              <div ref={placeHost} className="contents" />
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <Card
          ref={cardRef}
          role="region"
          aria-label={label}
          className={cn(
            "relic-vault-morph relative overflow-hidden rounded-3xl py-0",
            cardHeight === undefined && "relic-vault-enter",
            tone === "ember" ? "liquid-glass-ember" : "liquid-glass-teal",
          )}
        >
          <div ref={placeHost} className="contents" />
        </Card>
      )}
      {createPortal(content, host)}
    </>
  );
}

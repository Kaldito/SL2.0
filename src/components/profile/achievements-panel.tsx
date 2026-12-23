import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowUpRight, Lock, Search, Sparkles, Trophy, X } from "lucide-react";
import { cn } from "cn";
import { HeroBannerArtwork, PosterArtwork } from "@/components/library/game-artwork";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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

  const { unlocked, showcase, isNextTargets, hiddenCount } = useMemo(() => {
    if (!achievements?.length) {
      return { unlocked: [] as Achievement[], showcase: [] as Achievement[], isNextTargets: false, hiddenCount: 0 };
    }
    const done = achievements.filter((a) => a.unlocked);
    const pending = achievements.filter((a) => !a.unlocked);
    const maxIcons = variant === "main" ? 9 : 4;

    if (done.length > 0) {
      // Último logro primero; luego los siguientes más recientes (y si quedan huecos, los pendientes más alcanzables).
      const picked = done.slice(0, maxIcons);
      const remaining = Math.max(0, achievements.length - picked.length);
      return { unlocked: done, showcase: picked, isNextTargets: false, hiddenCount: remaining };
    }

    // Estado 0 logros: mostrar los próximos objetivos ordenados por mayor % global (los más fáciles de desbloquear).
    const nextTargets = [...pending]
      .sort((a, b) => b.percent - a.percent)
      .slice(0, variant === "main" ? 6 : 3);
    return {
      unlocked: done,
      showcase: nextTargets,
      isNextTargets: true,
      hiddenCount: Math.max(0, achievements.length - nextTargets.length),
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
          {active && isRareAchievement(active) ? (
            <Sparkles className={cn("size-3 shrink-0", accentText)} aria-hidden="true" />
          ) : (
            <Trophy className={cn("size-3 shrink-0", accentText)} aria-hidden="true" />
          )}

          {isHovering && active ? (
            <p className="truncate type-caption text-foreground">
              <span className="font-medium">{active.name}</span>
              {describe(active) && <span className="text-muted-foreground"> · {describe(active)}</span>}
            </p>
          ) : isNextTargets ? (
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

      {/* Cinta Magnética tipo Dock + botón de apertura de la Bóveda In-Situ */}
      <div className="flex items-center justify-between gap-2">
        <ul
          aria-label={isNextTargets ? `Próximos logros de ${game.name}` : `Últimos logros de ${game.name}`}
          onPointerLeave={() => setHoveredId(null)}
          className="flex min-w-0 items-center gap-2 py-1"
        >
          {showcase.map((a, idx) => {
            const dist = hoveredIndex >= 0 ? Math.abs(hoveredIndex - idx) : -1;
            const dockDist = dist === 0 ? "0" : dist === 1 ? "1" : undefined;
            const rare = isRareAchievement(a);
            const isHeroRelic = variant === "main" && idx === 0 && a.unlocked;

            return (
              <li key={a.id} className="shrink-0">
                <button
                  type="button"
                  data-dock-dist={dockDist}
                  aria-label={`${a.name}${describe(a) ? `. ${describe(a)}` : ""}. ${rarityLabel(a)}`}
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
type VaultMode = "gallery" | "spectrum";

/**
 * Bóveda In-Situ de Logros:
 * expande la tarjeta del juego a ancho completo dentro de `CampaignStage` con scroll interno contenido,
 * filtros instantáneos, modo «Espectro de Rareza» y un Inspector de Reliquia lateral fijo.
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
  const [mode, setMode] = useState<VaultMode>("gallery");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? achievements[0]?.id ?? null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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
    return achievements.filter((a) => {
      if (filter === "unlocked" && !a.unlocked) return false;
      if (filter === "rare" && !isRareAchievement(a)) return false;
      if (filter === "pending" && a.unlocked) return false;
      if (q && !a.name.toLowerCase().includes(q) && !a.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [achievements, filter, query]);

  const spectrumGroups = useMemo(() => {
    const mythic: Achievement[] = [];
    const rare: Achievement[] = [];
    const common: Achievement[] = [];
    for (const a of filtered) {
      if (a.percent > 0 && a.percent < MYTHIC_THRESHOLD) mythic.push(a);
      else if (a.percent > 0 && a.percent < RARE_THRESHOLD) rare.push(a);
      else common.push(a);
    }
    return [
      { id: "mythic", title: "Míticos · < 5 %", items: mythic, highlight: true },
      { id: "rare", title: "Raros · 5 – 10 %", items: rare, highlight: false },
      { id: "common", title: "Comunes · > 10 %", items: common, highlight: false },
    ].filter((g) => g.items.length > 0);
  }, [filtered]);

  const inspected = useMemo(
    () => filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? achievements[0],
    [achievements, filtered, selectedId],
  );

  const ratio = achievements.length > 0 ? (counts.unlocked / achievements.length) * 100 : 0;
  const accentText = tone === "ember" ? "text-ember-text" : "text-teal-text";
  const accentBar = tone === "ember" ? "bg-ember" : "bg-teal";

  const renderIconButton = (a: Achievement) => {
    const active = inspected?.id === a.id;
    const rare = isRareAchievement(a);
    return (
      <li key={a.id}>
        <button
          type="button"
          aria-label={[a.name, describe(a), a.unlocked_at ? shortDay(a.unlocked_at) : undefined, rarityLabel(a)]
            .filter(Boolean)
            .join(". ")}
          aria-pressed={active}
          onPointerEnter={() => setSelectedId(a.id)}
          onFocus={() => setSelectedId(a.id)}
          onClick={() => setSelectedId(a.id)}
          className={cn(
            "isolate relative block size-11 cursor-pointer rounded-none border bg-muted transition-[transform,border-color,box-shadow] duration-140 ease-[var(--ease-out-expo)] hover:scale-108 focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none",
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
  };

  const filterPills: { id: VaultFilter; label: string; count: number }[] = [
    { id: "all", label: "Todos", count: counts.all },
    { id: "unlocked", label: "Conseguidos", count: counts.unlocked },
    { id: "rare", label: "Raros", count: counts.rare },
    { id: "pending", label: "Por conseguir", count: counts.pending },
  ];

  return (
    <Card
      role="region"
      aria-label={`Bóveda de logros de ${game.name}`}
      className={cn(
        "relic-vault-enter relative overflow-hidden rounded-3xl py-0",
        tone === "ember" ? "liquid-glass-ember" : "liquid-glass-teal",
      )}
    >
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

      <div className="relative flex flex-col gap-3.5 p-5">
        {/* Cabecera de la Bóveda */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button variant="outline" size="sm" onClick={onClose} aria-label="Volver al escenario">
              <ArrowLeft data-icon="inline-start" />
              Volver
            </Button>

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

          {/* Barra de progreso compacta + Toggle Galería / Espectro */}
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center rounded-4xl border border-glass-rim bg-glass-surface p-0.5">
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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_250px]">
          <div className="h-[214px] overflow-y-auto rounded-2xl border border-glass-rim/65 bg-background/25 p-3">
            {filtered.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
                <p className="type-label text-foreground">Sin coincidencias</p>
                <p className="type-caption text-muted-foreground">Prueba con otro filtro o búsqueda.</p>
              </div>
            ) : mode === "gallery" ? (
              <ul aria-label="Lista de logros" className="flex flex-wrap gap-2">
                {filtered.map(renderIconButton)}
              </ul>
            ) : (
              <div className="space-y-3.5">
                {spectrumGroups.map((group) => (
                  <section key={group.id} aria-label={group.title} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <h3
                        className={cn(
                          "type-eyebrow",
                          group.highlight ? accentText : "text-muted-foreground",
                        )}
                      >
                        {group.title}
                      </h3>
                      <span className="font-mono text-[11px] text-subtle-foreground tabular-nums">
                        {group.items.length}
                      </span>
                    </div>
                    <ul aria-label={group.title} className="flex flex-wrap gap-2">
                      {group.items.map(renderIconButton)}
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

                <p className="line-clamp-3 type-caption text-muted-foreground">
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
    </Card>
  );
}

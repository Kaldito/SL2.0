import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Sparkles, Trophy, UserRound } from "lucide-react";
import { cn } from "cn";
import { GoalHeroCapsule } from "@/components/profile/goal-hero-capsule";
import { type Game, hours, num } from "@/lib/games";
import type { Playtime } from "@/lib/goals";
import { isFinished, type Pick, progressOf } from "@/lib/picks";

export type SteamProfile = { name: string; avatar: string };

const OUTER_RING_RADIUS = 49;
const INNER_RING_RADIUS = 44.7;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

/** Saludo contextual según la hora local del sistema. */
function temporalGreeting(now = new Date()): string {
  const h = now.getHours();
  if (h >= 5 && h < 12) return "Buenos días";
  if (h >= 12 && h < 19) return "Buenas tardes";
  if (h >= 19 || h < 1) return "Sesión nocturna";
  return "Madrugada de campaña";
}

/** Barrido numérico suave en la primera ignición; instantáneo con reduced-motion o al volver de otra pestaña. */
function useCountUp(target: number, enabled: boolean, durationMs = 560): number {
  const shouldAnimate = enabled && target > 0 && !prefersReducedMotion();
  const [value, setValue] = useState(() => (shouldAnimate ? 0 : target));

  useEffect(() => {
    if (!shouldAnimate || typeof requestAnimationFrame !== "function") {
      setValue(target);
      return;
    }

    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(target * eased);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setValue(target);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [durationMs, shouldAnimate, target]);

  return value;
}

/** Un anillo del medallón: el riel y el arco con el porcentaje. */
function OrbitRing({ radius, pct, className }: { radius: number; pct: number; className: string }) {
  const circumference = 2 * Math.PI * radius;
  const style = {
    "--ring-circumference": circumference.toFixed(2),
    "--ring-offset": (circumference * (1 - pct / 100)).toFixed(2),
  } as CSSProperties;

  return (
    <>
      <circle cx="52" cy="52" r={radius} fill="none" strokeWidth="1.5" className="stroke-border-strong/70" />
      {/* En 0 no se dibuja: la punta redonda dejaría un punto. */}
      {pct > 0 && (
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          strokeWidth="2.4"
          strokeLinecap="round"
          style={style}
          className={cn("profile-ring-arc", className)}
        />
      )}
    </>
  );
}

type ProfileHeroProps = {
  profile: SteamProfile | undefined;
  error: string | undefined;
  games: Game[];
  picks: Pick[] | null | undefined;
  main: Game | undefined;
  secondary: Game | undefined;
  completedHours: number;
  /** Es el perfil de otro usuario: en lugar del saludo muestra con cuántas horas cuenta sus juegos como completados. */
  other?: boolean;
  playtime?: Playtime | null;
  goalActive?: boolean;
  onOpenGoal?: () => void;
  ignite: boolean;
  spotlightTone: "ember" | "teal" | "cobalt";
};

/**
 * Plano A — El Monolito de Identidad:
 * Medallón orbital Liquid Glass para el avatar de Steam + saludo temporal con revelación de máscara
 * + Editorial Metric Strip directa sobre el lienzo (sin cajas KPI de SaaS).
 */
export function ProfileHero({
  profile,
  error,
  games,
  picks,
  main,
  secondary,
  completedHours,
  other,
  playtime,
  goalActive,
  onOpenGoal,
  ignite,
  spotlightTone,
}: ProfileHeroProps) {
  const greeting = useMemo(() => temporalGreeting(), []);

  const stats = useMemo(() => {
    const targetMinutes = completedHours * 60;
    const completedSet = new Set<number>();
    const unfinished = new Set(picks?.filter((p) => p.unfinished).map((p) => p.appid));
    // Fuera de juego: sus horas cuentan, pero no es sin jugar ni completado ni entra en el porcentaje.
    const sidelined = new Set(picks?.filter((p) => p.sidelined).map((p) => p.appid));
    if (picks) {
      for (const p of picks) {
        if (isFinished(p) && !p.sidelined) completedSet.add(p.appid);
      }
    }

    let totalPlaytime = 0;
    let countedGames = 0;
    for (const g of games) {
      totalPlaytime += g.playtime;
      if (sidelined.has(g.appid)) continue;
      countedGames += 1;
      if (targetMinutes > 0 && g.playtime >= targetMinutes && !unfinished.has(g.appid)) completedSet.add(g.appid);
    }

    const completedCount = completedSet.size;
    // En una vuelta, el progreso del juego es el de la vuelta.
    const slotProgress = (game: Game | undefined) => {
      if (!game) return null;
      const { minutes, goalHours } = progressOf(game, picks?.find((p) => p.appid === game.appid), completedHours);
      return goalHours > 0 ? Math.min(100, Math.round((minutes / (goalHours * 60)) * 100)) : 100;
    };
    const libraryCompletionPct = countedGames > 0 ? Math.min(100, Math.round((completedCount / countedGames) * 100)) : 0;

    return {
      totalPlaytime,
      completedCount,
      mainProgress: slotProgress(main),
      secondaryProgress: slotProgress(secondary),
      libraryCompletionPct,
    };
  }, [completedHours, games, main, picks, secondary]);

  const animPlaytime = useCountUp(stats.totalPlaytime, ignite, 620);
  const animGames = Math.round(useCountUp(games.length, ignite, 520));
  const animCompleted = Math.round(useCountUp(stats.completedCount, ignite, 580));

  return (
    <header className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-5">
      <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5">
      {/* Medallón orbital Liquid Glass del avatar */}
      <div className="profile-medallion-enter relative flex size-20 shrink-0 items-center justify-center">
        {/* Halo ambiental respiratorio sincronizado con el foco actual */}
        <span
          aria-hidden="true"
          className={cn(
            "profile-halo-breathe pointer-events-none absolute -inset-2 rounded-4xl blur-2xl transition-colors duration-500",
            spotlightTone === "teal"
              ? "bg-teal/28"
              : stats.mainProgress !== null
                ? "bg-ember/26"
                : "bg-primary/24",
          )}
        />

        {/* Anillos orbitales SVG: afuera el principal (sin uno, la biblioteca completada) y adentro el secundario */}
        <svg
          aria-hidden="true"
          viewBox="0 0 104 104"
          className="pointer-events-none absolute inset-0 size-full -rotate-90"
        >
          <OrbitRing
            radius={OUTER_RING_RADIUS}
            pct={stats.mainProgress ?? stats.libraryCompletionPct}
            className={stats.mainProgress !== null ? "stroke-ember" : "stroke-primary-text"}
          />
          {stats.secondaryProgress !== null && (
            <OrbitRing radius={INNER_RING_RADIUS} pct={stats.secondaryProgress} className="stroke-teal" />
          )}
        </svg>

        {/* Encapsulado de cristal para el avatar de Steam */}
        <div className="relative flex size-16 items-center justify-center overflow-hidden rounded-4xl border border-glass-rim bg-glass-surface p-1 [box-shadow:inset_0_1px_0_var(--glass-highlight),var(--poster-shadow)]">
          {profile?.avatar ? (
            <img
              src={profile.avatar}
              alt=""
              className="size-full rounded-4xl object-cover"
            />
          ) : (
            <span className="inline-flex size-full items-center justify-center rounded-4xl bg-muted text-muted-foreground">
              <UserRound className="size-7" aria-hidden="true" />
            </span>
          )}
        </div>
      </div>

      {/* Identidad tipográfica + Editorial Metric Strip */}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="min-w-0 space-y-0.5">
          <p
            className="profile-mask-reveal inline-flex items-center gap-1.5 type-eyebrow text-muted-foreground"
            style={{ "--reveal-delay": "90ms" } as CSSProperties}
          >
            <Sparkles
              className={cn(
                "size-3 transition-colors duration-500",
                spotlightTone === "teal"
                  ? "text-teal-text"
                  : stats.mainProgress !== null
                    ? "text-ember-text"
                    : "text-primary-text",
              )}
              aria-hidden="true"
            />
            <span>{other ? `Meta de completado · ${num(completedHours)} h` : `${greeting} · Tu santuario`}</span>
          </p>

          <h1
            className="profile-mask-reveal truncate type-hero text-foreground"
            style={{ "--reveal-delay": "150ms" } as CSSProperties}
          >
            {profile?.name ?? "Tu cuenta"}
          </h1>

          {error && (
            <p role="alert" className="type-caption text-destructive-text">
              {error}
            </p>
          )}
        </div>

        {/* Editorial Metric Strip: 3 cifras esenciales en una sola línea sin separadores pesados */}
        {games.length > 0 && (
          <div
            aria-label="Resumen de tu biblioteca"
            className="profile-mask-reveal flex flex-wrap items-center gap-x-3.5 gap-y-1 pt-0.5"
            style={{ "--reveal-delay": "220ms" } as CSSProperties}
          >
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="type-title text-foreground">{hours(animPlaytime)}</span>
              <span className="type-caption text-muted-foreground">jugadas</span>
            </div>

            <span aria-hidden="true" className="select-none text-subtle-foreground/50">
              ·
            </span>

            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="type-title text-foreground">{num(animGames)}</span>
              <span className="type-caption text-muted-foreground">
                {games.length === 1 ? "juego" : "juegos"}
              </span>
            </div>

            <span aria-hidden="true" className="select-none text-subtle-foreground/50">
              ·
            </span>

            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span
                className={cn(
                  "inline-flex items-center gap-1 type-title",
                  stats.completedCount > 0 ? "text-ember-text" : "text-foreground",
                )}
              >
                {stats.completedCount > 0 && <Trophy className="size-3.5 shrink-0" aria-hidden="true" />}
                {num(animCompleted)}
              </span>
              <span className="type-caption text-muted-foreground">
                {stats.completedCount === 1 ? "completado" : "completados"}
              </span>
            </div>
          </div>
        )}
      </div>
      </div>

      {!other && <GoalHeroCapsule playtime={playtime} active={goalActive} onOpenGoal={onOpenGoal} />}
    </header>
  );
}

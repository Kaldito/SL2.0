import type { CSSProperties } from "react";
import { ArrowUpRight, Check, Coffee, Flame, Target } from "lucide-react";
import { cn } from "cn";
import { duration, goalStreak, mondayOf, type Playtime, today, weekOf } from "@/lib/goals";

type GoalHeroCapsuleProps = {
  playtime: Playtime | null | undefined;
  active?: boolean;
  onOpenGoal?: () => void;
};

/**
 * Resumen de la meta en el encabezado del Perfil, sin caja: repite el ritmo tipográfico de la identidad, a la izquierda
 * (eyebrow, cifra grande y tira de métricas). Al pulsarlo abre la pestaña Meta.
 */
export function GoalHeroCapsule({ playtime, active = false, onOpenGoal }: GoalHeroCapsuleProps) {
  if (!playtime) return null;

  const now = today();
  const week = weekOf(playtime, mondayOf(now), now);
  const day = week.days.find((d) => d.day === now);
  if (!day?.goal) return null;

  const streak = goalStreak(playtime, now);
  const targetSeconds = day.goal.minutes * 60;

  const doneToday = day.state === "met" || day.state === "extra";
  const freeToday = day.state === "free";
  const weekMet = week.state === "met";
  const hasProgressToday = day.seconds > 0;

  const todayAria = doneToday
    ? day.state === "extra"
      ? "Día extra hoy"
      : "Meta de hoy cumplida"
    : freeToday
      ? "Hoy es libre"
      : `Hoy ${duration(day.seconds)} de ${duration(targetSeconds)}`;
  const weekAria = weekMet ? "Semana cumplida" : `Semana ${week.met} de ${week.target}`;
  const streakAria =
    streak.current === 1 ? "Racha de 1 semana" : `Racha de ${streak.current} semanas`;

  const eyebrowIconClass = cn(
    "size-3 shrink-0 transition-colors duration-200",
    day.state === "extra"
      ? "text-teal-text"
      : doneToday || hasProgressToday || active
        ? "text-primary-text"
        : "text-muted-foreground group-hover:text-primary-text",
  );

  return (
    <button
      type="button"
      onClick={onOpenGoal}
      aria-pressed={active}
      aria-label={`Ver detalle de meta: ${todayAria}, ${weekAria}, ${streakAria}`}
      style={{ "--stage-delay": "180ms" } as CSSProperties}
      className="profile-stage-enter group flex shrink-0 cursor-pointer flex-col items-start gap-1.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65 md:ml-auto md:items-end md:text-right"
    >
      {/* Renglones 1 y 2: exactamente el mismo ritmo (type-eyebrow + type-hero) que la izquierda */}
      <div className="space-y-0.5">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 type-eyebrow transition-colors duration-150",
            active ? "text-primary-text" : "text-muted-foreground group-hover:text-foreground",
          )}
        >
          {doneToday ? (
            <Check className={eyebrowIconClass} aria-hidden="true" />
          ) : freeToday ? (
            <Coffee className={eyebrowIconClass} aria-hidden="true" />
          ) : (
            <Target className={eyebrowIconClass} aria-hidden="true" />
          )}
          <span>Meta semanal</span>
          {!active && (
            <ArrowUpRight
              aria-hidden="true"
              className="size-3 text-subtle-foreground transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
            />
          )}
        </span>

        <div className="flex items-baseline gap-1.5 whitespace-nowrap tabular-nums md:justify-end">
          {doneToday ? (
            <span className={cn("type-hero", day.state === "extra" ? "text-teal-text" : "text-primary-text")}>
              {day.state === "extra" ? "Día extra" : "Cumplido"}
            </span>
          ) : freeToday ? (
            <span className="type-hero text-foreground">Día libre</span>
          ) : (
            <>
              <span className="type-hero text-foreground">{duration(day.seconds)}</span>
              <span className="type-body text-muted-foreground">/ {duration(targetSeconds)}</span>
            </>
          )}
        </div>
      </div>

      {/* Renglón 3: misma tira editorial (type-title + type-caption + ·) que las métricas de biblioteca */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 pt-0.5 md:justify-end">
        <div className="flex items-baseline gap-1.5 tabular-nums">
          <span className={cn("type-title", weekMet ? "text-primary-text" : "text-foreground")}>
            {week.met}/{week.target}
          </span>
          <span className="type-caption text-muted-foreground">
            {weekMet ? "semana lista" : "días"}
          </span>
        </div>

        <span aria-hidden="true" className="select-none text-subtle-foreground/50">
          ·
        </span>

        <div className="flex items-baseline gap-1.5 tabular-nums" title={streakAria}>
          <span
            className={cn(
              "inline-flex items-center gap-1 type-title",
              streak.current > 0 ? "text-ember-text" : "text-foreground",
            )}
          >
            <Flame className="size-3.5 shrink-0" aria-hidden="true" />
            {streak.current}
          </span>
          <span className="type-caption text-muted-foreground">sem</span>
        </div>
      </div>
    </button>
  );
}

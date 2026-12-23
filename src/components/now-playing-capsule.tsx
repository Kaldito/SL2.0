import { memo, useMemo } from "react";
import { ArrowUpRight, Flame, Sparkles, Target, Trophy } from "lucide-react";
import { cn } from "cn";
import { type Game, hours, num } from "@/lib/games";
import { goalSummary, type Playtime } from "@/lib/goals";
import { type Pick, progressOf, resolveSlot } from "@/lib/picks";

type NowPlayingCapsuleProps = {
  games: Game[];
  picks: Pick[] | null | undefined;
  completedHours: number;
  playtime?: Playtime | null;
  hidden?: boolean;
  onOpenDiscover: () => void;
};

/** Anillo circular de progreso en Ember Gold hacia el umbral de completado. */
function EmberProgressRing({ progress, completed }: { progress: number; completed: boolean }) {
  const radius = 13;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress / 100);

  return (
    <span className="relative inline-flex size-8 shrink-0 items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 32 32" className="size-full -rotate-90">
        <circle cx="16" cy="16" r={radius} fill="none" strokeWidth="2.25" className="stroke-muted" />
        <circle
          cx="16"
          cy="16"
          r={radius}
          fill="none"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="stroke-ember transition-[stroke-dashoffset] duration-300 ease-out"
        />
      </svg>
      {completed ? (
        <Trophy className="absolute size-3.5 text-ember-text" />
      ) : (
        <Flame className="absolute size-3.5 text-ember-text" />
      )}
    </span>
  );
}

/** Cómo va la meta de juego de hoy. */
function TodayGoal({ text }: { text: string }) {
  return (
    <>
      <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
      <span className="inline-flex shrink-0 items-center gap-1.5 type-caption text-muted-foreground tabular-nums">
        <Target className="size-3.5 text-primary-text" aria-hidden="true" />
        {text}
      </span>
    </>
  );
}

/**
 * Cápsula dinámica flotante inferior (Apple Music × Steam Deck):
 * muestra el juego principal y secundario activos, y se repliega suavemente cuando ya estás en Descubrir.
 */
export const NowPlayingCapsule = memo(function NowPlayingCapsule({
  games,
  picks,
  completedHours,
  playtime,
  hidden = false,
  onOpenDiscover,
}: NowPlayingCapsuleProps) {
  const main = useMemo(() => resolveSlot(games, picks, "main"), [games, picks]);
  const secondary = useMemo(() => resolveSlot(games, picks, "secondary"), [games, picks]);

  const today = goalSummary(playtime)?.day;

  const wrapperClass = cn(
    "pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4 transition-[transform,opacity] duration-260 ease-[var(--ease-out-expo)]",
    hidden ? "translate-y-5 scale-95 opacity-0" : "translate-y-0 scale-100 opacity-100",
  );

  if (main) {
    // En una vuelta, las horas y la meta son las de la vuelta.
    const { minutes, goalHours } = progressOf(main, picks?.find((p) => p.status === "main"), completedHours);
    const targetMinutes = goalHours * 60;
    const progress = targetMinutes > 0 ? Math.min(100, Math.round((minutes / targetMinutes) * 100)) : 100;
    const completed = minutes >= targetMinutes;

    return (
      <div className={wrapperClass} aria-hidden={hidden}>
        <button
          type="button"
          tabIndex={hidden ? -1 : 0}
          onClick={onOpenDiscover}
          className={cn(
            "group flex max-w-[min(92vw,42rem)] items-center gap-3 rounded-4xl liquid-glass-ember py-1.5 pr-3.5 pl-2 text-left transition-[transform,box-shadow,border-color] duration-160 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
            hidden ? "pointer-events-none" : "pointer-events-auto",
          )}
        >
          <EmberProgressRing progress={progress} completed={completed} />

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="type-eyebrow text-ember-text">Jugando ahora</span>
              <span className="text-subtle-foreground" aria-hidden="true">
                ·
              </span>
              <span className="type-caption text-muted-foreground tabular-nums">
                {hours(minutes)} / {num(goalHours)} h
              </span>
            </div>
            <p className="truncate type-label text-foreground">{main.name}</p>
          </div>

          {secondary && (
            <>
              <span className="hidden h-5 w-px shrink-0 bg-border sm:block" aria-hidden="true" />
              <div className="hidden max-w-36 items-center gap-1.5 sm:flex">
                <span className="size-1.5 shrink-0 rounded-4xl bg-teal" aria-hidden="true" />
                <span className="truncate type-caption text-muted-foreground">{secondary.name}</span>
              </div>
            </>
          )}

          {today && <TodayGoal text={today} />}

          <ArrowUpRight className="ml-0.5 size-4 shrink-0 text-muted-foreground transition-[color,transform] duration-120 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ember-text" />
        </button>
      </div>
    );
  }

  if (secondary) {
    return (
      <div className={wrapperClass} aria-hidden={hidden}>
        <button
          type="button"
          tabIndex={hidden ? -1 : 0}
          onClick={onOpenDiscover}
          className={cn(
            "group flex max-w-[min(92vw,36rem)] items-center gap-3 rounded-4xl liquid-glass border-teal/30 py-2 pr-3.5 pl-3 text-left transition-[transform,box-shadow] duration-160 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
            hidden ? "pointer-events-none" : "pointer-events-auto",
          )}
        >
          <span className="size-2 shrink-0 rounded-4xl bg-teal" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="type-eyebrow text-teal-text">Juego secundario</span>
              <span className="text-subtle-foreground" aria-hidden="true">
                ·
              </span>
              <span className="type-caption text-muted-foreground tabular-nums">{hours(secondary.playtime)}</span>
            </div>
            <p className="truncate type-label text-foreground">{secondary.name}</p>
          </div>
          {today && <TodayGoal text={today} />}
          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-[color,transform] duration-120 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-teal-text" />
        </button>
      </div>
    );
  }

  return (
    <div className={wrapperClass} aria-hidden={hidden}>
      <button
        type="button"
        tabIndex={hidden ? -1 : 0}
        onClick={onOpenDiscover}
        className={cn(
          "group flex items-center gap-2.5 rounded-4xl liquid-glass px-4 py-2 text-left transition-[transform,box-shadow] duration-160 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
          hidden ? "pointer-events-none" : "pointer-events-auto",
        )}
      >
        <Sparkles className="size-3.5 shrink-0 text-ember-text" aria-hidden="true" />
        <span className="type-label text-muted-foreground group-hover:text-foreground">Sin juego activo</span>
        <span className="text-subtle-foreground" aria-hidden="true">
          ·
        </span>
        <span className="inline-flex items-center gap-1 type-label font-medium text-ember-text">
          Elegir uno
          <ArrowUpRight className="size-3.5 transition-transform duration-120 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </button>
    </div>
  );
});

import { type FormEvent, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bell,
  BellOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Flag,
  Flame,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
  Users,
} from "lucide-react";
import { cn } from "cn";
import { GoalTrack } from "@/components/goal-track";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { type Game, hours, num } from "@/lib/games";
import {
  addDays,
  dateOf,
  type Day,
  type DayState,
  duration,
  type Goal,
  goalOn,
  goalStreak,
  goalToastEnabled,
  mondayOf,
  type Playtime,
  setGoalToast,
  today,
  type Week,
  weekOf,
} from "@/lib/goals";
import { dayOf, goalProgress, hasRun, type Pick, progressOf, resolveSlot } from "@/lib/picks";

export type MilestoneKind = "started" | "hundred" | "finished";

export type CalendarMilestone = {
  day: string;
  kind: MilestoneKind;
  appid?: number;
  gameName: string;
};

const MILESTONE_ORDER: MilestoneKind[] = ["started", "hundred", "finished"];

const MILESTONE_META: Record<
  MilestoneKind,
  {
    label: string;
    verb: string;
    fillClass: string;
    textClass: string;
    badgeClass: string;
    activeFilterClass: string;
  }
> = {
  started: {
    label: "Empezado",
    verb: "Empezó",
    fillClass: "fill-teal",
    textClass: "text-teal-text",
    badgeClass: "border-teal/30 bg-teal-soft text-teal-text",
    activeFilterClass: "border-teal/45 bg-teal-soft text-teal-text",
  },
  hundred: {
    label: "100 %",
    verb: "100 % en",
    fillClass: "fill-ember",
    textClass: "text-ember-text",
    badgeClass: "border-ember/30 bg-ember-soft text-ember-text",
    activeFilterClass: "border-ember/45 bg-ember-soft text-ember-text",
  },
  finished: {
    label: "Terminado",
    verb: "Terminó",
    fillClass: "fill-violet",
    textClass: "text-violet-text",
    badgeClass: "border-violet/30 bg-violet-soft text-violet-text",
    activeFilterClass: "border-violet/45 bg-violet-soft text-violet-text",
  },
};

const DEMO_FALLBACK_GAMES = [
  "Hades II",
  "Hollow Knight: Silksong",
  "Celeste",
  "Balatro",
  "Clair Obscur: Expedition 33",
  "Elden Ring",
];

/** Micro-marca geométrica por tipo de hito (▸ empezado, ◆ 100 %, ● terminado). */
function MilestoneMark({ kind, className }: { kind: MilestoneKind; className?: string }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className={cn("size-[6px] shrink-0", MILESTONE_META[kind].fillClass, className)}>
      {kind === "started" && <polygon points="2,1 9,5 2,9" />}
      {kind === "hundred" && <polygon points="5,0.6 9.4,5 5,9.4 0.6,5" />}
      {kind === "finished" && <circle cx="5" cy="5" r="3.6" />}
    </svg>
  );
}

function MilestoneIcon({ kind, className }: { kind: MilestoneKind; className?: string }) {
  const Icon = kind === "started" ? Play : kind === "hundred" ? Trophy : Flag;
  return <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", MILESTONE_META[kind].textClass, className)} />;
}

/** Los hitos de verdad: cuándo empezó y terminó cada vuelta, del historial, y cuándo llegó al 100 %, de las sesiones. */
function collectRealMilestones(games: Game[], picks: Pick[] | null | undefined, hundred: Playtime["hundred"] = []): CalendarMilestone[] {
  const nameOf = (appid: number) => games.find((g) => g.appid === appid)?.name ?? `App ${appid}`;
  const out: CalendarMilestone[] = [];
  const seen = new Set<string>();
  const push = (m: CalendarMilestone) => {
    const key = `${m.day}|${m.kind}|${m.gameName}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(m);
  };
  for (const { day, appid } of hundred) push({ day, kind: "hundred", appid, gameName: nameOf(appid) });
  for (const pick of picks ?? []) {
    const gameName = nameOf(pick.appid);
    for (const run of pick.history ?? []) {
      if (run.started_at && run.started_at > 0) {
        push({ day: dayOf(run.started_at), kind: "started", appid: pick.appid, gameName });
      }
      if (!run.undated && run.finished_at > 0) {
        push({ day: dayOf(run.finished_at), kind: "finished", appid: pick.appid, gameName });
      }
    }
  }
  return out;
}

/** Genera datos de prueba en el mes actual (incluye un día cargado con los 3 tipos y varios juegos). */
function buildDemoMilestones(now: string, games: Game[]): CalendarMilestone[] {
  const ym = now.slice(0, 7);
  const todayNum = Number(now.slice(8, 10));
  const pool = [...games.slice(0, 6).map((g) => g.name), ...DEMO_FALLBACK_GAMES];
  const gameAt = (idx: number) => pool[idx % pool.length];
  const dayStr = (d: number) => `${ym}-${String(d).padStart(2, "0")}`;

  const candidates: { dayNum: number; kind: MilestoneKind; gameIdx: number }[] = [
    { dayNum: 2, kind: "started", gameIdx: 0 },
    { dayNum: 8, kind: "hundred", gameIdx: 1 },
    { dayNum: 8, kind: "finished", gameIdx: 1 },
    { dayNum: 15, kind: "started", gameIdx: 2 },
    { dayNum: 20, kind: "hundred", gameIdx: 3 },
    // Día intenso: 4 eventos repartidos en los 3 tipos para probar que la celda nunca se aprieta.
    { dayNum: 23, kind: "started", gameIdx: 4 },
    { dayNum: 23, kind: "hundred", gameIdx: 0 },
    { dayNum: 23, kind: "finished", gameIdx: 0 },
    { dayNum: 23, kind: "finished", gameIdx: 3 },
    // Hoy (seleccionado por defecto): 2 hitos visibles de inmediato en el Ocular del Día.
    { dayNum: todayNum, kind: "hundred", gameIdx: 2 },
    { dayNum: todayNum, kind: "finished", gameIdx: 2 },
  ];

  const out: CalendarMilestone[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (c.dayNum < 1 || c.dayNum > todayNum) continue;
    const day = dayStr(c.dayNum);
    const gameName = gameAt(c.gameIdx);
    const key = `${day}|${c.kind}|${gameName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ day, kind: c.kind, gameName });
  }
  return out;
}

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** La semana es la Osa Mayor (misma geometría que «El Cenit» en `goal-toast.tsx`): mango L–X y carro J–D. */
const STARS = [
  { letter: "L", x: 38, y: 88, below: false },
  { letter: "M", x: 112, y: 46, below: false },
  { letter: "X", x: 184, y: 64, below: false },
  { letter: "J", x: 256, y: 86, below: false },
  { letter: "V", x: 280, y: 146, below: true },
  { letter: "S", x: 392, y: 146, below: true },
  { letter: "D", x: 420, y: 62, below: false },
] as const;

const CONSTELLATION_LINES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 3],
] as const;

/** Destello de cuatro puntas de radio `r`, centrado en el origen. */
const spark = (r: number) =>
  `M0 ${-r}Q${r / 7} ${-r / 7} ${r} 0Q${r / 7} ${r / 7} 0 ${r}Q${-r / 7} ${r / 7} ${-r} 0Q${-r / 7} ${-r / 7} 0 ${-r}Z`;

/** Radio de respiro alrededor de cada nodo para que los trazos no toquen la estrella ni el anillo. */
function nodeGap(day: Day, isSelected: boolean) {
  if (day.state === "met" || day.state === "extra") {
    const r = isSelected ? 15 : day.state === "extra" ? 13 : 11;
    return r + 4;
  }
  const pct = day.goal ? Math.min(1, day.seconds / (day.goal.minutes * 60)) : 0;
  if (day.state === "open" || (day.state === "partial" && pct > 0)) return 13;
  return day.state === "free" ? 8 : 7;
}

const STATE_LABEL: Record<DayState, string> = {
  met: "Cumplido",
  extra: "Extra",
  free: "Libre",
  partial: "A medias",
  missed: "Sin jugar",
  open: "En curso",
  future: "Por venir",
  none: "Sin meta",
};

const monthOf = (day: string) => day.slice(0, 7);
const longDay = (day: string) => dateOf(day).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
const shortDay = (day: string) => dateOf(day).toLocaleDateString("es", { day: "numeric", month: "short" });
const gain = (seconds: number, goalHours: number) => num(seconds / 36 / goalHours);

function StateIcon({ state, className }: { state: DayState; className?: string }) {
  const Icon = { met: Check, extra: Plus, free: Coffee, partial: Minus, missed: Minus, open: Target, future: null, none: null }[state];
  if (!Icon) return null;
  const done = state === "met" || state === "extra";
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", done || state === "open" ? "text-primary-text" : "text-subtle-foreground", className)}
    />
  );
}

function weekMessage(week: Week, now: string, isCurrentWeek: boolean) {
  if (!isCurrentWeek) {
    if (week.state === "met") return `Constelación cerrada (${week.met} de ${week.target} días cumplidos).`;
    if (week.state === "none") return "Sin meta diaria durante esa semana.";
    return `Semana sin completar (${week.met} de ${week.target}).`;
  }
  const day = week.days.find((d) => d.day === now)!;
  if (week.state === "met") {
    return day.state === "extra"
      ? "Ya cumpliste tu semana y hoy sumaste un día extra."
      : "Ya cumpliste tu semana: lo que juegues de aquí al domingo es extra.";
  }
  if (week.state === "missed") return "Esta semana ya no alcanzan los días. El lunes empieza otra.";
  const missing = week.target - week.met;
  return missing === 1 ? "Te falta 1 día para cumplir tu semana." : `Te faltan ${missing} días para cumplir tu semana.`;
}

/** Se monta al abrirlo: cada vez empieza con la meta que hay. */
function GoalForm({ goal, onSaved }: { goal?: Goal; onSaved: (next: Playtime | null) => void }) {
  const [hours, setHours] = useState(String(Math.floor((goal?.minutes ?? 60) / 60)));
  const [minutes, setMinutes] = useState(String((goal?.minutes ?? 60) % 60));
  const [days, setDays] = useState(goal?.days ?? 4);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const total = Number(hours) * 60 + Number(minutes);
  const valid = Number(minutes) <= 59 && total > 0 && total <= 1440;

  async function save(minutes: number) {
    setSaving(true);
    setError(undefined);
    try {
      onSaved(await invoke<Playtime | null>("set_goal", { minutes, days }));
    } catch (e) {
      setError(String(e));
      setSaving(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) void save(total);
  };

  // De texto y no `number`, que ignora `maxLength`: pegar miles de dígitos congelaba la ventana.
  const digits = (value: string) => value.replace(/\D/g, "");
  const input =
    "h-8 w-16 rounded-lg border border-input bg-background/70 px-2.5 text-right text-sm text-foreground tabular-nums outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65";

  return (
    <form className="contents" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle className="pr-8">Tu meta de juego</DialogTitle>
        <DialogDescription>
          Cuenta lo que juegues a tu principal y a tu secundario, juntos.{" "}
          {goal
            ? "El cambio vale desde hoy: los días anteriores conservan la meta que tenían."
            : "Sólo la ves tú."}
        </DialogDescription>
      </DialogHeader>

      <fieldset className="flex items-center justify-between gap-4">
        <legend className="float-left type-label text-foreground">Al día</legend>
        <div className="flex items-center gap-1.5 type-caption text-muted-foreground">
          <input
            type="text"
            inputMode="numeric"
            maxLength={2}
            aria-label="Horas al día"
            value={hours}
            onChange={(e) => setHours(digits(e.target.value))}
            className={input}
          />
          h
          <input
            type="text"
            inputMode="numeric"
            maxLength={2}
            aria-label="Minutos al día"
            value={minutes}
            onChange={(e) => setMinutes(digits(e.target.value))}
            className={input}
          />
          min
        </div>
      </fieldset>

      <div className="flex items-center justify-between gap-4">
        <span className="type-label text-foreground">Días por semana</span>
        <div
          role="group"
          aria-label="Días por semana"
          className="flex items-center gap-0.5 rounded-4xl border border-border bg-muted/80 p-0.5"
        >
          {WEEKDAYS.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={days === i + 1}
              onClick={() => setDays(i + 1)}
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-4xl type-caption font-medium tabular-nums transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                days === i + 1
                  ? "bg-glass-lens text-foreground [box-shadow:var(--elevation-lens)]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="type-caption text-destructive-text">
          {error}
        </p>
      )}

      <DialogFooter>
        {goal && (
          <Button type="button" variant="destructive" disabled={saving} onClick={() => void save(0)} className="sm:mr-auto">
            Quitar meta
          </Button>
        )}
        <Button type="submit" disabled={!valid || saving}>
          Guardar meta
        </Button>
      </DialogFooter>
    </form>
  );
}

type GamesProps = { games: Game[]; picks: Pick[] | null | undefined; completedHours: number };

/**
 * El Horizonte Semanal: la Osa Mayor interactiva directamente sobre el lienzo nocturno,
 * con controles flotantes (meta + campana de aviso) y la racha integrada al pie.
 */
function WeekConstellation({
  week,
  monday,
  now,
  selected,
  goal,
  streak,
  toast,
  onSelectDay,
  onBackToToday,
  onEditGoal,
  onToggleToast,
}: {
  week: Week;
  monday: string;
  now: string;
  selected: string;
  goal: Goal;
  streak: { current: number; best: number };
  toast: boolean;
  onSelectDay: (day: string) => void;
  onBackToToday: () => void;
  onEditGoal: () => void;
  onToggleToast: () => void;
}) {
  const currentMonday = mondayOf(now);
  const isCurrentWeek = monday === currentMonday;
  const sunday = addDays(monday, 6);
  const lit = week.days.map((d) => d.state === "met" || d.state === "extra");
  const complete = week.state === "met";
  const selectedIdx = week.days.findIndex((d) => d.day === selected);
  const selectedStar = selectedIdx >= 0 ? STARS[selectedIdx] : undefined;

  return (
    <div className="relative flex flex-col justify-between gap-3 px-1 py-1 sm:px-2">
      {/* Resplandor cenital sutil detrás de la constelación */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 -top-6 bottom-0 -z-10 rounded-3xl"
        style={{
          background:
            "radial-gradient(64% 72% at 50% 24%, color-mix(in oklch, var(--primary) 16%, transparent) 0%, transparent 76%)",
        }}
      />

      {/* Cabecera discreta + píldora flotante de controles (altura estable al cambiar de día) */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate type-eyebrow text-muted-foreground tabular-nums">
            {isCurrentWeek ? `Esta semana · ${shortDay(monday)} – ${shortDay(sunday)}` : `Semana · ${shortDay(monday)} – ${shortDay(sunday)}`}
          </p>
          <div className="mt-1 flex h-6 items-center">
            {(!isCurrentWeek || selected !== now) && (
              <button
                type="button"
                onClick={onBackToToday}
                className="observatory-back-pill inline-flex items-center gap-1 rounded-4xl bg-primary/15 px-2.5 py-0.5 type-caption font-medium text-primary-text transition-colors duration-120 hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Volver a hoy
              </button>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onEditGoal}
            aria-label="Cambiar meta"
            className="liquid-glass inline-flex h-8 items-center gap-2 rounded-4xl px-3 type-caption font-medium text-foreground tabular-nums transition-opacity duration-120 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
          >
            <span>
              {duration(goal.minutes * 60)}/día · {goal.days} {goal.days === 1 ? "día" : "días"}/sem
            </span>
            <span className="text-primary-text">Cambiar</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={toast}
            aria-label="Avisarme al cumplir la meta del día"
            title={
              toast
                ? "Aviso en vivo activado: te avisa arriba de la pantalla sin interrumpir el juego"
                : "Aviso en vivo silenciado: haz clic para activarlo"
            }
            onClick={onToggleToast}
            className={cn(
              "liquid-glass inline-flex size-8 items-center justify-center rounded-4xl transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
              toast ? "text-primary-text" : "text-subtle-foreground hover:text-foreground",
            )}
          >
            {toast ? <Bell className="size-3.5" aria-hidden="true" /> : <BellOff className="size-3.5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Constelación interactiva de la Osa Mayor */}
      <div className="relative my-1 flex items-center justify-center py-2">
        <svg
          viewBox="0 0 460 190"
          role="group"
          aria-label={`Constelación semanal: ${week.met} de ${week.target} ${week.target === 1 ? "día cumplido" : "días cumplidos"}`}
          className="w-full max-w-[490px] overflow-visible"
        >
          <defs>
            <radialGradient id="observatory-select-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--primary-text)" stopOpacity="0.34" />
              <stop offset="55%" stopColor="var(--primary-text)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="var(--primary-text)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="observatory-star-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--primary-text)" stopOpacity="0.4" />
              <stop offset="50%" stopColor="var(--primary-text)" stopOpacity="0.12" />
              <stop offset="100%" stopColor="var(--primary-text)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="observatory-star-fill" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="white" stopOpacity="1" />
              <stop offset="28%" stopColor="color-mix(in oklch, white 82%, var(--primary-text))" stopOpacity="1" />
              <stop offset="65%" stopColor="var(--primary-text)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--primary-text)" stopOpacity="1" />
            </radialGradient>
          </defs>

          {/* Mira orbital animada que se desliza hacia la estrella seleccionada */}
          {selectedStar && (
            <g
              aria-hidden="true"
              className="observatory-reticle pointer-events-none"
              style={{ transform: `translate(${selectedStar.x}px, ${selectedStar.y}px)` }}
            >
              <circle r={30} fill="url(#observatory-select-glow)" className="observatory-reticle-glow" />
              <g key={selected} className="observatory-reticle-lock">
                <circle
                  r={16}
                  fill="none"
                  strokeWidth={1.3}
                  className="observatory-reticle-ripple stroke-primary-text"
                />
                <circle
                  r={15}
                  fill="none"
                  strokeWidth={1.2}
                  className="stroke-primary-text/45"
                />
                <circle
                  r={20}
                  fill="none"
                  strokeWidth={1.25}
                  strokeDasharray="7 5 2 5"
                  strokeLinecap="round"
                  className="observatory-reticle-orbit stroke-primary-text/85"
                />
                {/* Cuatro marcas diagonales de enfoque (dejan libres arriba y abajo para la etiqueta) */}
                <g className="stroke-primary-text" strokeWidth={1.6} strokeLinecap="round">
                  <line x1={12.5} y1={-12.5} x2={16.5} y2={-16.5} />
                  <line x1={12.5} y1={12.5} x2={16.5} y2={16.5} />
                  <line x1={-12.5} y1={12.5} x2={-16.5} y2={16.5} />
                  <line x1={-12.5} y1={-12.5} x2={-16.5} y2={-16.5} />
                </g>
              </g>
            </g>
          )}

          {/* Trazos de la constelación (finos, tenues y recortados alrededor de cada nodo) */}
          {CONSTELLATION_LINES.map(([a, b], i) => {
            const bothLit = lit[a] && lit[b];
            const traced = complete || bothLit;
            const p1 = STARS[a];
            const p2 = STARS[b];
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const dist = Math.hypot(dx, dy);
            const ux = dx / dist;
            const uy = dy / dist;
            const padA = nodeGap(week.days[a], week.days[a].day === selected);
            const padB = nodeGap(week.days[b], week.days[b].day === selected);
            return (
              <line
                key={i}
                x1={p1.x + ux * padA}
                y1={p1.y + uy * padA}
                x2={p2.x - ux * padB}
                y2={p2.y - uy * padB}
                strokeWidth={bothLit ? 1.25 : traced ? 1.1 : 1}
                strokeLinecap="round"
                strokeDasharray={traced ? undefined : "2.5 4.5"}
                className={cn(
                  "transition-colors duration-200",
                  bothLit
                    ? "stroke-primary-text/42"
                    : traced
                      ? "stroke-primary-text/26"
                      : "stroke-border-strong/80",
                )}
              />
            );
          })}

          {/* Las 7 estrellas de la semana */}
          {STARS.map(({ letter, x, y, below }, i) => {
            const d = week.days[i];
            const isFuture = d.day > now;
            const isSelected = d.day === selected;
            const isToday = d.day === now;
            const isLit = d.state === "met" || d.state === "extra";
            const isExtra = d.state === "extra";
            const pct = d.goal ? Math.min(1, d.seconds / (d.goal.minutes * 60)) : 0;
            const ringC = 2 * Math.PI * 9;

            return (
              <g key={d.day} transform={`translate(${x} ${y})`}>
                <g
                  className={cn("observatory-star-node outline-none", !isFuture && "cursor-pointer")}
                  data-interactive={!isFuture ? "true" : "false"}
                  role="button"
                  tabIndex={isFuture ? -1 : 0}
                  aria-disabled={isFuture || undefined}
                  aria-pressed={isSelected}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={`Estrella ${longDay(d.day)}: ${STATE_LABEL[d.state]}${d.seconds >= 60 ? `, ${duration(d.seconds)}` : ""}`}
                  onClick={() => {
                    if (!isFuture) onSelectDay(d.day);
                  }}
                  onKeyDown={(e) => {
                    if (!isFuture && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onSelectDay(d.day);
                    }
                  }}
                >
                  {/* Área táctil amplia */}
                  <circle r={22} fill="transparent" />

                  {/* Indicador circular solo para foco por teclado */}
                  <circle
                    r={23}
                    fill="none"
                    strokeWidth={1.5}
                    className="observatory-star-focus stroke-ring"
                  />

                  {/* Halo orbital en días extra */}
                  {isExtra && (
                    <circle
                      r={14}
                      fill="none"
                      strokeWidth={1}
                      strokeDasharray="2 3"
                      className="observatory-star-halo stroke-primary-text"
                    />
                  )}

                  {isLit ? (
                    <>
                      <circle
                        r={(isSelected ? 15 : isExtra ? 13 : 11) * 1.55}
                        fill="url(#observatory-star-glow)"
                        aria-hidden="true"
                      />
                      <path
                        d={spark(isSelected ? 15 : isExtra ? 13 : 11)}
                        fill="url(#observatory-star-fill)"
                        className="observatory-star-lit"
                      />
                    </>
                  ) : d.state === "open" || (d.state === "partial" && pct > 0) ? (
                    <>
                      <circle r={9} strokeWidth={2} className="fill-background stroke-border-strong" />
                      {pct > 0 && (
                        <circle
                          r={9}
                          fill="none"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          transform="rotate(-90)"
                          strokeDasharray={ringC.toFixed(1)}
                          strokeDashoffset={(ringC * (1 - pct)).toFixed(1)}
                          className="stroke-primary-text"
                        />
                      )}
                      <circle r={2.5} className="fill-primary-text" />
                    </>
                  ) : (
                    <circle
                      r={d.state === "free" ? 4.2 : 3.2}
                      strokeWidth={1.5}
                      className={cn(
                        "fill-background",
                        d.state === "free" ? "stroke-muted-foreground" : "stroke-subtle-foreground",
                      )}
                    />
                  )}

                  <text
                    y={below ? 31 : -24}
                    textAnchor="middle"
                    aria-hidden="true"
                    className={cn(
                      "type-caption",
                      isSelected || isToday ? "fill-foreground font-semibold" : "fill-muted-foreground",
                    )}
                  >
                    {isToday ? `${letter} · Hoy` : letter}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Franja editorial al pie: racha Ember + mensaje de semana */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-caption tabular-nums">
          <span
            className={cn(
              "inline-flex items-center gap-1 font-medium",
              streak.current > 0 ? "text-ember-text" : "text-muted-foreground",
            )}
          >
            <Flame
              className={cn("size-3.5 shrink-0", streak.current > 0 ? "text-ember-text" : "text-subtle-foreground")}
              aria-hidden="true"
            />
            {streak.current} {streak.current === 1 ? "semana" : "semanas"}
            {streak.best > streak.current
              ? ` · Récord ${streak.best}`
              : streak.current > 0
                ? " · Tu mejor racha"
                : ""}
          </span>

          <span aria-hidden="true" className="select-none text-subtle-foreground/50">
            ·
          </span>

          <span className="text-muted-foreground">
            {weekMessage(week, now, isCurrentWeek)}
            {isCurrentWeek &&
              week.target < goal.days &&
              ` Pusiste la meta con la semana empezada: esta vez son ${week.target} en lugar de ${goal.days}.`}
          </span>
        </div>

        <span className="type-caption text-subtle-foreground">
          {toast ? "Aviso en vivo activo" : "Aviso silenciado"}
        </span>
      </div>
    </div>
  );
}

/**
 * El Ocular del Día: un único instrumento Liquid Glass que fusiona el progreso del día elegido
 * (anillo compuesto Ember + Teal + overdrive) con las sesiones y el avance de campaña.
 */
function DayOcular({
  day,
  now,
  playtime,
  milestones,
  games,
  picks,
  completedHours,
  onFinish,
}: GamesProps & {
  day: Day;
  now: string;
  playtime: Playtime;
  milestones: CalendarMilestone[];
  onFinish?: (appid: number) => void;
}) {
  const played = playtime.played.filter((p) => p.day === day.day).sort((a, b) => b.seconds - a.seconds);
  const mainGame = resolveSlot(games, picks, "main");
  const secondaryGame = resolveSlot(games, picks, "secondary");

  const activeSlots = (["main", "secondary"] as const).flatMap((slot) => {
    const game = slot === "main" ? mainGame : secondaryGame;
    return game ? [{ slot, game, pick: picks?.find((p) => p.status === slot) }] : [];
  });

  const targetSec = day.goal ? day.goal.minutes * 60 : 0;
  const extraSec = targetSec > 0 ? Math.max(0, day.seconds - targetSec) : 0;

  // Desglose cromático del anillo: Principal (Ember), Secundario (Teal) y Otros previos (Cobalt)
  let mainSec = 0;
  let secSec = 0;
  let otherSec = 0;
  for (const p of played) {
    if (mainGame && p.appid === mainGame.appid) mainSec += p.seconds;
    else if (secondaryGame && p.appid === secondaryGame.appid) secSec += p.seconds;
    else otherSec += p.seconds;
  }

  const ringSize = 132;
  const ringCenter = ringSize / 2;
  const r = 52;
  const circ = 2 * Math.PI * r;
  const sumPlayed = Math.max(1, mainSec + secSec + otherSec);
  const fillRatio = targetSec > 0 ? Math.min(1, day.seconds / targetSec) : day.seconds > 0 ? 1 : 0;
  const isFullRing = fillRatio >= 0.999;

  const rawSegments = [
    { key: "main", sec: mainSec, className: "stroke-ember" },
    { key: "sec", sec: secSec, className: "stroke-teal" },
    { key: "other", sec: otherSec, className: "stroke-primary-text" },
  ].filter((s) => s.sec > 0);

  const hasMultiple = rawSegments.length > 1;
  const segGap = hasMultiple ? 3 : 0;
  const segments: { key: string; className: string; length: number; offset: number }[] = [];
  let cursor = 0;
  for (let i = 0; i < rawSegments.length; i++) {
    const seg = rawSegments[i];
    const rawLen = circ * fillRatio * (seg.sec / sumPlayed);
    const padStart = hasMultiple && (isFullRing || i > 0) ? segGap / 2 : 0;
    const padEnd = hasMultiple && (isFullRing || i < rawSegments.length - 1) ? segGap / 2 : 0;
    segments.push({
      key: seg.key,
      className: seg.className,
      length: Math.max(1.5, rawLen - padStart - padEnd),
      offset: cursor + padStart,
    });
    cursor += rawLen;
  }

  const rOut = 61;
  const circOut = 2 * Math.PI * rOut;
  const overFrac = targetSec > 0 ? Math.min(1, extraSec / targetSec) : 0;
  const overLen = Math.max(circOut * 0.02, circOut * overFrac);

  const isToday = day.day === now;
  const dateHeading = isToday
    ? `Hoy, ${dateOf(day.day).toLocaleDateString("es", { day: "numeric", month: "long" })}`
    : longDay(day.day);

  const nameOf = (appid: number) => games.find((g) => g.appid === appid)?.name ?? `App ${appid}`;
  const goalOf = (appid: number) => picks?.find((p) => p.appid === appid)?.goal_hours ?? completedHours;

  return (
    <Card
      variant="glass"
      className="justify-between gap-4 px-5 py-5"
      role="region"
      aria-label="Día elegido"
      aria-live="polite"
    >
      {/* Cabecera de estado y fecha */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 type-eyebrow text-muted-foreground">
            <StateIcon state={day.state} />
            <span className={cn((day.state === "met" || day.state === "extra" || day.state === "open") && "text-primary-text")}>
              {STATE_LABEL[day.state]}
            </span>
          </p>
          <h3 className="mt-0.5 truncate type-heading text-foreground first-letter:uppercase">{dateHeading}</h3>
        </div>
        {extraSec >= 60 && (
          <span className="shrink-0 rounded-4xl bg-primary/15 px-2.5 py-0.5 type-caption font-medium text-primary-text tabular-nums">
            +{duration(extraSec)} extra
          </span>
        )}
      </div>

      {/* Anillo radial compuesto (Ember + Teal + Cobalt) */}
      <div className="flex items-center gap-4">
        <div className="relative flex size-32 shrink-0 items-center justify-center">
          <svg
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            aria-hidden="true"
            className="size-full -rotate-90 overflow-visible"
          >
            <circle
              cx={ringCenter}
              cy={ringCenter}
              r={r}
              fill="none"
              strokeWidth="7"
              className="stroke-foreground/10"
            />
            {extraSec >= 60 && (
              <circle
                cx={ringCenter}
                cy={ringCenter}
                r={rOut}
                fill="none"
                strokeWidth="2.5"
                strokeLinecap={overFrac >= 0.999 ? "butt" : "round"}
                strokeDasharray={`${overLen.toFixed(1)} ${circOut.toFixed(1)}`}
                className="observatory-ring-arc stroke-primary-text/85"
              />
            )}
            {segments.map((seg) => (
              <circle
                key={seg.key}
                cx={ringCenter}
                cy={ringCenter}
                r={r}
                fill="none"
                strokeWidth="7"
                strokeLinecap={!hasMultiple && !isFullRing ? "round" : "butt"}
                strokeDasharray={`${seg.length.toFixed(1)} ${circ.toFixed(1)}`}
                strokeDashoffset={(-seg.offset).toFixed(1)}
                className={cn("observatory-ring-arc", seg.className)}
              />
            ))}
            {targetSec > 0 && !isFullRing && (
              <line
                x1={ringCenter + r - 3.5}
                y1={ringCenter}
                x2={ringCenter + r + 3.5}
                y2={ringCenter}
                strokeWidth="1.75"
                strokeLinecap="round"
                className="stroke-foreground/35"
              />
            )}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-4 text-center tabular-nums">
            <span className="type-subhead font-semibold leading-tight text-foreground">{duration(day.seconds)}</span>
            <span className="type-caption leading-tight text-muted-foreground">
              {day.goal ? `de ${duration(targetSec)}` : "jugado"}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <p className="type-caption text-muted-foreground">
            {day.seconds === 0
              ? day.state === "free"
                ? "Semana ya cumplida: día libre sin presión."
                : day.goal
                  ? "No jugaste a tu principal ni a tu secundario."
                  : "No hay sesiones registradas ese día."
              : targetSec > 0 && day.seconds >= targetSec
                ? extraSec >= 60
                  ? `Meta diaria superada en ${duration(extraSec)}.`
                  : "Meta diaria alcanzada."
                : targetSec > 0
                  ? `Faltan ${duration(targetSec - day.seconds)} para cumplir el día.`
                  : "Tiempo registrado sin meta diaria activa."}
          </p>

          {(mainSec >= 60 || secSec >= 60) && (
            <div className="flex flex-wrap gap-1.5 tabular-nums">
              {mainSec >= 60 && (
                <span className="inline-flex items-center gap-1.5 rounded-4xl bg-ember-soft px-2 py-0.5 type-caption text-ember-text">
                  <span className="size-1.5 rounded-4xl bg-ember" aria-hidden="true" />
                  {duration(mainSec)}
                </span>
              )}
              {secSec >= 60 && (
                <span className="inline-flex items-center gap-1.5 rounded-4xl bg-teal-soft px-2 py-0.5 type-caption text-teal-text">
                  <span className="size-1.5 rounded-4xl bg-teal" aria-hidden="true" />
                  {duration(secSec)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hitos del día (empezado, 100 %, terminado) */}
      {milestones.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="type-eyebrow text-subtle-foreground">Hitos del día</p>
            <span className="type-caption text-subtle-foreground tabular-nums">
              {milestones.length === 1 ? "1 evento" : `${milestones.length} eventos`}
            </span>
          </div>
          <ul aria-label="Hitos de ese día" className="flex flex-col gap-1.5">
            {milestones.map((m, idx) => (
              <li
                key={`${m.day}-${m.kind}-${m.gameName}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card/50 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <MilestoneIcon kind={m.kind} />
                  <span className="truncate type-label text-foreground">{m.gameName}</span>
                </div>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-4xl border px-2 py-0.5 text-[11px] font-medium leading-none",
                    MILESTONE_META[m.kind].badgeClass,
                  )}
                >
                  <MilestoneMark kind={m.kind} className="size-[5px]" />
                  {MILESTONE_META[m.kind].label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Sesiones de ese día + avance de campaña */}
      <div className="space-y-2.5 border-t border-border pt-3.5">
        <p className="type-eyebrow text-subtle-foreground">
          {played.length > 0 ? "Sesiones y avance" : "Pulso de campaña"}
        </p>

        {played.length > 0 ? (
          <ul aria-label="Juegos de ese día" className="flex flex-col gap-3">
            {played.map((p) => {
              const slot =
                mainGame && p.appid === mainGame.appid
                  ? "main"
                  : secondaryGame && p.appid === secondaryGame.appid
                    ? "secondary"
                    : undefined;
              const game = games.find((g) => g.appid === p.appid);
              const pick = picks?.find((x) => x.appid === p.appid);
              const goalHours = game ? progressOf(game, pick, completedHours).goalHours : goalOf(p.appid);
              const minutes = game ? progressOf(game, pick, completedHours).minutes : 0;
              const { percent } = goalProgress(minutes, goalHours);
              const left = goalHours * 60 - minutes;
              const canFinish = Boolean(slot && left <= 0 && onFinish && (!pick?.replay || hasRun(pick)));

              return (
                <li key={p.appid} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {slot && (
                        <Badge variant={slot === "main" ? "ember" : "teal"}>
                          {slot === "main" ? "Principal" : "Secundario"}
                        </Badge>
                      )}
                      <span className="truncate type-label text-foreground">{nameOf(p.appid)}</span>
                    </div>
                    {game && (
                      <span
                        className={cn(
                          "shrink-0 type-label font-semibold tabular-nums",
                          slot === "main" ? "text-ember-text" : slot === "secondary" ? "text-teal-text" : "text-primary-text",
                        )}
                      >
                        {percent} %
                      </span>
                    )}
                  </div>

                  {game && (
                    <GoalTrack
                      minutes={minutes}
                      goalHours={goalHours}
                      className={slot === "main" ? "bg-ember" : slot === "secondary" ? "bg-teal" : "bg-primary"}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 type-caption text-muted-foreground tabular-nums">
                    <span>
                      {duration(p.seconds)} · +{gain(p.seconds, goalHours)} %
                    </span>
                    {game &&
                      (left > 0 ? (
                        <span>
                          {hours(minutes)} de {num(goalHours)} h{hasRun(pick) && " en esta vuelta"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <Trophy className="size-3.5 shrink-0 text-ember-text" aria-hidden="true" />
                          {left < 0 ? `Meta cumplida · +${hours(-left)}` : "Meta cumplida"}
                          {canFinish && (
                            <Button variant="outline" size="xs" onClick={() => onFinish!(p.appid)}>
                              ¿Lo terminaste?
                            </Button>
                          )}
                        </span>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : activeSlots.length > 0 ? (
          <ul aria-label="Progreso de tus juegos" className="flex flex-col gap-2">
            {activeSlots.map(({ slot, game, pick }) => {
              const { minutes, goalHours } = progressOf(game, pick, completedHours);
              const { percent } = goalProgress(minutes, goalHours);
              const left = goalHours * 60 - minutes;
              const main = slot === "main";
              const canFinish = Boolean(left <= 0 && onFinish && (!pick?.replay || hasRun(pick)));
              return (
                <li
                  key={slot}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card/50 px-3 py-2 type-caption tabular-nums"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={cn("size-1.5 shrink-0 rounded-4xl", main ? "bg-ember" : "bg-teal")} aria-hidden="true" />
                    <span className="truncate text-foreground">{game.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={cn("font-semibold", main ? "text-ember-text" : "text-teal-text")}>{percent} %</span>
                    {canFinish && (
                      <Button variant="outline" size="xs" onClick={() => onFinish!(game.appid)}>
                        ¿Lo terminaste?
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="type-caption text-subtle-foreground">Sin juegos activos en este momento.</p>
        )}
      </div>
    </Card>
  );
}

/**
 * Carta Estelar del Mes: matriz limpia por semanas con nodos astronómicos que escalan
 * según las horas jugadas, enlaces Cobalt entre días cumplidos e hilo vertical Ember de racha.
 */
function StarfieldMonth({
  playtime,
  milestonesByDay,
  now,
  month,
  selected,
  demoMode,
  onToggleDemo,
  onChangeMonth,
  onSelectDay,
}: {
  playtime: Playtime;
  milestonesByDay: Map<string, CalendarMilestone[]>;
  now: string;
  month: string;
  selected: string;
  demoMode: boolean;
  onToggleDemo?: () => void;
  onChangeMonth: (nextMonth: string) => void;
  onSelectDay: (day: string) => void;
}) {
  const [activeFilter, setActiveFilter] = useState<MilestoneKind | null>(null);
  const first = `${month}-01`;
  const weeks: { monday: string; week: Week }[] = [];
  for (let monday = mondayOf(first); monthOf(monday) <= month; monday = addDays(monday, 7)) {
    weeks.push({ monday, week: weekOf(playtime, monday, now) });
  }
  const title = dateOf(first).toLocaleDateString("es", { month: "long", year: "numeric" });
  const since = [playtime.goals[0]?.day ?? now, ...playtime.played.map((p) => p.day)].reduce((a, b) => (a < b ? a : b));
  const activeMonday = mondayOf(selected);

  // Conteo mensual por tipo de hito para la barra interactiva de filtros.
  const monthCounts: Record<MilestoneKind, number> = { started: 0, hundred: 0, finished: 0 };
  for (const [day, list] of milestonesByDay) {
    if (monthOf(day) !== month) continue;
    for (const m of list) monthCounts[m.kind] += 1;
  }

  return (
    <Card variant="glass" className="gap-3.5 px-5 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h3 className="type-heading text-foreground first-letter:uppercase">{title}</h3>
          <span className="type-caption text-subtle-foreground">Brillo y tamaño según tiempo jugado</span>
        </div>

        <div className="flex items-center gap-4">
          <ul aria-label="Qué significa cada marca" className="hidden items-center gap-3 type-caption text-muted-foreground sm:flex">
            <li className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="text-primary-text">
                ✦
              </span>
              Cumplido
            </li>
            <li className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="text-subtle-foreground">
                ○
              </span>
              Libre
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-2.5 w-0.5 rounded-4xl bg-ember" />
              Racha
            </li>
          </ul>

          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Mes anterior"
              disabled={month <= monthOf(since)}
              onClick={() => onChangeMonth(monthOf(addDays(first, -1)))}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Mes siguiente"
              disabled={month >= monthOf(now)}
              onClick={() => onChangeMonth(monthOf(addDays(first, 31)))}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </div>

      {/* Barra interactiva de hitos (leyenda + filtro) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border/70 py-2">
        <div role="group" aria-label="Filtrar calendario por hito" className="flex flex-wrap items-center gap-1.5">
          {MILESTONE_ORDER.map((kind) => {
            const meta = MILESTONE_META[kind];
            const isActive = activeFilter === kind;
            const count = monthCounts[kind];
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveFilter(isActive ? null : kind)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-4xl border px-2.5 py-1 type-caption transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                  isActive
                    ? meta.activeFilterClass
                    : "border-border/80 bg-card/40 text-muted-foreground hover:border-border-strong hover:text-foreground",
                )}
              >
                <MilestoneMark kind={kind} className="size-[7px]" />
                <span>{meta.label}</span>
                {count > 0 && (
                  <span
                    className={cn(
                      "rounded-4xl px-1 text-[11px] font-medium tabular-nums",
                      isActive ? "bg-background/30" : "text-subtle-foreground",
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
          {activeFilter && (
            <button
              type="button"
              onClick={() => setActiveFilter(null)}
              className="px-1.5 py-0.5 type-caption text-subtle-foreground transition-colors hover:text-foreground"
            >
              Ver todo
            </button>
          )}
        </div>

        {onToggleDemo && (
          <button
            type="button"
            aria-pressed={demoMode}
            onClick={onToggleDemo}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-4xl border px-2.5 py-1 type-caption transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
              demoMode
                ? "border-primary-text/35 bg-primary/12 text-primary-text"
                : "border-border/80 bg-transparent text-subtle-foreground hover:text-foreground",
            )}
          >
            <Sparkles className="size-3" aria-hidden="true" />
            Datos de prueba
          </button>
        )}
      </div>

      {/* Cabecera de días */}
      <div className="grid grid-cols-[repeat(7,minmax(0,1fr))_4.25rem] items-center gap-1 text-center type-caption text-subtle-foreground">
        {WEEKDAYS.map((name) => (
          <span key={name} aria-hidden="true">
            {name}
          </span>
        ))}
        <span aria-hidden="true" className="pr-2 text-right">
          Semana
        </span>
      </div>

      {/* Filas estelares por semana */}
      <div className="flex flex-col gap-1">
        {weeks.map(({ monday, week }, idx) => {
          const isActiveWeek = monday === activeMonday;
          const prevMet = idx > 0 && weeks[idx - 1].week.state === "met";
          const nextMet = idx < weeks.length - 1 && weeks[idx + 1].week.state === "met";
          const inStreak = week.state === "met" && (prevMet || nextMet);

          return (
            <div
              key={monday}
              className={cn(
                "relative grid grid-cols-[repeat(7,minmax(0,1fr))_4.25rem] items-center gap-1 rounded-xl py-0.5 transition-colors duration-120",
                isActiveWeek && "bg-primary/10 ring-1 ring-primary-text/20",
              )}
            >
              {week.days.map((d, di) => {
                const dayEvents = milestonesByDay.get(d.day) ?? [];
                // Máximo 3 marcas por celda (deduplicadas por tipo en orden fijo).
                const presentKinds = MILESTONE_ORDER.filter((k) => dayEvents.some((e) => e.kind === k));
                const visibleKinds = activeFilter ? presentKinds.filter((k) => k === activeFilter) : presentKinds;
                const dimmedByFilter = Boolean(activeFilter && visibleKinds.length === 0);

                const milestoneSummary =
                  dayEvents.length > 0
                    ? `, ${dayEvents.length === 1 ? "1 hito" : `${dayEvents.length} hitos`}`
                    : "";
                const label = `${longDay(d.day)}: ${STATE_LABEL[d.state]}${d.seconds >= 60 ? `, ${duration(d.seconds)}` : ""}${milestoneSummary}`;
                const isLit = d.state === "met" || d.state === "extra";
                const nextLit =
                  di < 6 && (week.days[di + 1].state === "met" || week.days[di + 1].state === "extra");
                const targetSec = d.goal ? d.goal.minutes * 60 : 3600;
                const intensity = Math.min(1.4, d.seconds / targetSec);
                const starRadius = isLit ? 6.2 + intensity * 2.4 : 0;

                const dayButton = (
                  <button
                    key={d.day}
                    type="button"
                    aria-label={label}
                    aria-pressed={d.day === selected}
                    aria-current={d.day === now ? "date" : undefined}
                    disabled={d.day > now}
                    onClick={() => onSelectDay(d.day)}
                    className={cn(
                      "relative flex h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-lg border border-transparent transition-[color,background-color,border-color,opacity] duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65 enabled:hover:bg-accent/60",
                      d.day === now && "border-border-strong",
                      d.day === selected && "border-primary-text",
                      monthOf(d.day) !== month && "opacity-40",
                      dimmedByFilter && "opacity-30",
                    )}
                  >
                    {isLit && nextLit && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-[15px] left-1/2 h-[1.5px] w-full bg-primary-text/40"
                      />
                    )}

                    <span className="relative z-10 flex h-5 items-center justify-center" aria-hidden="true">
                      {isLit ? (
                        <svg viewBox="-12 -12 24 24" className="size-5 overflow-visible">
                          {intensity > 1.1 && <circle r={8.5} className="fill-primary-text/15" />}
                          <path d={spark(starRadius)} className="fill-primary-text" />
                        </svg>
                      ) : (
                        <span
                          className={cn(
                            "inline-block rounded-4xl border",
                            d.seconds >= 60
                              ? "size-1.5 border-primary-text/70 bg-primary-text/60"
                              : d.state === "free"
                                ? "size-1.5 border-muted-foreground/70 bg-transparent"
                                : "size-1 border-subtle-foreground/60 bg-transparent",
                            d.day > now && "opacity-40",
                          )}
                        />
                      )}
                    </span>

                    <span
                      className={cn(
                        "type-caption tabular-nums leading-none",
                        d.day === selected ? "font-semibold text-foreground" : d.day > now ? "text-subtle-foreground" : "text-muted-foreground",
                      )}
                    >
                      {dateOf(d.day).getDate()}
                    </span>

                    {/* Micro-fila reservada para hitos (máximo 3 marcas, nunca desborda) */}
                    <span className="flex h-2 items-center justify-center gap-1" aria-hidden="true">
                      {visibleKinds.map((kind) => (
                        <MilestoneMark key={kind} kind={kind} />
                      ))}
                    </span>
                  </button>
                );

                if (dayEvents.length === 0 || d.day > now) return dayButton;

                const tooltipEvents = activeFilter ? dayEvents.filter((e) => e.kind === activeFilter) : dayEvents;
                if (tooltipEvents.length === 0) return dayButton;

                return (
                  <Tooltip key={d.day}>
                    <TooltipTrigger render={dayButton} />
                    <TooltipContent side="top" className="flex-col items-start gap-1 py-1.5">
                      {tooltipEvents.slice(0, 4).map((ev, evIdx) => (
                        <div key={`${ev.kind}-${ev.gameName}-${evIdx}`} className="flex items-center gap-1.5 whitespace-nowrap">
                          <MilestoneMark kind={ev.kind} className="size-[7px]" />
                          <span className={cn("font-medium", MILESTONE_META[ev.kind].textClass)}>
                            {MILESTONE_META[ev.kind].verb}
                          </span>
                          <span className="max-w-[11rem] truncate text-popover-foreground">{ev.gameName}</span>
                        </div>
                      ))}
                      {tooltipEvents.length > 4 && (
                        <span className="text-[11px] text-muted-foreground">+{tooltipEvents.length - 4} más en el Ocular</span>
                      )}
                    </TooltipContent>
                  </Tooltip>
                );
              })}

              {/* Cierre de semana + hilo vertical Ember de racha */}
              <div
                className={cn(
                  "relative flex h-[3.25rem] items-center justify-end gap-1 pr-2.5 type-caption tabular-nums",
                  week.state === "met" ? "font-medium text-primary-text" : "text-subtle-foreground",
                )}
              >
                {week.state !== "none" && monday <= now && (
                  <>
                    <span className="sr-only">
                      Semana {week.state === "met" ? "cumplida" : week.state === "open" ? "en curso" : "sin cumplir"}:
                    </span>
                    {week.met}/{week.target}
                    {week.state === "met" && <Check className="size-3.5" aria-hidden="true" />}
                  </>
                )}

                {inStreak ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute right-0.5 w-[2.5px] rounded-4xl bg-ember",
                      prevMet ? "-top-1.5" : "top-1/2",
                      nextMet ? "-bottom-1.5" : "bottom-1/2",
                    )}
                  />
                ) : (
                  week.state === "met" && (
                    <span aria-hidden="true" className="absolute right-0.5 size-1.5 rounded-4xl bg-ember" />
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

type GoalPanelProps = GamesProps & {
  /** `null`: todavía no se une al servidor. `undefined`: cargando. */
  playtime: Playtime | null | undefined;
  /** Hitos extra que se suman a los de verdad. */
  milestones?: CalendarMilestone[];
  error?: string;
  onChange?: (next: Playtime | null) => void;
  onOpenUsers?: () => void;
  onFinish?: (appid: number) => void;
};

/**
 * Pestaña Meta del Perfil («El Observatorio»): la semana como Osa Mayor, el Ocular del Día
 * y la Carta Estelar del Mes, tenga o no una meta diaria.
 */
export function GoalPanel({
  games,
  picks,
  completedHours,
  playtime,
  milestones,
  error,
  onChange,
  onOpenUsers,
  onFinish,
}: GoalPanelProps) {
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState(goalToastEnabled);
  const [demoMode, setDemoMode] = useState(false);
  const now = today();
  const [selected, setSelected] = useState(now);
  const [month, setMonth] = useState(monthOf(now));

  const alert = error && (
    <p role="alert" className="type-caption text-destructive-text">
      {error}
    </p>
  );

  if (playtime === null) {
    return (
      <Card variant="glass" className="items-center justify-between gap-4 px-6 py-7 sm:flex-row">
        <div className="flex items-center gap-3.5">
          <Users className="size-4.5 shrink-0 text-primary-text" aria-hidden="true" />
          <p className="type-body text-muted-foreground">Únete en Usuarios para ponerte una meta de juego.</p>
        </div>
        {onOpenUsers && (
          <Button variant="outline" size="sm" onClick={onOpenUsers} className="shrink-0">
            Ir a Usuarios
          </Button>
        )}
      </Card>
    );
  }
  if (!playtime) return alert || <p className="type-body text-muted-foreground">Cargando tu meta…</p>;

  const goal = goalOn(playtime.goals, now);
  const activeMonday = mondayOf(selected);
  const activeWeek = weekOf(playtime, activeMonday, now);
  const selectedDay = activeWeek.days.find((d) => d.day === selected) ?? activeWeek.days[0];
  const streak = goalStreak(playtime, now);
  const hasHistory = playtime.goals.length > 0 || playtime.played.length > 0;
  const hasActiveGames = Boolean(resolveSlot(games, picks, "main") || resolveSlot(games, picks, "secondary"));

  const allMilestones = [
    ...collectRealMilestones(games, picks, playtime.hundred),
    ...(milestones ?? []),
    ...(import.meta.env.DEV && demoMode ? buildDemoMilestones(now, games) : []),
  ];
  const milestonesByDay = new Map<string, CalendarMilestone[]>();
  const seenMilestone = new Set<string>();
  for (const m of allMilestones) {
    const key = `${m.day}|${m.kind}|${m.gameName}`;
    if (seenMilestone.has(key)) continue;
    seenMilestone.add(key);
    const list = milestonesByDay.get(m.day) ?? [];
    list.push(m);
    milestonesByDay.set(m.day, list);
  }
  for (const list of milestonesByDay.values()) {
    list.sort((a, b) => MILESTONE_ORDER.indexOf(a.kind) - MILESTONE_ORDER.indexOf(b.kind));
  }
  const selectedMilestones = milestonesByDay.get(selected) ?? [];

  const handleSelectDay = (day: string) => {
    setSelected(day);
    setMonth(monthOf(day));
  };

  const handleBackToToday = () => {
    setSelected(now);
    setMonth(monthOf(now));
  };

  const handleToggleToast = () => {
    const next = !toast;
    setToast(next);
    setGoalToast(next);
  };

  return (
    <div className="flex flex-col gap-5">
      {alert}

      {goal ? (
        <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-[minmax(0,1.42fr)_minmax(310px,0.98fr)]">
          <WeekConstellation
            week={activeWeek}
            monday={activeMonday}
            now={now}
            selected={selected}
            goal={goal}
            streak={streak}
            toast={toast}
            onSelectDay={handleSelectDay}
            onBackToToday={handleBackToToday}
            onEditGoal={() => setEditing(true)}
            onToggleToast={handleToggleToast}
          />
          <DayOcular
            day={selectedDay}
            now={now}
            playtime={playtime}
            milestones={selectedMilestones}
            games={games}
            picks={picks}
            completedHours={completedHours}
            onFinish={onFinish}
          />
        </section>
      ) : hasHistory || hasActiveGames ? (
        <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-[minmax(0,1.42fr)_minmax(310px,0.98fr)]">
          <Card variant="glass" className="justify-center gap-4 px-6 py-7">
            <div className="flex items-start gap-3.5">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-4xl bg-primary/15 text-primary-text">
                <Target className="size-4.5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h3 className="type-heading text-foreground">Enciende tu constelación semanal</h3>
                <p className="type-body text-muted-foreground">
                  Elige cuánto quieres jugar al día y cuántos días a la semana. Cuentan tu principal y tu secundario.
                </p>
              </div>
            </div>
            <div>
              <Button size="sm" onClick={() => setEditing(true)}>
                Poner una meta
              </Button>
            </div>
          </Card>

          <DayOcular
            day={selectedDay}
            now={now}
            playtime={playtime}
            milestones={selectedMilestones}
            games={games}
            picks={picks}
            completedHours={completedHours}
            onFinish={onFinish}
          />
        </section>
      ) : (
        <Card variant="glass" className="items-center justify-between gap-4 px-6 py-7 sm:flex-row">
          <div className="flex items-center gap-3.5">
            <Target className="size-4.5 shrink-0 text-primary-text" aria-hidden="true" />
            <p className="type-body text-muted-foreground">
              Elige cuánto quieres jugar al día y cuántos días a la semana. Cuentan tu principal y tu secundario.
            </p>
          </div>
          <Button size="sm" onClick={() => setEditing(true)} className="shrink-0">
            Poner una meta
          </Button>
        </Card>
      )}

      {hasHistory && (
        <StarfieldMonth
          playtime={playtime}
          milestonesByDay={milestonesByDay}
          now={now}
          month={month}
          selected={selected}
          demoMode={demoMode}
          onToggleDemo={import.meta.env.DEV && !milestones ? () => setDemoMode((v) => !v) : undefined}
          onChangeMonth={setMonth}
          onSelectDay={handleSelectDay}
        />
      )}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <GoalForm
            goal={goal}
            onSaved={(next) => {
              onChange?.(next);
              setEditing(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

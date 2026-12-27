import { type FormEvent, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, ChevronLeft, ChevronRight, Coffee, Flame, Minus, Plus, Target, Trophy, Users } from "lucide-react";
import { cn } from "cn";
import { GoalTrack } from "@/components/goal-track";
import { SwitchInput } from "@/components/switch-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { goalProgress, hasRun, type Pick, progressOf, resolveSlot } from "@/lib/picks";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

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

/** Hasta dónde llegó ese día hacia su meta. */
function GoalBar({ day, className }: { day: Day; className?: string }) {
  const percent = day.goal ? Math.min(100, (day.seconds / (day.goal.minutes * 60)) * 100) : 0;
  return (
    <span aria-hidden="true" className={cn("block h-1.5 w-full overflow-hidden rounded-4xl bg-foreground/10", className)}>
      <span className="block h-full rounded-4xl bg-primary" style={{ width: `${percent}%` }} />
    </span>
  );
}

function weekMessage(week: Week, now: string) {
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
  const valid = Number.isInteger(total) && Number(hours) >= 0 && Number(minutes) >= 0 && total > 0 && total <= 1440;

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
            type="number"
            min={0}
            max={24}
            aria-label="Horas al día"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className={input}
          />
          h
          <input
            type="number"
            min={0}
            max={59}
            aria-label="Minutos al día"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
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

const monthOf = (day: string) => day.slice(0, 7);
const longDay = (day: string) => dateOf(day).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });

type GamesProps = { games: Game[]; picks: Pick[] | null | undefined; completedHours: number };

/** Cuánto de la meta del juego avanzó con lo que jugó, en %. */
const gain = (seconds: number, goalHours: number) => num(seconds / 36 / goalHours);

/** Cuánto llevan el principal y el secundario de su meta de horas, y cuánto avanzaron hoy. Pasarla no los termina: el número sigue subiendo. */
function GameProgress({
  games,
  picks,
  completedHours,
  playtime,
  now,
  onFinish,
}: GamesProps & { playtime: Playtime; now: string; onFinish?: (appid: number) => void }) {
  const rows = (["main", "secondary"] as const).flatMap((slot) => {
    const game = resolveSlot(games, picks, slot);
    return game ? [{ slot, game, pick: picks?.find((p) => p.status === slot) }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <Card variant="glass" className="gap-4 px-6 py-5">
      <h3 className="type-eyebrow text-muted-foreground">Progreso de tus juegos</h3>
      <ul aria-label="Progreso de tus juegos" className="flex flex-col gap-4">
        {rows.map(({ slot, game, pick }) => {
          const { minutes, goalHours } = progressOf(game, pick, completedHours);
          const { percent } = goalProgress(minutes, goalHours);
          const left = goalHours * 60 - minutes;
          const seconds = playtime.played.find((p) => p.day === now && p.appid === game.appid)?.seconds ?? 0;
          const main = slot === "main";
          return (
            <li key={slot} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge variant={main ? "ember" : "teal"}>{main ? "Principal" : "Secundario"}</Badge>
                  <span className="truncate type-label text-foreground">{game.name}</span>
                </div>
                <span className={cn("shrink-0 type-title tabular-nums", main ? "text-ember-text" : "text-teal-text")}>{percent} %</span>
              </div>
              <GoalTrack minutes={minutes} goalHours={goalHours} className={main ? "bg-ember" : "bg-teal"} />
              <div className="flex min-h-6 items-center justify-between gap-3 type-caption text-muted-foreground tabular-nums">
                <span>
                  {hours(minutes)} de {num(goalHours)} h{hasRun(pick) && " en esta vuelta"}
                  {seconds >= 60 && (
                    <span className="text-foreground">
                      {" "}
                      · Hoy +{duration(seconds)} (+{gain(seconds, goalHours)} %)
                    </span>
                  )}
                </span>
                {left > 0 ? (
                  <span>Faltan {hours(left)}</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="size-3.5 shrink-0 text-ember-text" aria-hidden="true" />
                    {left < 0 ? `Meta cumplida · +${hours(-left)}` : "Meta cumplida"}
                    {/* Uno que rejuega sin una vuelta con meta ya está terminado: no se vuelve a calificar. */}
                    {onFinish && (!pick?.replay || hasRun(pick)) && (
                      <Button variant="outline" size="xs" onClick={() => onFinish(game.appid)}>
                        ¿Lo terminaste?
                      </Button>
                    )}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Un mes con cada día y cómo quedó cada semana; al elegir un día dice cuánto se jugó a cada juego y cuánto avanzó. */
function GoalCalendar({ playtime, games, picks, completedHours, now }: GamesProps & { playtime: Playtime; now: string }) {
  const [month, setMonth] = useState(monthOf(now));
  const [selected, setSelected] = useState(now);

  const first = `${month}-01`;
  const weeks: { monday: string; week: Week }[] = [];
  for (let monday = mondayOf(first); monthOf(monday) <= month; monday = addDays(monday, 7)) {
    weeks.push({ monday, week: weekOf(playtime, monday, now) });
  }
  const title = dateOf(first).toLocaleDateString("es", { month: "long", year: "numeric" });

  const day = weekOf(playtime, mondayOf(selected), now).days.find((d) => d.day === selected)!;
  const played = playtime.played.filter((p) => p.day === selected).sort((a, b) => b.seconds - a.seconds);
  const nameOf = (appid: number) => games.find((g) => g.appid === appid)?.name ?? `App ${appid}`;
  // El primer día con algo que mostrar: la primera meta o lo primero que jugó, que pudo ser sin meta.
  const since = [playtime.goals[0]?.day ?? now, ...playtime.played.map((p) => p.day)].reduce((a, b) => (a < b ? a : b));
  const goalOf = (appid: number) => picks?.find((p) => p.appid === appid)?.goal_hours ?? completedHours;

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_15rem]">
      <Card variant="glass" className="gap-3 px-5 py-4">
        <div className="flex items-center justify-between">
          <h3 className="type-heading text-foreground first-letter:uppercase">{title}</h3>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Mes anterior"
              disabled={month <= monthOf(since)}
              onClick={() => setMonth(monthOf(addDays(first, -1)))}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Mes siguiente"
              disabled={month >= monthOf(now)}
              onClick={() => setMonth(monthOf(addDays(first, 31)))}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-[repeat(7,minmax(0,1fr))_3.5rem] gap-1">
          {[...WEEKDAYS, "Semana"].map((name) => (
            <span key={name} aria-hidden="true" className="pb-0.5 text-center type-caption text-subtle-foreground">
              {name}
            </span>
          ))}
          {weeks.map(({ monday, week }) => [
            ...week.days.map((d) => {
              const label = `${longDay(d.day)}: ${STATE_LABEL[d.state]}${d.seconds >= 60 ? `, ${duration(d.seconds)}` : ""}`;
              return (
                <button
                  key={d.day}
                  type="button"
                  aria-label={label}
                  aria-pressed={d.day === selected}
                  aria-current={d.day === now ? "date" : undefined}
                  disabled={d.day > now}
                  onClick={() => setSelected(d.day)}
                  className={cn(
                    "flex h-14 flex-col justify-between rounded-lg border border-transparent p-1.5 text-left transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65 enabled:hover:bg-accent/65",
                    (d.state === "met" || d.state === "extra") && "bg-primary/15",
                    d.day === now && "border-border-strong",
                    d.day === selected && "border-primary-text",
                    monthOf(d.day) !== month && "opacity-45",
                  )}
                >
                  <span className="flex items-center justify-between">
                    <span className={cn("type-caption tabular-nums", d.day > now ? "text-subtle-foreground" : "text-foreground")}>
                      {dateOf(d.day).getDate()}
                    </span>
                    <StateIcon state={d.state} />
                  </span>
                  {d.goal && d.day <= now && <GoalBar day={d} className="h-1" />}
                  {!d.goal && d.seconds >= 60 && (
                    <span className="truncate type-caption text-muted-foreground tabular-nums">{duration(d.seconds)}</span>
                  )}
                </button>
              );
            }),
            <span
              key={`${monday}-semana`}
              className={cn(
                "flex h-14 items-center justify-center gap-1 type-caption tabular-nums",
                week.state === "met" ? "text-primary-text" : "text-subtle-foreground",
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
            </span>,
          ])}
        </div>

        <ul aria-label="Qué significa cada marca" className="flex flex-wrap gap-x-3.5 gap-y-1 type-caption text-muted-foreground">
          {(
            [
              ["met", "Cumplido"],
              ["extra", "Extra"],
              ["partial", "Sin cumplir"],
              ["free", "Libre, con la semana ya cumplida"],
            ] as const
          ).map(([state, text]) => (
            <li key={state} className="inline-flex items-center gap-1">
              <StateIcon state={state} />
              {text}
            </li>
          ))}
        </ul>
      </Card>

      <Card variant="glass" className="gap-3 px-5 py-4" role="region" aria-label="Día elegido" aria-live="polite">
        <div>
          <p className="type-eyebrow text-muted-foreground">{STATE_LABEL[day.state]}</p>
          <h3 className="type-heading text-foreground first-letter:uppercase">{longDay(selected)}</h3>
        </div>
        <p className="type-caption text-muted-foreground tabular-nums">
          <span className="type-title text-foreground">{duration(day.seconds)}</span>
          {day.goal && ` de ${duration(day.goal.minutes * 60)}`}
        </p>
        {played.length > 0 ? (
          <ul aria-label="Juegos de ese día" className="flex flex-col gap-2">
            {played.map((p) => (
              <li key={p.appid} className="flex flex-col type-label">
                <span className="truncate text-foreground">{nameOf(p.appid)}</span>
                <span className="type-caption text-muted-foreground tabular-nums">
                  {duration(p.seconds)} · +{gain(p.seconds, goalOf(p.appid))} %
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="type-caption text-subtle-foreground">
            {day.goal ? "No jugaste a tu principal ni a tu secundario." : "No hay nada registrado ese día."}
          </p>
        )}
      </Card>
    </div>
  );
}

type GoalPanelProps = GamesProps & {
  /** `null`: todavía no se une al servidor. `undefined`: cargando. */
  playtime: Playtime | null | undefined;
  error?: string;
  onChange?: (next: Playtime | null) => void;
  onOpenUsers?: () => void;
  onFinish?: (appid: number) => void;
};

/**
 * Pestaña Meta del Perfil: cuánto quiere jugar al día y cuántos días a la semana, cómo van sus juegos y un calendario con lo que
 * jugó, tenga o no una meta diaria.
 */
export function GoalPanel({ games, picks, completedHours, playtime, error, onChange, onOpenUsers, onFinish }: GoalPanelProps) {
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState(goalToastEnabled);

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

  const now = today();
  const goal = goalOn(playtime.goals, now);
  const week = weekOf(playtime, mondayOf(now), now);
  const day = week.days.find((d) => d.day === now)!;
  const streak = goalStreak(playtime, now);

  return (
    <div className="flex flex-col gap-4">
      {alert}
      {goal ? (
        <Card variant="glass" className="gap-5 px-6 py-5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="type-eyebrow text-muted-foreground">Hoy</p>
            <p className="type-body text-muted-foreground tabular-nums">
              <span className="type-display text-foreground">{duration(day.seconds)}</span> de {duration(goal.minutes * 60)}
            </p>
            <GoalBar day={day} />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-2 border-border sm:border-l sm:pl-5">
            <p className="type-eyebrow text-muted-foreground">Esta semana</p>
            <p className="type-body text-muted-foreground tabular-nums">
              <span className="type-display text-foreground">{week.met}</span> de {week.target}{" "}
              {week.target === 1 ? "día" : "días"}
            </p>
            <p className="type-caption text-muted-foreground">
              {weekMessage(week, now)}
              {week.target < goal.days &&
                ` Pusiste la meta con la semana empezada: esta vez son ${week.target} en lugar de ${goal.days}.`}
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-2 border-border sm:w-44 sm:shrink-0 sm:border-l sm:pl-5">
            <p className="type-eyebrow text-muted-foreground">Racha</p>
            <p className="flex items-baseline gap-1.5 type-body text-muted-foreground tabular-nums">
              <span
                className={cn(
                  "inline-flex items-center gap-1 type-display",
                  streak.current > 0 ? "text-ember-text" : "text-foreground",
                )}
              >
                <Flame className={cn("size-5 shrink-0", streak.current > 0 ? "text-ember-text" : "text-subtle-foreground")} aria-hidden="true" />
                {streak.current}
              </span>
              {streak.current === 1 ? "semana" : "semanas"}
            </p>
            <p className="type-caption text-muted-foreground tabular-nums">
              {streak.best > streak.current
                ? `Mejor racha: ${streak.best} ${streak.best === 1 ? "semana" : "semanas"}.`
                : streak.current > 0
                  ? "Tu mejor racha hasta ahora."
                  : "Cumple tu semana para empezar."}
            </p>
          </div>

          <Button variant="outline" size="sm" onClick={() => setEditing(true)} className="shrink-0">
            Cambiar meta
          </Button>
        </Card>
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

      <GameProgress
        games={games}
        picks={picks}
        completedHours={completedHours}
        playtime={playtime}
        now={now}
        onFinish={onFinish}
      />

      {goal && (
        <Card variant="glass" className="px-6 py-3.5">
          <label className="flex cursor-pointer items-center justify-between gap-4">
            <div>
              <p className="type-label text-foreground">Avisarme al cumplir la meta del día</p>
              <p className="type-caption text-muted-foreground">
                Mientras juegas, unos segundos arriba de la pantalla. No interrumpe el juego.
              </p>
            </div>
            <SwitchInput
              checked={toast}
              onChange={(next) => {
                setToast(next);
                setGoalToast(next);
              }}
            />
          </label>
        </Card>
      )}

      {(playtime.goals.length > 0 || playtime.played.length > 0) && (
        <GoalCalendar playtime={playtime} games={games} picks={picks} completedHours={completedHours} now={now} />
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

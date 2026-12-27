import { invoke } from "@tauri-apps/api/core";
import { num } from "@/lib/games";
import { dayOf } from "@/lib/picks";

/** La meta que vale desde `day` (`AAAA-MM-DD`) hasta la siguiente: minutos al día (0 si la quitó) y días por semana. */
export type Goal = { day: string; minutes: number; days: number };

/** Las metas, de la más vieja a la más nueva, lo jugado cada día al principal y al secundario, y qué día llegó cada juego al 100 %. */
export type Playtime = {
  goals: Goal[];
  played: { day: string; appid: number; seconds: number }[];
  hundred?: { day: string; appid: number }[];
};

/** Lo que recibe la ventana del aviso de meta cumplida (`GoalToast` en src-tauri/src/lib.rs). */
export type GoalReached = { day: string; playtime: Playtime };

const TOAST_KEY = "goalToast";

/** Si quiere el aviso al cumplir la meta del día mientras juega. Prendido hasta que lo apague. */
export const goalToastEnabled = () => localStorage.getItem(TOAST_KEY) !== "false";

/** Lo guarda y se lo dice a Rust, que es quien abre el aviso y no lee `localStorage`. */
export function setGoalToast(enabled: boolean) {
  localStorage.setItem(TOAST_KEY, String(enabled));
  invoke("set_goal_toast", { enabled }).catch((e) => console.warn("aviso de la meta:", e));
}

/** El día termina a las 4 de la mañana. La misma hora que `DAY_STARTS` en crates/core/src/playtime.rs. */
const DAY_STARTS = 4;

const keyOf = (d: Date) => dayOf(d.getTime() / 1000);
/** Mediodía: que un cambio de horario no lo mueva de día. */
export const dateOf = (day: string) => new Date(`${day}T12:00`);

/** El día al que cuenta lo que se juega ahora. */
export function today(now = new Date()) {
  const d = new Date(now);
  if (d.getHours() < DAY_STARTS) d.setDate(d.getDate() - 1);
  return keyOf(d);
}

export function addDays(day: string, n: number) {
  const d = dateOf(day);
  d.setDate(d.getDate() + n);
  return keyOf(d);
}

/** El lunes de su semana. */
export const mondayOf = (day: string) => addDays(day, -((dateOf(day).getDay() + 6) % 7));

/** La meta que valía ese día, si había una. */
export function goalOn(goals: Goal[], day: string) {
  const goal = goals.filter((g) => g.day <= day).at(-1);
  return goal && goal.minutes > 0 ? goal : undefined;
}

/**
 * `extra`: cumplió con la meta semanal ya completa. `free`: no la cumplió, pero la semana ya estaba completa y no hacía falta.
 * `open`: hoy, todavía sin cumplir. `none`: ese día no había meta.
 */
export type DayState = "met" | "extra" | "free" | "partial" | "missed" | "open" | "future" | "none";
export type Day = { day: string; seconds: number; goal?: Goal; state: DayState };

/** `missed`: ya no alcanzan los días que quedan. `none`: esa semana no hubo meta. */
export type Week = { days: Day[]; met: number; target: number; state: "met" | "missed" | "open" | "none" };

/** Cómo va o cómo quedó la semana que empieza ese lunes. */
export function weekOf({ goals, played }: Playtime, monday: string, now = today()): Week {
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    const seconds = played.reduce((sum, p) => (p.day === day ? sum + p.seconds : sum), 0);
    return { day, seconds, goal: goalOn(goals, day) };
  });
  const active = days.filter((d) => d.goal);
  const wanted = active.at(-1)?.goal?.days ?? 0;
  // Si la puso con la semana empezada se le piden los días que eligió, mientras quepan. Si la quitó antes del domingo, sólo la
  // parte que toca a los días que la tuvo: que un descanso no rompa la racha.
  const target = days[6].goal
    ? Math.min(wanted, active.length)
    : active.length && Math.max(1, Math.round((wanted * active.length) / 7));

  let met = 0;
  let left = 0;
  const judged = days.map((d): Day => {
    const enough = met >= target;
    if (!d.goal) return { ...d, state: "none" };
    if (d.seconds >= d.goal.minutes * 60) {
      met += 1;
      return { ...d, state: enough ? "extra" : "met" };
    }
    if (d.day >= now) left += 1;
    if (d.day > now) return { ...d, state: "future" };
    if (enough) return { ...d, state: "free" };
    if (d.day === now) return { ...d, state: "open" };
    return { ...d, state: d.seconds >= 60 ? "partial" : "missed" };
  });
  const state = target === 0 ? "none" : met >= target ? "met" : met + left < target ? "missed" : "open";
  return { days: judged, met, target, state };
}

/** «45 min», «1 h 15 min». Con minutos y no en decimales como `hours()`: así se escribe la meta. */
export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return h === 0 ? `${m} min` : m === 0 ? `${num(h)} h` : `${num(h)} h ${m} min`;
}

/** Racha actual y mejor racha de semanas cumplidas. Sólo la rompe una fallada: las semanas sin meta no cuentan. */
export function goalStreak(playtime: Playtime | null | undefined, now = today()): { current: number; best: number } {
  if (!playtime || playtime.goals.length === 0) return { current: 0, best: 0 };
  const currentMonday = mondayOf(now);
  let current = 0;
  let best = 0;
  for (let monday = mondayOf(playtime.goals[0].day); monday <= currentMonday; monday = addDays(monday, 7)) {
    const { state } = weekOf(playtime, monday, now);
    if (state === "met") {
      current += 1;
      if (current > best) best = current;
    } else if (state === "missed") {
      current = 0;
    }
  }
  return { current, best };
}

/** Cómo van hoy y la semana, en corto, o `undefined` si hoy no hay meta. */
export function goalSummary(playtime: Playtime | null | undefined, now = today()) {
  if (!playtime) return undefined;
  const week = weekOf(playtime, mondayOf(now), now);
  const { goal, seconds, state } = week.days.find((d) => d.day === now)!;
  if (!goal) return undefined;
  return {
    day:
      state === "met" || state === "extra"
        ? "Meta de hoy cumplida"
        : state === "free"
          ? "Hoy es extra"
          : `Hoy ${duration(seconds)} de ${duration(goal.minutes * 60)}`,
    week: week.state === "met" ? "Semana cumplida" : `Semana ${week.met} de ${week.target}`,
  };
}

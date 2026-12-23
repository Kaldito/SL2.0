import { expect, test } from "vitest";
import { addDays, duration, goalStreak, goalSummary, mondayOf, type Playtime, today, weekOf } from "@/lib/goals";

// 2026-12-21 es lunes.
const MONDAY = "2026-12-21";
const day = (n: number) => `2026-12-${n}`;

/** Lo jugado, en minutos, de lunes en adelante; con 60 al día y 3 días por semana desde `since`. */
const playing = (minutes: number[], since = "2026-12-01"): Playtime => ({
  goals: [{ day: since, minutes: 60, days: 3 }],
  played: minutes.map((m, i) => ({ day: day(21 + i), appid: 400, seconds: m * 60 })),
});
const states = (p: Playtime, now: string) => weekOf(p, MONDAY, now).days.map((d) => d.state);

test("el día termina a las 4 de la mañana y la semana empieza el lunes", () => {
  expect(today(new Date(2027, 0, 1, 3, 59))).toBe("2026-12-31");
  expect(today(new Date(2027, 0, 1, 4, 0))).toBe("2027-01-01");
  expect(mondayOf("2026-12-27")).toBe(MONDAY);
  expect(mondayOf(MONDAY)).toBe(MONDAY);
  expect(mondayOf("2027-01-01")).toBe("2026-12-28");
});

test("con la semana cumplida los demás días son extra o libres, no fallados", () => {
  const p = playing([60, 90, 0, 60, 70, 10]);
  expect(states(p, day(27))).toEqual(["met", "met", "missed", "met", "extra", "free", "free"]);
  expect(weekOf(p, MONDAY, day(27))).toMatchObject({ met: 4, target: 3, state: "met" });
});

test("hoy sigue en curso y los días que vienen no cuentan como fallados", () => {
  const p = playing([60, 30, 20]);
  expect(states(p, day(23))).toEqual(["met", "partial", "open", "future", "future", "future", "future"]);
  expect(weekOf(p, MONDAY, day(23)).state).toBe("open");
});

test("suma los juegos del mismo día", () => {
  const p = playing([40]);
  p.played.push({ day: MONDAY, appid: 620, seconds: 20 * 60 });
  expect(states(p, MONDAY)[0]).toBe("met");
});

test("avisa que la semana ya no se cumple sólo cuando no alcanzan los días, contando hoy", () => {
  const p = playing([0, 0, 0, 0, 0]);
  expect(weekOf(p, MONDAY, day(25)).state).toBe("open"); // viernes, sábado y domingo
  expect(weekOf(p, MONDAY, day(26)).state).toBe("missed");
});

test("cambiar la meta no toca los días anteriores, y quitarla deja de exigir", () => {
  const p = playing([60, 60, 60]);
  p.goals.push({ day: day(23), minutes: 120, days: 3 });
  expect(states(p, day(23)).slice(0, 3)).toEqual(["met", "met", "open"]);
  p.goals[1].minutes = 0;
  // Con dos días de meta, a la semana sólo se le pide uno: el segundo pasa a ser extra.
  expect(states(p, day(24))).toEqual(["met", "extra", "none", "none", "none", "none", "none"]);
  expect(goalSummary(p, day(24))).toBeUndefined();
});

test("una meta puesta a media semana pide los días elegidos, o los que quedan si no caben", () => {
  const p = playing([], day(23)); // miércoles: quedan 5 días
  expect(weekOf(p, MONDAY, day(23))).toMatchObject({ target: 3, state: "open" });
  expect(weekOf(playing([], day(25)), MONDAY, day(25)).target).toBe(3); // viernes
  expect(weekOf(playing([], day(26)), MONDAY, day(26))).toMatchObject({ target: 2, state: "open" });
  expect(weekOf(playing([], day(27)), MONDAY, day(27)).target).toBe(1);
  expect(weekOf(p, "2026-12-14", day(24))).toMatchObject({ target: 0, state: "none" });
});

test("resume el día y la semana", () => {
  expect(goalSummary(playing([45]), MONDAY)).toEqual({ day: "Hoy 45 min de 1 h", week: "Semana 0 de 3" });
  expect(goalSummary(playing([75]), MONDAY)).toEqual({ day: "Meta de hoy cumplida", week: "Semana 1 de 3" });
  expect(goalSummary(playing([60, 60, 60]), day(24))).toEqual({ day: "Hoy es extra", week: "Semana cumplida" });
  expect(goalSummary(null)).toBeUndefined();
  expect([0, 59, 60, 3600, 75 * 60 + 59].map(duration)).toEqual(["0 min", "0 min", "1 min", "1 h", "1 h 15 min"]);
});

test("calcula la racha de semanas cumplidas sin romperla mientras la semana siga abierta", () => {
  const metWeek = (monday: string) => [
    { day: monday, appid: 400, seconds: 3600 },
    { day: addDays(monday, 1), appid: 400, seconds: 3600 },
  ];
  const p: Playtime = {
    goals: [{ day: "2026-11-30", minutes: 60, days: 2 }],
    played: [
      ...metWeek("2026-11-30"), // semana 1 cumplida
      // 2026-12-07 fallada
      ...metWeek("2026-12-14"), // semana 3 cumplida
    ],
  };
  // Miércoles 23: la semana actual sigue abierta, así que mantiene la racha de 1 semana.
  expect(goalStreak(p, "2026-12-23")).toEqual({ current: 1, best: 1 });
  // Si cumple esta semana, sube a 2.
  p.played.push(...metWeek("2026-12-21"));
  expect(goalStreak(p, "2026-12-23")).toEqual({ current: 2, best: 2 });
  // Si a la siguiente semana ya no alcanzan los días, se reinicia `current` pero conserva `best`.
  expect(goalStreak(p, "2027-01-03")).toEqual({ current: 0, best: 2 });
  expect(goalStreak(null)).toEqual({ current: 0, best: 0 });
});

test("las semanas sin meta no rompen la racha ni la suben", () => {
  const p: Playtime = {
    goals: [
      { day: "2026-11-30", minutes: 60, days: 1 },
      { day: "2026-12-07", minutes: 0, days: 1 }, // la quita dos semanas
      { day: "2026-12-21", minutes: 60, days: 1 },
    ],
    played: [{ day: "2026-12-01", appid: 400, seconds: 3600 }],
  };
  expect(goalStreak(p, "2026-12-16")).toEqual({ current: 1, best: 1 });
  p.played.push({ day: "2026-12-22", appid: 400, seconds: 3600 });
  expect(goalStreak(p, "2026-12-23")).toEqual({ current: 2, best: 2 });
});

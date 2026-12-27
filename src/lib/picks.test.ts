import { expect, test } from "vitest";
import { dayOf, goalProgress, resolveFinished } from "@/lib/picks";

test("sólo acepta fechas completas que existen y no son futuras", () => {
  const finish = (day: string) => resolveFinished({ when: "date", day });
  expect(dayOf(finish("2025-12-05")!.finished_at!)).toBe("2025-12-05");
  for (const day of ["", "2025", "2025-12", "2026-02-31", "9999-01-01", "hola"]) expect(finish(day), day).toBeNull();
});

test("el progreso no dice 100 antes de llegar y sigue subiendo después, con la barra llena", () => {
  expect(goalProgress(599, 10)).toMatchObject({ percent: 99, notch: null });
  expect(goalProgress(600, 10)).toEqual({ percent: 100, fill: 100, notch: null });
  expect(goalProgress(1200, 10)).toEqual({ percent: 200, fill: 100, notch: 50 });
});

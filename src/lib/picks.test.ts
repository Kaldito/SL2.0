import { expect, test } from "vitest";
import { dayOf, resolveFinished } from "@/lib/picks";

test("sólo acepta fechas completas que existen y no son futuras", () => {
  const finish = (day: string) => resolveFinished({ when: "date", day });
  expect(dayOf(finish("2025-12-05")!.finished_at!)).toBe("2025-12-05");
  for (const day of ["", "2025", "2025-12", "2026-02-31", "9999-01-01", "hola"]) expect(finish(day), day).toBeNull();
});

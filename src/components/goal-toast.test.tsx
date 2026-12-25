import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { GoalToast } from "@/components/goal-toast";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** El miércoles 23 cumple 1 h; `before`, los otros días que ya había cumplido. */
const reached = (days: number, before: string[]) => ({
  day: "2026-12-23",
  playtime: {
    goals: [{ day: "2026-12-14", minutes: 60, days }],
    played: [...before, "2026-12-23"].map((day) => ({ day, appid: 400, seconds: 3600 })),
  },
});

test("dice cómo va la semana y se cierra solo", async () => {
  const calls: string[] = [];
  mockIPC((cmd) => void calls.push(cmd));
  render(<GoalToast reached={reached(4, ["2026-12-21"])} />);
  expect(screen.getByText("Meta de hoy cumplida")).toBeTruthy();
  expect(screen.getByText("1 h hoy · Semana 2 de 4")).toBeTruthy();
  expect(screen.getByRole("img", { name: "2 días cumplidos esta semana" })).toBeTruthy();
  expect(screen.queryByText(/Racha/)).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(7_000));
  expect(calls).toEqual([]);
  await act(() => vi.advanceTimersByTimeAsync(360));
  expect(calls).toEqual(["close_goal_toast"]);
});

test("al completar la semana lo celebra con la racha", () => {
  render(<GoalToast reached={reached(2, ["2026-12-14", "2026-12-15", "2026-12-21"])} />);
  expect(screen.getByText("¡Semana cumplida!")).toBeTruthy();
  expect(screen.getByText("Racha de 2 semanas")).toBeTruthy();
});

test("con la semana ya completa es un día extra", () => {
  render(<GoalToast reached={reached(1, ["2026-12-21"])} />);
  expect(screen.getByText("¡Día extra!")).toBeTruthy();
  expect(screen.getByText("1 h hoy · Tu semana ya estaba completa")).toBeTruthy();
});

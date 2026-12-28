import { afterEach, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { SessionToast } from "@/components/session-toast";
import { today } from "@/lib/goals";
import { type EndedSession, FINISH_KEY, slotsOf } from "@/lib/sessions";

const session = (minutes: number, played: number): EndedSession => ({
  appid: 400,
  name: "Portal",
  slot: "main",
  minutes,
  goal_hours: 10,
  session: played,
  added: played,
});

afterEach(() => {
  vi.useRealTimers();
});

function closes() {
  const calls: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "close_session_toast") calls.push(args);
  });
  return calls;
}

test("dice cuánto avanzó en la sesión y al pulsarlo abre la app", async () => {
  const calls = closes();
  render(<SessionToast session={session(240, 90)} />);
  expect(screen.getByText("+1.5 h · 40 % → 55 %")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "¿Lo terminaste?" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Portal/ }));
  await waitFor(() => expect(calls).toEqual([{ open: true }]));
});

test("al llegar a la meta ofrece calificarlo; si ya la había pasado sigue contando sin volver a ofrecerlo", async () => {
  const calls = closes();
  const { unmount } = render(<SessionToast session={session(580, 25)} />);
  expect(screen.getByText("+25 min · 96.7 % → 100.8 %")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "¿Lo terminaste?" }));
  expect(localStorage.getItem(FINISH_KEY)).toBe("400");
  await waitFor(() => expect(calls).toEqual([{ open: true }]));
  unmount();

  render(<SessionToast session={session(700, 25)} />);
  expect(screen.getByText("+25 min · 116.7 % → 120.8 %")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "¿Lo terminaste?" })).toBeNull();
});

test("con una meta puesta dice cómo van el día y la semana; sin ella no", () => {
  closes();
  const playtime = {
    goals: [{ day: "2026-01-01", minutes: 60, days: 4 }],
    played: [{ day: today(), appid: 400, seconds: 45 * 60 }],
  };
  const { unmount } = render(<SessionToast session={{ ...session(240, 45), playtime }} />);
  expect(screen.getByText("Hoy 45 min de 1 h · Semana 0 de 4")).toBeTruthy();
  unmount();
  render(<SessionToast session={{ ...session(240, 45), playtime: null }} />);
  expect(screen.queryByText(/Semana/)).toBeNull();
});

test("distingue el slot secundario y permite cerrar sin abrir la app", async () => {
  const calls = closes();
  render(
    <SessionToast
      session={{
        appid: 620,
        name: "Portal 2",
        slot: "secondary",
        minutes: 120,
        goal_hours: 10,
        session: 60,
        added: 60,
      }}
    />,
  );
  expect(screen.getByText("Sesión terminada · Secundario")).toBeTruthy();
  expect(screen.getByText("+1 h · 20 % → 30 %")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(calls).toEqual([{ open: false }]));
});

test("con el cursor encima no se cierra y al quitarlo se va enseguida", async () => {
  vi.useFakeTimers();
  const calls = closes();
  render(<SessionToast session={session(700, 25)} />);
  const toast = screen.getByRole("region", { name: "Sesión de Portal" });
  fireEvent.mouseEnter(toast);
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(calls).toEqual([]);
  fireEvent.mouseLeave(toast);
  await act(() => vi.advanceTimersByTimeAsync(1_500));
  await act(() => vi.advanceTimersByTimeAsync(360));
  expect(calls).toEqual([{ open: false }]);
});

test("sigue al principal y al secundario con el progreso de su vuelta", () => {
  const games = [
    { appid: 400, name: "Portal", owned: true, playtime: 700 },
    { appid: 620, name: "Portal 2", owned: true, playtime: 60 },
    { appid: 440, name: "Team Fortress 2", owned: true, playtime: 43 },
  ];
  const picks = [
    { appid: 400, status: "main" as const, goal_hours: 5, start_playtime: 600 },
    { appid: 620, status: "secondary" as const },
    { appid: 440, status: "banned" as const },
  ];
  expect(slotsOf(games, picks, 10)).toEqual([
    { appid: 400, name: "Portal", slot: "main", minutes: 100, goal_hours: 5 },
    { appid: 620, name: "Portal 2", slot: "secondary", minutes: 60, goal_hours: 10 },
  ]);
  expect(slotsOf(games, null, 10)).toEqual([]);
});

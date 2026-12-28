import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { GoalHeroCapsule } from "@/components/profile/goal-hero-capsule";
import { GoalPanel } from "@/components/profile/goal-panel";
import type { Playtime } from "@/lib/goals";

const games = [
  { appid: 400, name: "Portal", owned: true, playtime: 300 },
  { appid: 620, name: "Portal 2", owned: true, playtime: 900 },
];
const playtime: Playtime = {
  goals: [{ day: "2026-11-30", minutes: 60, days: 4 }],
  played: [
    { day: "2026-12-22", appid: 620, seconds: 30 * 60 },
    { day: "2026-12-22", appid: 400, seconds: 45 * 60 },
    { day: "2026-12-23", appid: 400, seconds: 20 * 60 },
  ],
};

// Miércoles.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 18) });
});
afterEach(() => {
  vi.useRealTimers();
});

test("muestra cómo van hoy y la semana, y al elegir un día, cuánto jugó a cada juego", () => {
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={playtime} />);
  expect(screen.getByText("Te faltan 3 días para cumplir tu semana.")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "martes, 22 de diciembre: Cumplido, 1 h 15 min" }));
  const list = within(screen.getByRole("list", { name: "Juegos de ese día" })).getAllByRole("listitem");
  expect(list.map((li) => li.textContent)).toEqual([
    "Portal50 %45 min · +7.5 %5 h de 10 h",
    "Portal 2150 %30 min · +5 %Meta cumplida · +5 h",
  ]);
  expect(screen.getByRole("button", { name: /^lunes, 21 de diciembre: Sin jugar/ })).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: /^jueves, 24 de diciembre/ }).disabled).toBe(true);
});

test("pulsar una estrella de la Osa Mayor selecciona ese día en el Ocular", () => {
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={playtime} />);
  fireEvent.click(screen.getByRole("button", { name: "Estrella martes, 22 de diciembre: Cumplido, 1 h 15 min" }));
  expect(within(screen.getByRole("region", { name: "Día elegido" })).getByText("1 h 15 min")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Volver a hoy" })).toBeTruthy();
});

test("el calendario va del mes de la primera meta al actual", () => {
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={playtime} />);
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
  expect(button("Mes siguiente").disabled).toBe(true);
  fireEvent.click(button("Mes anterior"));
  expect(screen.getByRole("heading", { name: "noviembre de 2026" })).toBeTruthy();
  expect(button("Mes anterior").disabled).toBe(true);
  fireEvent.click(button("Mes siguiente"));
  expect(screen.getByRole("heading", { name: "diciembre de 2026" })).toBeTruthy();
});

test("pone la meta en horas y minutos, y no deja guardar una imposible", async () => {
  const saved: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "set_goal") {
      saved.push(args);
      return playtime;
    }
  });
  const onChange = vi.fn();
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={{ goals: [], played: [] }} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Poner una meta" }));
  const save = await screen.findByRole<HTMLButtonElement>("button", { name: "Guardar meta" });
  const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
  const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
  // jsdom no aplica `maxLength` al simular el cambio.
  for (const name of ["Horas al día", "Minutos al día"]) expect(field(name).maxLength).toBe(2);
  type("Horas al día", "-e");
  expect(field("Horas al día").value).toBe("");
  type("Horas al día", "0");
  expect(save.disabled).toBe(true);
  type("Horas al día", "25");
  expect(save.disabled).toBe(true);
  type("Horas al día", "1");
  type("Minutos al día", "60");
  expect(save.disabled).toBe(true);
  type("Minutos al día", "15");
  fireEvent.click(screen.getByRole("button", { name: "5" }));
  fireEvent.click(save);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(playtime));
  expect(saved).toEqual([{ minutes: 75, days: 5 }]);
});

test("quitar la meta la guarda en cero, y si falla lo dice sin cerrar", async () => {
  let fail = true;
  const saved: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd !== "set_goal") return;
    if (fail) throw "sin conexión";
    saved.push(args);
    return playtime;
  });
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={playtime} />);
  fireEvent.click(screen.getByRole("button", { name: "Cambiar meta" }));
  const remove = await screen.findByRole<HTMLButtonElement>("button", { name: "Quitar meta" });
  fireEvent.click(remove);
  expect((await screen.findByRole("alert")).textContent).toBe("sin conexión");
  fail = false;
  fireEvent.click(remove);
  await waitFor(() => expect(saved).toEqual([{ minutes: 0, days: 4 }]));
});

test("muestra el progreso de los juegos jugados ese día en el Ocular, sigue después del 100 % y ofrece terminarlo sin hacerlo solo", () => {
  const onFinish = vi.fn();
  render(
    <GoalPanel
      games={games}
      picks={[
        { appid: 400, status: "main" },
        { appid: 620, status: "secondary" },
      ]}
      completedHours={10}
      playtime={{ goals: [], played: playtime.played }}
      onFinish={onFinish}
    />,
  );
  // Hoy jugó a Portal (Principal): aparece en el Ocular con su avance.
  const [todayMain] = within(screen.getByRole("list", { name: "Juegos de ese día" })).getAllByRole("listitem");
  expect(todayMain.textContent).toBe("PrincipalPortal50 %20 min · +3.3 %5 h de 10 h");

  // El martes jugó a ambos; Portal 2 superó el 100 % y ofrece terminarlo.
  fireEvent.click(screen.getByRole("button", { name: "martes, 22 de diciembre: Sin meta, 1 h 15 min" }));
  const [, secondary] = within(screen.getByRole("list", { name: "Juegos de ese día" })).getAllByRole("listitem");
  expect(secondary.textContent).toContain("SecundarioPortal 2150 %30 min · +5 %Meta cumplida · +5 h");
  fireEvent.click(within(secondary).getByRole("button", { name: "¿Lo terminaste?" }));
  expect(onFinish).toHaveBeenCalledWith(620);
});

test("sin una meta diaria también muestra lo que jugó cada día", () => {
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={{ goals: [], played: playtime.played }} />);
  fireEvent.click(screen.getByRole("button", { name: "martes, 22 de diciembre: Sin meta, 1 h 15 min" }));
  expect(within(screen.getByRole("list", { name: "Juegos de ese día" })).getAllByRole("listitem")).toHaveLength(2);
});

test("sin unirse invita a hacerlo", () => {
  const onOpenUsers = vi.fn();
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={null} onOpenUsers={onOpenUsers} />);
  fireEvent.click(screen.getByRole("button", { name: "Ir a Usuarios" }));
  expect(onOpenUsers).toHaveBeenCalled();
});

test("la cápsula del header resume hoy, la semana y la racha, y abre la pestaña Meta", () => {
  const onOpenGoal = vi.fn();
  render(<GoalHeroCapsule playtime={playtime} onOpenGoal={onOpenGoal} />);
  const button = screen.getByRole("button", {
    name: "Ver detalle de meta: Hoy 20 min de 1 h, Semana 1 de 4, Racha de 0 semanas",
  });
  fireEvent.click(button);
  expect(onOpenGoal).toHaveBeenCalled();
});

test("el aviso al cumplir la meta viene prendido, y apagarlo se guarda y se le dice a Rust", async () => {
  const calls: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "set_goal_toast") calls.push(args);
  });
  const { unmount } = render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={playtime} />);
  const toggle = () => screen.getByRole("switch", { name: /Avisarme al cumplir/ });
  expect(toggle().getAttribute("aria-checked")).toBe("true");
  fireEvent.click(toggle());
  await waitFor(() => expect(calls).toEqual([{ enabled: false }]));
  unmount();
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={playtime} />);
  expect(toggle().getAttribute("aria-checked")).toBe("false");
});

test("muestra máximo 3 marcas por día aunque coincidan muchos hitos, los detalla en el Ocular y permite filtrar", () => {
  render(
    <GoalPanel
      games={games}
      picks={[]}
      completedHours={10}
      playtime={playtime}
      milestones={[
        { day: "2026-12-22", kind: "started", gameName: "Hades II" },
        { day: "2026-12-22", kind: "hundred", gameName: "Portal" },
        { day: "2026-12-22", kind: "finished", gameName: "Portal" },
        { day: "2026-12-22", kind: "finished", gameName: "Portal 2" },
        { day: "2026-12-23", kind: "started", gameName: "Celeste" },
      ]}
    />,
  );

  // El martes 22 tiene 4 eventos repartidos en los 3 tipos: en la celda sólo se pintan 3 marcas (1 por tipo).
  const day22 = screen.getByRole("button", { name: "martes, 22 de diciembre: Cumplido, 1 h 15 min, 4 hitos" });
  expect(day22.querySelectorAll("span:last-child svg")).toHaveLength(3);

  // Al seleccionarlo, el Ocular del Día lista los 4 eventos completos.
  fireEvent.click(day22);
  const hitos = within(screen.getByRole("list", { name: "Hitos de ese día" })).getAllByRole("listitem");
  expect(hitos).toHaveLength(4);
  expect(hitos.map((li) => li.textContent)).toEqual([
    "Hades IIEmpezado",
    "Portal100 %",
    "PortalTerminado",
    "Portal 2Terminado",
  ]);

  // Al filtrar por «100 %», sólo queda 1 marca visible en el día 22 y el día 23 se atenúa.
  const filter100 = screen.getByRole("button", { name: /^100 %/ });
  fireEvent.click(filter100);
  expect(filter100.getAttribute("aria-pressed")).toBe("true");
  expect(day22.querySelectorAll("span:last-child svg")).toHaveLength(1);
  const day23 = screen.getByRole("button", { name: /^miércoles, 23 de diciembre:.*1 hito$/ });
  expect(day23.className).toContain("opacity-30");
});

test("marca el día en que un juego llegó al 100 %, aunque no haya historial", () => {
  const hundred = [{ day: "2026-12-22", appid: 620 }];
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={{ ...playtime, hundred }} />);
  fireEvent.click(screen.getByRole("button", { name: "martes, 22 de diciembre: Cumplido, 1 h 15 min, 1 hito" }));
  expect(screen.getByRole("list", { name: "Hitos de ese día" }).textContent).toBe("Portal 2100 %");
});

test("el interruptor de datos de prueba pobla hitos de ejemplo en el mes actual", () => {
  render(<GoalPanel games={games} picks={[]} completedHours={10} playtime={playtime} />);
  expect(screen.queryByRole("list", { name: "Hitos de ese día" })).toBeNull();
  const demoBtn = screen.getByRole("button", { name: "Datos de prueba" });
  fireEvent.click(demoBtn);
  expect(demoBtn.getAttribute("aria-pressed")).toBe("true");
  expect(within(screen.getByRole("list", { name: "Hitos de ese día" })).getAllByRole("listitem").length).toBeGreaterThanOrEqual(2);
});

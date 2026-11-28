import { expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import App from "./App";

test("mientras dura el login de Steam lo avisa y luego muestra la biblioteca con las horas jugadas y los juegos de la familia marcados", async () => {
  let approve!: () => void;
  mockIPC((cmd) => {
    if (cmd === "restore_session") return false;
    if (cmd === "login") return new Promise<void>((resolve) => (approve = resolve));
    if (cmd === "get_library") {
      return [
        { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false, playtime: 0 },
        { appid: 400, name: "Portal", owned: true, playtime: 577 },
      ];
    }
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Iniciar sesión con Steam" }));
  expect(await screen.findByText("Inicia sesión en la ventana de Steam…")).toBeTruthy();

  approve();
  expect(await screen.findByText("Biblioteca · 2 juegos")).toBeTruthy();
  expect(screen.getByText("1/2 jugados (50 %) · 0 completados · 9.6 h en total")).toBeTruthy();
  expect(screen.getByText("Hitman 2: Silent Assassin").textContent).toContain("Familia");
  expect(screen.getByText("Portal").textContent).not.toContain("Familia");
  expect(screen.getByText("Portal").textContent).toContain("9.6 h");
  expect(screen.getByText("Hitman 2: Silent Assassin").textContent).toContain("0 h");
});

test("si el login falla muestra el error y deja reintentar", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return false;
    if (cmd === "login") throw "no se inició sesión en Steam";
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Iniciar sesión con Steam" }));
  expect((await screen.findByRole("alert")).textContent).toContain("no se inició sesión");
  expect(screen.getByRole("button", { name: "Iniciar sesión con Steam" })).toBeTruthy();
});

test("con una sesión guardada muestra la biblioteca sin pedir login", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [{ appid: 400, name: "Portal", owned: true, playtime: 74070 }];
    throw `no debería llamarse ${cmd}`;
  });

  render(<App />);
  expect(await screen.findByText("Biblioteca · 1 juegos")).toBeTruthy();
  expect(screen.getByText("Portal").textContent).toContain("1,234.5 h");
});

test("cerrar sesión borra la sesión en Rust y vuelve al botón de login", async () => {
  const calls: string[] = [];
  mockIPC((cmd) => {
    calls.push(cmd);
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [{ appid: 400, name: "Portal", owned: true, playtime: 0 }];
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
  expect(await screen.findByRole("button", { name: "Iniciar sesión con Steam" })).toBeTruthy();
  expect(calls).toContain("logout");
  expect(screen.queryByText("Portal")).toBeNull();
});

const names = () => screen.getAllByRole("listitem").map((li) => li.firstChild?.textContent);

test("ordena la biblioteca por nombre o por horas jugadas y recuerda el orden elegido", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") {
      return [
        { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false, playtime: 120 },
        { appid: 400, name: "Portal", owned: true, playtime: 577 },
        { appid: 440, name: "Team Fortress 2", owned: true, playtime: 43 },
      ];
    }
  });

  const { unmount } = render(<App />);
  await screen.findByText("Biblioteca · 3 juegos");
  expect(names()).toEqual(["Hitman 2: Silent Assassin", "Portal", "Team Fortress 2"]);

  const select = screen.getByRole("combobox", { name: "Ordenar" });
  fireEvent.change(select, { target: { value: "name-desc" } });
  expect(names()).toEqual(["Team Fortress 2", "Portal", "Hitman 2: Silent Assassin"]);
  fireEvent.change(select, { target: { value: "playtime-asc" } });
  expect(names()).toEqual(["Team Fortress 2", "Hitman 2: Silent Assassin", "Portal"]);
  fireEvent.change(select, { target: { value: "playtime-desc" } });
  expect(names()).toEqual(["Portal", "Hitman 2: Silent Assassin", "Team Fortress 2"]);

  unmount();
  render(<App />);
  await screen.findByText("Biblioteca · 3 juegos");
  expect(names()).toEqual(["Portal", "Hitman 2: Silent Assassin", "Team Fortress 2"]);
});

test("la pestaña Descubrir elige un juego al azar de la biblioteca", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") {
      return [
        { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false, playtime: 0 },
        { appid: 400, name: "Portal", owned: true, playtime: 577 },
      ];
    }
  });
  const random = vi.spyOn(Math, "random");

  render(<App />);
  fireEvent.click(await screen.findByRole("tab", { name: "Descubrir" }));
  random.mockReturnValueOnce(0.9);
  fireEvent.click(await screen.findByRole("button", { name: "Elige por mí" }));
  expect(screen.getByText("Portal")).toBeTruthy();
  expect(screen.getByText("9.6 h jugadas")).toBeTruthy();

  random.mockReturnValueOnce(0);
  fireEvent.click(screen.getByRole("button", { name: "Elegir otro" }));
  expect(screen.getByText("Hitman 2: Silent Assassin")).toBeTruthy();
  expect(screen.getByText("Sin jugar todavía · Familia")).toBeTruthy();
  random.mockRestore();
});

test("cuenta como completados los juegos con las horas de Ajustes o más y recuerda el valor", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") {
      return [
        { appid: 400, name: "Portal", owned: true, playtime: 600 },
        { appid: 440, name: "Team Fortress 2", owned: true, playtime: 599 },
        { appid: 620, name: "Portal 2", owned: true, playtime: 120 },
      ];
    }
  });

  const { unmount } = render(<App />);
  expect(await screen.findByText(/· 1 completados ·/)).toBeTruthy();

  fireEvent.click(screen.getByRole("tab", { name: "Ajustes" }));
  const input = await screen.findByRole("spinbutton", { name: "Horas para contar un juego como completado" });
  fireEvent.change(input, { target: { value: "2" } });
  fireEvent.change(input, { target: { value: "" } }); // un campo vacío no cambia el valor
  fireEvent.click(screen.getByRole("tab", { name: "Biblioteca" }));
  expect(await screen.findByText(/· 3 completados ·/)).toBeTruthy();

  unmount();
  render(<App />);
  expect(await screen.findByText(/· 3 completados ·/)).toBeTruthy();
});

import { expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import App from "./App";

test("mientras dura el login de Steam lo avisa y luego muestra la biblioteca con los juegos de la familia marcados", async () => {
  let approve!: () => void;
  mockIPC((cmd) => {
    if (cmd === "restore_session") return false;
    if (cmd === "login") return new Promise<void>((resolve) => (approve = resolve));
    if (cmd === "get_library") {
      return [
        { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false },
        { appid: 400, name: "Portal", owned: true },
      ];
    }
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Iniciar sesión con Steam" }));
  expect(await screen.findByText("Inicia sesión en la ventana de Steam…")).toBeTruthy();

  approve();
  expect(await screen.findByText("Biblioteca · 2 juegos")).toBeTruthy();
  expect(screen.getByText("Hitman 2: Silent Assassin").textContent).toContain("Familia");
  expect(screen.getByText("Portal").textContent).not.toContain("Familia");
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
    if (cmd === "get_library") return [{ appid: 400, name: "Portal", owned: true }];
    throw `no debería llamarse ${cmd}`;
  });

  render(<App />);
  expect(await screen.findByText("Biblioteca · 1 juegos")).toBeTruthy();
});

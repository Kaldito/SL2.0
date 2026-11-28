import { expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Channel } from "@tauri-apps/api/core";
import { mockIPC } from "@tauri-apps/api/mocks";
import App from "./App";

test("muestra el QR y, tras aprobarlo, la biblioteca con los juegos de la familia marcados", async () => {
  let approve!: () => void;
  mockIPC((cmd, args) => {
    if (cmd === "restore_session") return false;
    if (cmd === "login") {
      (args as { onQr: Channel<string> }).onQr.onmessage("https://s.team/q/1/123");
      return new Promise<void>((resolve) => (approve = resolve));
    }
    if (cmd === "get_library") {
      return [
        { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false },
        { appid: 400, name: "Portal", owned: true },
      ];
    }
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Iniciar sesión con Steam" }));
  expect(await screen.findByTitle("QR de inicio de sesión de Steam")).toBeTruthy();

  approve();
  expect(await screen.findByText("Biblioteca · 2 juegos")).toBeTruthy();
  expect(screen.getByText("Hitman 2: Silent Assassin").textContent).toContain("Familia");
  expect(screen.getByText("Portal").textContent).not.toContain("Familia");
});

test("si el login falla muestra el error y deja reintentar", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return false;
    if (cmd === "login") throw "Steam rechazó la petición (EResult 9)";
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Iniciar sesión con Steam" }));
  expect((await screen.findByRole("alert")).textContent).toContain("EResult 9");
  expect(screen.getByRole("button", { name: "Iniciar sesión con Steam" })).toBeTruthy();
});

test("con una sesión guardada muestra la biblioteca sin pedir el QR", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [{ appid: 400, name: "Portal", owned: true }];
    throw `no debería llamarse ${cmd}`;
  });

  render(<App />);
  expect(await screen.findByText("Biblioteca · 1 juegos")).toBeTruthy();
});

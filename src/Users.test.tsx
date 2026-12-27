import { expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Users } from "./Users";

const registered = [
  { steam_id: "76561198000000002", persona_name: "Gordon", avatar_url: "https://avatars.example/gordon.jpg" },
  { steam_id: "76561198000000001", persona_name: "Alyx", avatar_url: null },
];

test("quien no se ha unido ve el botón; al confirmar en Steam aparece la lista de usuarios", async () => {
  let joined = false;
  let confirm!: () => void;
  const calls: string[] = [];
  mockIPC((cmd) => {
    calls.push(cmd);
    if (cmd === "list_users") return joined ? registered : null;
    if (cmd === "register") {
      return new Promise<void>((resolve) => (confirm = () => ((joined = true), resolve())));
    }
  });

  render(<Users />);
  fireEvent.click(await screen.findByRole("button", { name: "Aviso de privacidad" }));
  fireEvent.click(screen.getByRole("button", { name: "Unirme con Steam" }));
  expect((await screen.findByRole("button", { name: "Confirma en la ventana de Steam…" })).hasAttribute("disabled")).toBe(
    true,
  );

  expect(calls).toContain("open_privacy");

  confirm();
  expect(await screen.findByText("Usuarios · 2")).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Gordon", "Alyx"]);
});

test("si el registro falla muestra el error y deja reintentar", async () => {
  mockIPC((cmd) => {
    if (cmd === "list_users") return null;
    if (cmd === "register") throw "no se confirmó la cuenta de Steam";
  });

  render(<Users />);
  fireEvent.click(await screen.findByRole("button", { name: "Unirme con Steam" }));
  expect((await screen.findByRole("alert")).textContent).toContain("no se confirmó");
  expect(screen.getByRole("button", { name: "Unirme con Steam" }).hasAttribute("disabled")).toBe(false);
});

test("al elegir a otro usuario muestra su perfil con su propia meta, sin completar los juegos que la pasan", async () => {
  mockIPC((cmd, args) => {
    if (cmd === "list_users") return registered;
    if (cmd === "get_user_profile") {
      if ((args as { steamid: string }).steamid !== registered[0].steam_id) return null;
      return {
        completed_hours: 2,
        games: [
          { appid: 400, name: "Portal", owned: false, playtime: 150 },
          { appid: 620, name: "Portal 2", owned: true, playtime: 60 },
        ],
        picks: [{ appid: 620, status: "main" }],
        actions: [{ action: "play_main", appid: 620, created_at: 1_700_000_000 }],
      };
    }
  });

  render(<Users />);
  expect(await screen.findByText(/Los demás no pueden ver tu perfil/)).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "Gordon" }));

  expect(await screen.findByRole("heading", { name: "Gordon" })).toBeTruthy();
  expect(screen.getByText("Meta por juego · 2 h")).toBeTruthy();
  // Portal (2.5 h) pasa su meta de 2 h, pero no lo marcó como terminado.
  expect(screen.getByText("completados").previousElementSibling?.textContent).toBe("0");
  expect(screen.getByRole("group", { name: "Principal" }).textContent).toContain("Le faltan 1 h para su meta");
  fireEvent.click(screen.getByRole("tab", { name: "Historial" }));
  expect((await screen.findByText(/Eligió como principal/)).textContent).toContain("Portal 2");

  fireEvent.click(screen.getByRole("button", { name: "Usuarios" }));
  fireEvent.click(await screen.findByRole("button", { name: "Alyx" }));
  expect(await screen.findByText("Alyx todavía no comparte su perfil.")).toBeTruthy();
});

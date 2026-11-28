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

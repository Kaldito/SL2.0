import { expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Profile } from "./Profile";

const games = [
  { appid: 400, name: "Portal", owned: true, playtime: 300 },
  { appid: 620, name: "Portal 2", owned: true, playtime: 900 },
];

test("muestra el avatar, el nombre y los juegos principal y secundario con horas y porcentaje", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
  });

  render(
    <Profile
      games={games}
      picks={[
        { appid: 400, status: "main" },
        { appid: 620, status: "secondary" },
      ]}
      completedHours={10}
    />,
  );

  expect(await screen.findByRole("heading", { name: "Gordon" })).toBeTruthy();
  expect(document.querySelector("img[src='https://avatars.example/gordon.jpg']")).toBeTruthy();
  const main = screen.getByRole("group", { name: "Principal" }).textContent;
  expect(main).toContain("Portal");
  expect(main).toContain("5 h / 10 h");
  expect(main).toContain("50 %");
  const secondary = screen.getByRole("group", { name: "Secundario" }).textContent;
  expect(secondary).toContain("Portal 2");
  expect(secondary).toContain("100 %");
  expect(secondary).toContain("Listo para trofeo");
});

test("sin juego secundario sólo muestra el principal", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
  });

  render(<Profile games={games} picks={[{ appid: 400, status: "main" }]} completedHours={10} />);

  await screen.findByRole("heading", { name: "Gordon" });
  expect(screen.getByRole("group", { name: "Principal" })).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Secundario" })).toBeNull();
});

test("la pestaña Historial muestra las acciones de Descubrir con el nombre del juego y oculta las de Biblioteca", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
    if (cmd === "get_actions")
      return [
        { action: "play_main", appid: 400, created_at: 1_700_000_100 },
        { action: "library_secondary", appid: 620, created_at: 1_700_000_050 },
        { action: "want_secondary", appid: null, created_at: 1_700_000_020 },
        { action: "suggest", appid: 999, created_at: 1_700_000_000 },
      ];
  });

  render(<Profile games={games} picks={[]} completedHours={10} />);
  fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));

  const items = (await screen.findByRole("list", { name: "Historial de Descubrir" })).querySelectorAll("li");
  expect([...items].map((li) => li.querySelector("span")!.textContent)).toEqual([
    "Elegiste como principal Portal",
    "Pediste un juego secundario",
    "El Oráculo te sugirió App 999",
  ]);
});

test("sin unirse al servidor, el historial invita a unirse", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
    if (cmd === "get_actions") return null;
  });

  render(<Profile games={games} picks={[]} completedHours={10} />);
  fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));

  expect(await screen.findByText(/Únete en Usuarios/)).toBeTruthy();
});

import { expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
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

test("Spotlight Shift actualiza el fondo ambiental al enfocar el secundario, la vitrina y la crónica", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
    if (cmd === "get_actions") return [{ action: "play_secondary", appid: 620, created_at: 1_700_000_100 }];
  });

  const onAmbientAppChange = vi.fn();
  const onOpenLibrary = vi.fn();
  const extendedGames = [
    ...games,
    { appid: 220, name: "Half-Life 2", owned: true, playtime: 1200 },
  ];

  render(
    <Profile
      games={extendedGames}
      picks={[
        { appid: 400, status: "main" },
        { appid: 620, status: "secondary" },
        { appid: 220, status: "completed" },
      ]}
      completedHours={10}
      onAmbientAppChange={onAmbientAppChange}
      onOpenLibrary={onOpenLibrary}
    />,
  );

  await screen.findByRole("heading", { name: "Gordon" });
  expect(onAmbientAppChange).toHaveBeenLastCalledWith(400);

  // Hover en el juego secundario dispara Spotlight Shift hacia appid 620 y vuelve al 400 al salir.
  const secondary = screen.getByRole("group", { name: "Secundario" });
  fireEvent.pointerEnter(secondary);
  expect(onAmbientAppChange).toHaveBeenLastCalledWith(620);
  fireEvent.pointerLeave(secondary);
  expect(onAmbientAppChange).toHaveBeenLastCalledWith(400);

  // Vitrina de trofeos muestra Half-Life 2, actualiza el fondo en hover y navega a Biblioteca al clic.
  const trophyBtn = screen.getByRole("button", { name: /Half-Life 2/ });
  fireEvent.pointerEnter(trophyBtn);
  expect(onAmbientAppChange).toHaveBeenLastCalledWith(220);
  fireEvent.click(trophyBtn);
  expect(onOpenLibrary).toHaveBeenCalledTimes(1);
});

test("la pestaña Reseñas muestra los juegos calificados, del mejor al peor, con su reseña", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "" };
    if (cmd === "get_actions") return [];
  });
  render(
    <Profile
      games={games}
      picks={[
        { appid: 400, status: "completed", rating: 3, review: null },
        { appid: 620, status: "completed", rating: 4.5, review: "Mejor que el primero" },
        { appid: 6850, status: "main" },
      ]}
      completedHours={10}
    />,
  );
  fireEvent.click(await screen.findByRole("tab", { name: "Reseñas" }));
  const items = within(await screen.findByRole("list", { name: "Reseñas" })).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items[0].textContent).toMatch(/Portal 2Mejor que el primero$/);
  expect(items[1].textContent).toMatch(/Portal$/);
  expect(within(items[0]).getByRole("img", { name: "4.5 estrellas de 5" })).toBeTruthy();
});

test("sin juego principal muestra el Portal vacío y permite invocar al Oráculo", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
    if (cmd === "get_actions") return [];
  });

  const onOpenDiscover = vi.fn();
  render(<Profile games={games} picks={[]} completedHours={10} onOpenDiscover={onOpenDiscover} />);

  await screen.findByRole("heading", { name: "Gordon" });
  expect(screen.getByText(/Todavía no tienes un juego principal/)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: /Invocar al Oráculo/ }));
  expect(onOpenDiscover).toHaveBeenCalledTimes(1);
});

test("intercambia principal y secundario, y pasa a secundario el principal si está solo", async () => {
  const calls: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
    if (cmd === "set_pick") {
      calls.push(args);
      return [];
    }
  });
  const onPicksChange = vi.fn();

  const { rerender } = render(
    <Profile
      games={games}
      picks={[
        { appid: 400, status: "main" },
        { appid: 620, status: "secondary" },
      ]}
      completedHours={10}
      onPicksChange={onPicksChange}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Intercambiar con el secundario" }));
  await vi.waitFor(() => expect(onPicksChange).toHaveBeenCalledTimes(2));
  expect(calls).toEqual([
    { appid: 400, status: "secondary" },
    { appid: 620, status: "main" },
  ]);

  calls.length = 0;
  rerender(<Profile games={games} picks={[{ appid: 400, status: "main" }]} completedHours={10} onPicksChange={onPicksChange} />);
  fireEvent.click(await screen.findByRole("button", { name: "Pasar a secundario" }));
  await vi.waitFor(() => expect(calls).toEqual([{ appid: 400, status: "secondary" }]));
});

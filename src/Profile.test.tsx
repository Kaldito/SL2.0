import { expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import type { Pick } from "@/lib/picks";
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

test("el avatar lleva un anillo por juego, cada uno con su progreso", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "" };
  });
  const rings = () =>
    [...document.querySelectorAll<SVGElement>("header .profile-ring-arc")].map((arc) => {
      const [length, offset] = ["--ring-circumference", "--ring-offset"].map((v) => Number(arc.style.getPropertyValue(v)));
      return [arc.classList.contains("stroke-teal") ? "teal" : "ember", Math.round((1 - offset / length) * 100)];
    });
  const main: Pick = { appid: 400, status: "main" };

  // El secundario va en otra vuelta: 3 h de 12, no sus 15 h totales.
  const { rerender } = render(
    <Profile
      games={games}
      picks={[main, { appid: 620, status: "secondary", start_playtime: 720, goal_hours: 12 }]}
      completedHours={10}
    />,
  );
  await screen.findByRole("heading", { name: "Gordon" });
  expect(rings()).toEqual([["ember", 50], ["teal", 25]]);

  rerender(<Profile games={games} picks={[main]} completedHours={10} />);
  expect(rings()).toEqual([["ember", 50]]);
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

test("la pestaña Historial agrupa Rituales del Oráculo, permite ver pasos y alternar a Cronología", async () => {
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

  // Por defecto agrupa la sesión en un Ritual con el desenlace al frente y oculta las acciones de Biblioteca.
  const ritualList = await screen.findByRole("list", { name: "Rituales del Oráculo" });
  expect(ritualList.textContent).toContain("Elegiste como principal Portal");
  expect(ritualList.textContent).not.toContain("Portal 2");

  // Desplegar los pasos del ritual muestra el minuto a minuto de la sesión.
  fireEvent.click(screen.getByRole("button", { name: /Ver los 3 pasos/ }));
  const steps = within(screen.getByRole("list", { name: "Pasos del ritual" })).getAllByRole("listitem");
  expect(steps).toHaveLength(3);

  // Cambiar a Cronología muestra todas las acciones de Descubrir en orden.
  fireEvent.click(screen.getByRole("button", { name: "Cronología" }));
  const items = (await screen.findByRole("list", { name: "Historial de Descubrir" })).querySelectorAll("li");
  expect([...items].map((li) => li.querySelector("span")!.textContent)).toEqual([
    "Elegiste como principal Portal",
    "Pediste un juego secundario",
    "El Oráculo te sugirió App 999",
  ]);
});

test("un ritual cuenta una tirada por sugerencia, aunque pedir otra también guarde el descarte", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "" };
    if (cmd === "get_actions")
      return [
        { action: "play_main", appid: 400, created_at: 1_700_000_100 },
        { action: "suggest", appid: 400, created_at: 1_700_000_050 },
        { action: "skip", appid: 620, created_at: 1_700_000_050 },
        { action: "suggest", appid: 620, created_at: 1_700_000_000 },
      ];
  });
  render(<Profile games={games} picks={[]} completedHours={10} />);
  fireEvent.click(await screen.findByRole("tab", { name: "Historial" }));
  expect(await screen.findByText("2 tiradas")).toBeTruthy();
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

test("la pestaña Diario y su vista Veredictos muestran los juegos agrupados del mejor al peor y permiten inspeccionar su reseña", async () => {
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
  fireEvent.click(await screen.findByRole("tab", { name: "Diario" }));
  fireEvent.click(await screen.findByRole("tab", { name: "Veredictos" }));

  const tiers = screen.getAllByRole("region").filter((r) => /estrellas/.test(r.getAttribute("aria-label") ?? ""));
  expect(tiers.map((t) => t.getAttribute("aria-label"))).toEqual(["4.5 estrellas", "3 estrellas"]);
  expect(within(tiers[0]).getByRole("img", { name: "4.5 estrellas de 5" })).toBeTruthy();

  // Al pulsar el póster se despliega in-situ su ficha con la reseña completa.
  fireEvent.click(screen.getByRole("button", { name: "Portal 2 — 4.5 estrellas" }));
  expect(await screen.findByText("Mejor que el primero")).toBeTruthy();
});

/** Portal, terminado tres veces: sin fecha, el 9 de junio de 2019 y el 5 de marzo de 2024. */
const noon = (day: string) => new Date(`${day}T12:00`).getTime() / 1000;
const time = { review: null, goal_hours: null, played: null, started_at: null };
const finishedThrice: Pick = {
  appid: 400,
  status: "completed",
  rating: 4,
  history: [
    { ...time, id: 3, undated: true, rating: 2, finished_at: noon("2026-12-01") },
    { ...time, id: 1, rating: 5, finished_at: noon("2019-06-09"), review: "Clásico" },
    { ...time, id: 2, rating: 4, finished_at: noon("2024-03-05") },
  ],
};
const finishedOnce: Pick = {
  appid: 620,
  status: "completed",
  rating: 3,
  history: [{ ...time, id: 4, rating: 3, finished_at: noon("2024-03-20") }],
};

test("el Diario agrupa por mes cada vez que terminó un juego, filtra por histograma y deja al final las sin fecha", async () => {
  mockIPC((cmd) => (cmd === "get_profile" ? { name: "Gordon", avatar: "" } : []));
  render(<Profile games={games} picks={[finishedThrice, finishedOnce]} completedHours={10} />);
  fireEvent.click(await screen.findByRole("tab", { name: "Diario" }));

  const months = screen.getAllByRole("region").filter((r) => /2019|2024|Sin fecha/.test(r.getAttribute("aria-label")!));
  expect(months.map((m) => m.getAttribute("aria-label"))).toEqual(["marzo de 2024", "junio de 2019", "Sin fecha"]);
  const marchItems = within(months[0]).getAllByRole("listitem");
  expect(marchItems[0].textContent).toContain("20");
  expect(marchItems[0].textContent).toContain("Portal 2");
  expect(marchItems[1].textContent).toContain("5");
  expect(marchItems[1].textContent).toContain("Portal");
  expect(marchItems[1].textContent).toContain("Vuelta III");
  expect(months[1].textContent).toContain("Clásico");

  // Filtrar por el histograma Ember (5 estrellas) deja solo la entrada de 2019.
  fireEvent.click(screen.getByRole("button", { name: /5 estrellas: 1 entrada/ }));
  expect(screen.queryByRole("region", { name: "marzo de 2024" })).toBeNull();
  expect(screen.getByRole("region", { name: "junio de 2019" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));

  // Sin `onPicksChange` (perfil ajeno) no se puede editar ni agregar.
  expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Veredictos" }));
  expect(screen.queryByRole("button", { name: /Agregar otra vez/ })).toBeNull();
});

test("desde Diario y Veredictos edita, borra y agrega una vez que terminó un juego", async () => {
  const calls: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "" };
    if (cmd === "get_actions") return [];
    if (cmd.endsWith("_playthrough")) {
      calls.push([cmd, args]);
      return [];
    }
  });
  const onPicksChange = vi.fn();
  render(
    <Profile
      games={games.map((g) => ({ ...g, last_played: noon("2024-03-06") }))}
      picks={[finishedThrice, finishedOnce]}
      completedHours={10}
      onPicksChange={onPicksChange}
    />,
  );
  fireEvent.click(await screen.findByRole("tab", { name: "Diario" }));

  // Portal 2 sólo tiene una: no se puede borrar.
  fireEvent.click(screen.getByRole("button", { name: "Editar Portal 2" }));
  await screen.findByText(/Es la única vez que lo terminaste/);
  expect(screen.queryByRole("button", { name: "Borrar" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "No lo recuerdo" }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await vi.waitFor(() => expect(onPicksChange).toHaveBeenCalledTimes(1));
  expect(calls.at(-1)).toEqual([
    "save_playthrough",
    { appid: 620, id: 4, verdict: { rating: 3, review: null, finished_at: null, undated: true } },
  ]);
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(screen.getAllByRole("button", { name: "Editar Portal" })[1]);
  fireEvent.click(await screen.findByRole("button", { name: "Borrar" }));
  expect(calls).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Sí, borrar esta vez" }));
  await vi.waitFor(() => expect(calls.at(-1)).toEqual(["delete_playthrough", { appid: 400, id: 1 }]));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  fireEvent.click(screen.getByRole("tab", { name: "Veredictos" }));
  fireEvent.click(await screen.findByRole("button", { name: "Agregar otra vez que terminaste Portal" }));
  const add = await screen.findByRole("button", { name: "Agregar" });
  fireEvent.click(screen.getByRole("radio", { name: "4.5 estrellas" }));
  const date = screen.getByLabelText<HTMLInputElement>("Fecha en que lo terminaste");
  // Propone el último día que lo jugó según Steam; una fecha futura no vale.
  expect(date.value).toBe("2024-03-06");
  fireEvent.change(date, { target: { value: "2999-01-01" } });
  expect(add).toHaveProperty("disabled", true);
  fireEvent.change(date, { target: { value: "2020-02-29" } });
  fireEvent.click(add);
  await vi.waitFor(() =>
    expect(calls.at(-1)).toEqual([
      "save_playthrough",
      { appid: 400, id: null, verdict: { rating: 4.5, review: null, finished_at: noon("2020-02-29"), undated: false } },
    ]),
  );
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

test("incrusta la Cinta de Reliquias en cada tarjeta y despliega la Bóveda In-Situ con filtros y Espectro", async () => {
  const achievement = (id: string, unlocked: boolean, percent = 12.5) => ({
    id,
    name: `Logro ${id}`,
    description: unlocked ? "Hecho" : "",
    icon: `https://icons.example/${id}.jpg`,
    percent,
    unlocked,
    unlocked_at: unlocked ? 1_700_000_000 : null,
    group: id === "a" || id === "p0" ? 1 : 0,
    group_name: id === "a" || id === "p0" ? "Mi DLC" : "",
  });
  mockIPC((cmd, args) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "" };
    if (cmd === "get_achievements") {
      if ((args as { appid: number }).appid === 620) throw new Error("sin red");
      return [achievement("a", true, 3.2), ...Array.from({ length: 40 }, (_, i) => achievement(`p${i}`, false, 20 + i))];
    }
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

  // La cinta vive incrustada dentro de Principal (conseguido │ 3 próximos más probables) y el error en Secundario.
  const main = screen.getByRole("group", { name: "Principal" });
  expect(await within(main).findByText("1/41 · 2 %")).toBeTruthy();
  const ribbonButtons = within(within(main).getByRole("list", { name: "Últimos y próximos logros de Portal" })).getAllByRole("button");
  expect(ribbonButtons).toHaveLength(4);
  expect(ribbonButtons[0].getAttribute("aria-label")).toContain("Logro a");
  expect(ribbonButtons[1].getAttribute("aria-label")).toContain("Próximo objetivo: Logro p39");
  const secondary = screen.getByRole("group", { name: "Secundario" });
  expect((await within(secondary).findByRole("alert")).textContent).toContain("Portal 2");

  // Al pulsar el pill +40 se expande la Bóveda In-Situ reemplazando el díptico.
  fireEvent.click(within(main).getByRole("button", { name: /Abrir bóveda de logros de Portal/ }));
  const vault = await screen.findByRole("region", { name: "Bóveda de logros de Portal" });
  // Con DLC abre en «Por DLC»: el juego base y cada DLC, con su propio avance.
  expect(within(vault).getByRole("region", { name: "Juego base" }).textContent).toContain("0 de 39 · 0 %");
  expect(within(vault).getByRole("region", { name: "Mi DLC" }).textContent).toContain("1 de 2 · 50 %");

  fireEvent.click(within(vault).getByRole("button", { name: "Galería" }));
  expect(within(vault).getByRole("list", { name: "Lista de logros" }).querySelectorAll("li")).toHaveLength(41);

  // Filtrar por "Por conseguir" deja los 40 pendientes y muestra "Logro oculto" al inspeccionar.
  fireEvent.click(within(vault).getByRole("button", { name: /Por conseguir/ }));
  const pendingItems = within(vault).getByRole("list", { name: "Lista de logros" }).querySelectorAll("li");
  expect(pendingItems).toHaveLength(40);
  expect(within(vault).getByLabelText("Detalle del logro").textContent).toContain("Logro oculto");

  // Cambiar a "Todos" + modo "Espectro" agrupa los míticos (< 5 %).
  fireEvent.click(within(vault).getByRole("button", { name: /Todos/ }));
  fireEvent.click(within(vault).getByRole("button", { name: /Espectro/ }));
  expect(within(vault).getByRole("list", { name: /Míticos/ }).querySelectorAll("li")).toHaveLength(1);

  // Cada categoría dice cuántos tiene el usuario, sin que el filtro altere la cuenta.
  expect(within(vault).getByRole("region", { name: /Míticos/ }).textContent).toContain("1 de 1 · 100 %");
  fireEvent.click(within(vault).getByRole("button", { name: /Por conseguir/ }));
  expect(within(vault).getByRole("region", { name: /Comunes/ }).textContent).toContain("0 de 40 · 0 %");

  // Expandir abre el modal con el mismo filtro y modo; Escape sólo lo contrae, sin cerrar la bóveda.
  fireEvent.click(within(vault).getByRole("button", { name: "Expandir bóveda" }));
  const modal = await screen.findByRole("dialog", { name: "Bóveda de logros de Portal" });
  expect(within(modal).getByRole("region", { name: /Comunes/ }).querySelectorAll("li")).toHaveLength(40);
  fireEvent.keyDown(within(modal).getByRole("button", { name: "Contraer bóveda" }), { key: "Escape" });
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const card = screen.getByRole("region", { name: "Bóveda de logros de Portal" });
  expect(document.activeElement).toBe(within(card).getByRole("button", { name: "Expandir bóveda" }));

  // Volver repliega la bóveda y restaura el díptico.
  fireEvent.click(within(card).getByRole("button", { name: "Volver al escenario" }));
  expect(screen.getByRole("group", { name: "Principal" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "Secundario" })).toBeTruthy();
});

test("cuando un juego tiene 0 logros conseguidos muestra los próximos objetivos más alcanzables", async () => {
  mockIPC((cmd) => {
    if (cmd === "get_profile") return { name: "Gordon", avatar: "" };
    if (cmd === "get_achievements") {
      return [
        { id: "hard", name: "Difícil", description: "", icon: "https://icons.example/h.jpg", percent: 2.1, unlocked: false, unlocked_at: null, group: 0, group_name: "" },
        { id: "easy", name: "Fácil", description: "Empieza", icon: "https://icons.example/e.jpg", percent: 88.4, unlocked: false, unlocked_at: null, group: 0, group_name: "" },
      ];
    }
  });
  render(
    <Profile
      games={games}
      picks={[{ appid: 400, status: "main" }]}
      completedHours={10}
    />,
  );

  const main = screen.getByRole("group", { name: "Principal" });
  expect(await within(main).findByText(/Próximos objetivos/)).toBeTruthy();
  const buttons = within(within(main).getByRole("list", { name: "Próximos logros de Portal" })).getAllByRole("button");
  expect(buttons[0].getAttribute("aria-label")).toContain("Fácil");

  // Sin DLC no hay nada que agrupar: abre en Galería.
  fireEvent.click(within(main).getByRole("button", { name: /Abrir bóveda de logros de Portal/ }));
  const vault = await screen.findByRole("region", { name: "Bóveda de logros de Portal" });
  expect(within(vault).queryByRole("button", { name: "Por DLC" })).toBeNull();
  expect(within(vault).getByRole("list", { name: "Lista de logros" })).toBeTruthy();
});

import { expect, test } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import { allReleases } from "@/lib/changelog";
import { today } from "@/lib/goals";
import App from "./App";

/** La app abre en Perfil: estos tests trabajan sobre Biblioteca. */
async function openLibrary() {
  const nav = await screen.findByRole("navigation", { name: "Navegación principal" });
  fireEvent.click(within(nav).getByRole("button", { name: /Biblioteca/ }));
  return screen.findByRole("heading", { name: "Biblioteca" });
}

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
  expect(await openLibrary()).toBeTruthy();
  expect(screen.getByText("1/2")).toBeTruthy();
  expect(screen.getByText("jugados (50 %)")).toBeTruthy();
  expect(screen.getByText("en total").previousElementSibling?.textContent).toBe("9.6 h");
  const hitmanCard = screen.getByText("Hitman 2: Silent Assassin").closest("li");
  const portalCard = screen.getByText("Portal").closest("li");
  expect(hitmanCard?.textContent).toContain("Familia");
  expect(portalCard?.textContent).not.toContain("Familia");
  expect(portalCard?.textContent).toContain("9.6 h");
  expect(hitmanCard?.textContent).toContain("0 h");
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
    if (cmd === "get_picks") return null;
    throw `no debería llamarse ${cmd}`;
  });

  render(<App />);
  expect(await openLibrary()).toBeTruthy();
  expect(screen.getByText("Portal").closest("li")?.textContent).toContain("1,234.5 h");
});

test("cerrar sesión borra la sesión en Rust, deja de compartir el perfil y vuelve al botón de login", async () => {
  const calls: string[] = [];
  mockIPC((cmd) => {
    calls.push(cmd);
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [{ appid: 400, name: "Portal", owned: true, playtime: 0 }];
  });
  localStorage.setItem("shareProfile", "true");

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
  expect(await screen.findByRole("button", { name: "Iniciar sesión con Steam" })).toBeTruthy();
  expect(calls).toContain("logout");
  expect(screen.queryByText("Portal")).toBeNull();
  expect(localStorage.getItem("shareProfile")).toBe("false");
});

const names = () =>
  screen
    .getAllByRole("listitem")
    .map((li) => li.querySelector("button[aria-label^='Ver detalles de ']")?.getAttribute("aria-label")?.replace("Ver detalles de ", ""));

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
  await openLibrary();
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
  await openLibrary();
  expect(names()).toEqual(["Portal", "Hitman 2: Silent Assassin", "Team Fortress 2"]);
});

test("al bajar la meta en Ajustes avisa qué juegos se completan, deja excluir algunos y recuerda el valor", async () => {
  const marked: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_picks") return [];
    if (cmd === "mark_picks") {
      marked.push(args);
      return (args as { appids: number[] }).appids.map((appid) => ({ appid, status: "unfinished", unfinished: true }));
    }
    if (cmd === "get_library") {
      return [
        { appid: 400, name: "Portal", owned: true, playtime: 600 },
        { appid: 440, name: "Team Fortress 2", owned: true, playtime: 599 },
        { appid: 620, name: "Portal 2", owned: true, playtime: 120 },
      ];
    }
  });

  const { unmount } = render(<App />);
  await openLibrary();
  const completed = () => screen.getByText("completados").previousElementSibling?.textContent;
  expect(completed()).toBe("1");

  const input = await goalInput();
  fireEvent.change(input, { target: { value: "" } });
  fireEvent.blur(input); // un campo vacío regresa al valor de antes
  expect(input.value).toBe("10");
  fireEvent.change(input, { target: { value: "2" } });
  expect(screen.queryByText("Tu meta pasa de 10 a 2 h")).toBeNull(); // no con cada tecla
  fireEvent.blur(input);

  const dialog = await screen.findByRole("dialog", { name: "Tu meta pasa de 10 a 2 h" });
  expect(completed()).toBe("1");
  expect(within(dialog).queryByText("Portal")).toBeNull(); // ya contaba
  fireEvent.click(within(dialog).getByRole("checkbox", { name: /Portal 2/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Cambiar meta" }));
  await waitFor(() => expect(completed()).toBe("2"));
  expect(marked).toEqual([{ status: "unfinished", appids: [620] }]);
  expect(localStorage.getItem("completedHours")).toBe("2");

  unmount();
  render(<App />);
  await openLibrary();
  expect((await goalInput()).value).toBe("2");
});

/** El campo de la meta de horas, abriendo Ajustes. */
async function goalInput() {
  fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));
  const settings = await screen.findByRole("dialog", { name: "Ajustes" });
  return within(settings).getByRole<HTMLInputElement>("spinbutton", { name: "Meta de horas por juego" });
}

test("al subir la meta conserva como terminados los elegidos, salvo el principal; si falla o se cancela no la cambia", async () => {
  const marked: unknown[] = [];
  let fail = true;
  mockIPC((cmd, args) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") {
      return [
        { appid: 400, name: "Portal", owned: true, playtime: 720 },
        { appid: 440, name: "Team Fortress 2", owned: true, playtime: 660 },
        { appid: 620, name: "Portal 2", owned: true, playtime: 600 },
      ];
    }
    if (cmd === "get_picks") return [{ appid: 400, status: "main" }];
    if (cmd === "mark_picks") {
      if (fail) throw "sin conexión";
      marked.push(args);
      return [{ appid: 400, status: "main" }, ...(args as { appids: number[] }).appids.map((appid) => ({ appid, status: "completed" }))];
    }
  });
  render(<App />);
  await openLibrary();
  const completed = () => screen.getByText("completados").previousElementSibling?.textContent;
  await waitFor(() => expect(completed()).toBe("3"));

  const raise = async () => {
    const input = await goalInput();
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);
    return screen.findByRole("dialog", { name: "Tu meta pasa de 10 a 20 h" });
  };
  fireEvent.click(within(await raise()).getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(completed()).toBe("3");

  const dialog = await raise();
  expect(within(dialog).getByText(/Es tu principal/)).toBeTruthy();
  expect(within(dialog).queryByRole("checkbox", { name: /^Portal 12 h/ })).toBeNull();
  expect(within(dialog).getAllByRole("checkbox")).toHaveLength(2);
  fireEvent.click(within(dialog).getByRole("checkbox", { name: /Team Fortress 2/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Cambiar meta" }));
  expect((await within(dialog).findByRole("alert")).textContent).toContain("sin conexión");
  expect(localStorage.getItem("completedHours")).toBeNull();

  fail = false;
  fireEvent.click(within(dialog).getByRole("button", { name: "Cambiar meta" }));
  await waitFor(() => expect(completed()).toBe("1"));
  expect(marked).toEqual([{ status: "completed", appids: [620] }]);
  expect(localStorage.getItem("completedHours")).toBe("20");
});

test("la cápsula flotante refleja el juego activo en vivo, navega a Descubrir y se repliega ahí", async () => {
  let picks: { appid: number; status: string }[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") {
      return [
        { appid: 400, name: "Portal", owned: true, playtime: 360 },
        { appid: 620, name: "Portal 2", owned: true, playtime: 60 },
      ];
    }
    if (cmd === "get_picks") return picks;
    if (cmd === "set_pick") {
      const { appid, status } = args as { appid: number; status: string };
      picks = picks.filter((p) => p.appid !== appid && p.status !== status).concat({ appid, status });
      return picks;
    }
    if (cmd === "log_action") return;
  });

  render(<App />);
  await openLibrary();
  expect(await screen.findByText("Sin juego activo")).toBeTruthy();

  fireEvent.click(await screen.findByRole("button", { name: "Elegir Portal como juego principal" }));
  const capsuleButton = await screen.findByRole("button", { name: /Jugando ahora.*Portal/i });
  expect(capsuleButton.textContent).toContain("6 h / 10 h");

  fireEvent.click(capsuleButton);
  const nav = screen.getByRole("navigation", { name: "Navegación principal" });
  expect(within(nav).getByRole("button", { name: "Descubrir" }).getAttribute("aria-current")).toBe("page");
  // En Descubrir la cápsula inferior se oculta del árbol accesible para evitar redundancia.
  expect(screen.queryByRole("button", { name: /Jugando ahora.*Portal/i })).toBeNull();
});

test("los atajos de teclado cambian de vista y abren Ajustes", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [];
    if (cmd === "get_picks") return null;
    if (cmd === "list_users") return null;
  });

  render(<App />);
  await openLibrary();
  const nav = screen.getByRole("navigation", { name: "Navegación principal" });

  fireEvent.keyDown(window, { key: "4", ctrlKey: true });
  expect(within(nav).getByRole("button", { name: "Usuarios" }).getAttribute("aria-current")).toBe("page");

  fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  expect(await screen.findByRole("dialog")).toBeTruthy();
});

test("el botón de tema alterna el modo oscuro y lo guarda", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [];
    if (cmd === "get_picks") return null;
  });

  render(<App />);
  await openLibrary();
  fireEvent.click(screen.getByRole("button", { name: "Modo oscuro" }));
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  expect(localStorage.getItem("theme")).toBe("dark");

  fireEvent.click(screen.getByRole("button", { name: "Modo claro" }));
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  expect(localStorage.getItem("theme")).toBe("light");
  // Si se quedara puesta, la app perdería todas sus transiciones.
  expect(document.documentElement.classList.contains("theme-switching")).toBe(false);
});

test("Biblioteca permanece montada al cambiar a Descubrir y volver, conservando la búsqueda", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") {
      return [
        { appid: 400, name: "Portal", owned: true, playtime: 360 },
        { appid: 620, name: "Portal 2", owned: true, playtime: 60 },
        { appid: 440, name: "Team Fortress 2", owned: true, playtime: 43 },
      ];
    }
    if (cmd === "get_picks") return [];
  });

  render(<App />);
  await openLibrary();
  const search = await screen.findByRole<HTMLInputElement>("searchbox", { name: "Buscar" });
  fireEvent.change(search, { target: { value: "Portal" } });
  expect(names()).toEqual(["Portal", "Portal 2"]);

  const nav = screen.getByRole("navigation", { name: "Navegación principal" });
  fireEvent.click(within(nav).getByRole("button", { name: "Descubrir" }));
  expect(await screen.findByRole("button", { name: "Elige por mí" })).toBeTruthy();

  fireEvent.click(within(nav).getByRole("button", { name: /Biblioteca/ }));
  expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Buscar" }).value).toBe("Portal");
  expect(names()).toEqual(["Portal", "Portal 2"]);
});

test("al abrir con sesión entra en Perfil con el avatar de la cuenta", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [];
    if (cmd === "get_picks") return null;
    if (cmd === "get_profile") return { name: "Gordon", avatar: "https://avatars.example/gordon.jpg" };
  });

  render(<App />);
  expect(await screen.findByRole("heading", { name: "Gordon" })).toBeTruthy();
  const nav = screen.getByRole("navigation", { name: "Navegación principal" });
  expect(within(nav).getByRole("button", { name: "Perfil" }).getAttribute("aria-current")).toBe("page");
});

test("sólo comparte el perfil si se activa en Ajustes, y al apagarlo lo borra del servidor", async () => {
  const library = [{ appid: 400, name: "Portal", owned: false, playtime: 60 }];
  const shared: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return library;
    if (cmd === "get_picks") return [];
    if (cmd === "share_profile") shared.push((args as { shared: unknown }).shared);
  });

  render(<App />);
  await waitFor(() => expect(shared).toEqual([null]), { timeout: 3000 });

  fireEvent.click(await screen.findByRole("button", { name: "Ajustes" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("checkbox", { name: /Compartir mi perfil/ }));
  await waitFor(() => expect(shared).toEqual([null, { completed_hours: 10, games: library }]), { timeout: 3000 });
  expect(localStorage.getItem("shareProfile")).toBe("true");
});

test("abre la calificación del juego que pidió el aviso de fin de sesión", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [{ appid: 400, name: "Portal", owned: true, playtime: 600 }];
    if (cmd === "get_picks") return [{ appid: 400, status: "main" }];
  });
  localStorage.setItem("finishGame", "400");

  render(<App />);
  expect((await screen.findByRole("dialog")).textContent).toContain("Portal");
  expect(localStorage.getItem("finishGame")).toBeNull();
});

test("Ajustes abre las novedades de todas las versiones, no sólo las nuevas", async () => {
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") return [];
    if (cmd === "get_picks") return null;
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Ajustes" }));
  fireEvent.click(await screen.findByRole("button", { name: "Ver novedades" }));
  const dialog = await screen.findByRole("dialog", { name: "Novedades de SL2.0" });
  for (const { version } of allReleases) expect(within(dialog).getByText(`Versión ${version}`)).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ajustes" })).toBeNull());
});

test("con una meta de juego la cápsula dice cómo va hoy, y se pone al día mientras juegas", async () => {
  const playtime = (seconds: number) => ({
    goals: [{ day: "2026-01-01", minutes: 60, days: 4 }],
    played: [{ day: today(), appid: 400, seconds }],
  });
  mockIPC(
    (cmd) => {
      if (cmd === "restore_session") return true;
      if (cmd === "get_library") return [{ appid: 400, name: "Portal", owned: true, playtime: 60 }];
      if (cmd === "get_picks") return [{ appid: 400, status: "main" }];
      if (cmd === "get_playtime") return playtime(20 * 60);
    },
    { shouldMockEvents: true },
  );
  render(<App />);
  await openLibrary();
  expect(await screen.findByText("Hoy 20 min de 1 h")).toBeTruthy();
  await act(() => emit("playtime", playtime(3600)));
  expect(await screen.findByText("Meta de hoy cumplida")).toBeTruthy();
});

test("un trofeo del perfil abre su ficha sin salir de Perfil, muestra ahí los errores y no los deja en Biblioteca", async () => {
  let history = 0;
  mockIPC((cmd) => {
    if (cmd === "restore_session") return true;
    if (cmd === "get_library") {
      return [
        { appid: 400, name: "Portal", owned: true, playtime: 720 },
        { appid: 620, name: "Portal 2", owned: true, playtime: 900 },
      ];
    }
    if (cmd === "get_picks") return [];
    if (cmd === "get_actions") {
      history += 1;
      return [];
    }
    if (cmd === "set_pick" || cmd === "set_replayable") throw "sin conexión";
  });

  render(<App />);
  const trophies = await screen.findByRole("region", { name: "Vitrina de trofeos" });
  fireEvent.click(within(trophies).getByRole("button", { name: /^Portal \(/ }));
  let card = await screen.findByRole("dialog", { name: "Portal" });
  expect(trophies.isConnected).toBe(true);

  // Con la ficha abierta.
  fireEvent.click(within(card).getByRole("button", { name: "Volvería a jugarlo" }));
  expect((await within(card).findByRole("alert")).textContent).toContain("sin conexión");
  fireEvent.click(within(card).getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  // Ya llegó a la meta: elegirlo cierra la ficha para pedir la de esta vuelta, y si falla la reabre con el error.
  fireEvent.click(within(trophies).getByRole("button", { name: /^Portal \(/ }));
  card = await screen.findByRole("dialog", { name: "Portal" });
  expect(within(card).queryByRole("alert")).toBeNull();
  fireEvent.click(within(card).getByRole("button", { name: /Elegir como principal/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Empezar la vuelta" }));
  card = await screen.findByRole("dialog", { name: "Portal" });
  expect((await within(card).findByRole("alert")).textContent).toContain("sin conexión");
  fireEvent.click(within(card).getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  // El historial se vuelve a pedir al abrirlo, por si la ficha agregó acciones.
  const before = history;
  fireEvent.click(screen.getByRole("tab", { name: "Historial" }));
  await waitFor(() => expect(history).toBe(before + 1));

  await openLibrary();
  expect(screen.queryByRole("alert")).toBeNull();
});

import { afterEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Discover } from "./Discover";

const games = [
  { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false, playtime: 0 },
  { appid: 400, name: "Portal", owned: true, playtime: 600 },
  { appid: 620, name: "Portal 2", owned: true, playtime: 120 },
];

type Pick = {
  appid: number;
  status: string;
  unfinished?: boolean;
  replayable?: boolean;
  replay?: boolean;
  rating?: number;
  goal_hours?: number;
  start_playtime?: number;
};

/** El historial de acciones que se mandó al servidor. */
let logged: unknown[] = [];
afterEach(() => (logged = []));

/** El servidor: guarda los juegos elegidos como lo haría la D1. */
function server(picks: Pick[] | null = []) {
  const calls: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "get_picks") return picks;
    if (cmd === "log_action") return void logged.push(args);
    if (cmd === "set_pick" || cmd === "rate_game") {
      const { appid, status = "completed" } = args as Pick;
      calls.push(args);
      picks = picks!.filter((p) => p.appid !== appid).concat(status ? [{ appid, status }] : []);
      return picks;
    }
    if (cmd === "start_run") {
      const { appid, goalHours, playtime } = args as { appid: number; goalHours: number; playtime: number };
      calls.push(args);
      picks = picks!.map((p) => (p.appid === appid ? { ...p, goal_hours: goalHours, start_playtime: playtime } : p));
      return picks;
    }
    if (cmd === "set_replayable") {
      const { appid, replayable } = args as Pick;
      calls.push(args);
      picks = picks!.map((p) => (p.appid === appid ? { ...p, replayable } : p));
      return picks;
    }
  });
  return calls;
}

const random = vi.spyOn(Math, "random");
afterEach(() => random.mockReset());

test("sin unirse sólo se puede tirar otra vez, sin repetir el juego, y recuerda el filtro de la meta", async () => {
  server(null);
  random.mockReturnValue(0);

  const { unmount } = render(<Discover games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elige por mí" }));
  expect(screen.getByText("Lanzando el destino…")).toBeTruthy();
  expect(await screen.findByText("Sin jugar todavía · Familia")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /hasta el final/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /No me lo vuelvas/ })).toBeNull();
  expect(screen.getByText(/Únete a SL2.0/)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Hoy no, tira otra vez" }));
  expect(screen.getByText("Portal")).toBeTruthy();
  expect(screen.getByText("10 h jugadas")).toBeTruthy();

  fireEvent.click(screen.getByRole("checkbox", { name: /Sólo juegos que no llegan a tu meta/ }));
  expect(screen.getByText(/entre tus 2 juegos que no llegan a tu meta/)).toBeTruthy();
  unmount();
  render(<Discover games={games} completedHours={10} />);
  expect((await screen.findByRole<HTMLInputElement>("checkbox", { name: /Sólo juegos que no llegan a tu meta/ })).checked).toBe(true);
});

test("vetar guarda el juego y tira otra vez; aceptar lo deja como principal y ya no se tira por él", async () => {
  const calls = server();
  random.mockReturnValue(0);

  render(<Discover games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elige por mí" }));
  fireEvent.click(await screen.findByRole("button", { name: "No me lo vuelvas a sugerir" }));
  expect(await screen.findByText("Portal")).toBeTruthy();
  expect(screen.getByText(/entre tus 2 juegos/)).toBeTruthy();

  // Portal ya llegó a la meta (10 h): antes de aceptarlo pide la meta de esta vuelta, con la de siempre puesta.
  fireEvent.click(screen.getByRole("button", { name: "¡Me lo juego hasta el final!" }));
  fireEvent.click(await screen.findByRole("button", { name: "Empezar la vuelta" }));
  const playing = await screen.findByRole("region", { name: "Estás jugando" });
  expect(playing.textContent).toContain("Portal");
  expect(playing.textContent).toContain("0 h / 10 h en esta vuelta");
  expect(screen.queryByRole("button", { name: "Elige por mí" })).toBeNull();
  expect(calls).toEqual([
    { appid: 6850, status: "banned" },
    { appid: 400, status: "main" },
    { appid: 400, goalHours: 10, playtime: 600 },
  ]);
  await waitFor(() =>
    expect(logged).toEqual([
      { action: "suggest", appid: 6850 },
      { action: "ban", appid: 6850 },
      { action: "suggest", appid: 400 },
      { action: "play_main", appid: 400 },
    ]),
  );
});

test("con principal y secundario no se puede tirar; se puede terminar aunque no llegue a las horas de completado", async () => {
  const calls = server([
    { appid: 400, status: "main" },
    { appid: 6850, status: "banned" },
  ]);
  random.mockReturnValue(0);

  render(<Discover games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elegir un juego secundario" }));
  // Hitman está vetado y Portal es el principal: sólo queda Portal 2.
  expect(screen.getByText(/entre tus 1 juegos/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Elige por mí" }));
  fireEvent.click(await screen.findByRole("button", { name: "¡Me lo juego hasta el final!" }));

  const secondary = await screen.findByRole("region", { name: "Tu juego secundario" });
  expect(secondary.textContent).toContain("Portal 2");
  expect(screen.queryByRole("button", { name: "Elige por mí" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Elegir un juego secundario" })).toBeNull();

  const [mainDone, secondaryDone] = screen.getAllByRole<HTMLButtonElement>("button", { name: "¡Lo terminé!" });
  // Portal 2 no llega a las 10 h y aun así se puede terminar (hay juegos que duran menos).
  expect(secondaryDone.disabled).toBe(false);
  fireEvent.click(mainDone);
  fireEvent.click(await screen.findByRole("radio", { name: "1 estrella" }));
  fireEvent.click(screen.getByRole("button", { name: "Consagrar y terminar" }));
  expect(await screen.findByRole("button", { name: "Elige por mí" })).toBeTruthy();
  expect(calls.at(-1)).toEqual({ appid: 400, verdict: { rating: 1, review: null, finished_at: expect.any(Number), undated: false }, steam: false, playtime: 600 });

  fireEvent.click(screen.getByRole("button", { name: "Dejar de jugarlo" }));
  // Portal 2 vuelve a poder salir; Portal ya está terminado. No se tira solo.
  await screen.findByText(/entre tus 1 juegos/);
  expect(screen.getByRole("button", { name: "Elige por mí" })).toBeTruthy();
  expect(calls.at(-1)).toEqual({ appid: 620, status: null });
});

test("cambiar de juego lo quita y tira al instante sin repetirlo", async () => {
  const calls = server([{ appid: 6850, status: "main" }]);
  random.mockReturnValue(0);

  render(<Discover games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "Cambiar de juego" }));
  expect(await screen.findByRole("button", { name: "¡Me lo juego hasta el final!" })).toBeTruthy();
  expect(screen.getByText("Portal")).toBeTruthy();
  expect(calls).toEqual([{ appid: 6850, status: null }]);
});

test("el dado 3D, Espacio y el rastro de descartados permiten tirar, rescatar y actualizar el fondo ambiental", async () => {
  server();
  random.mockReturnValue(0);
  const ambient: (number | null)[] = [];

  render(<Discover games={games} completedHours={10} onAmbientAppChange={(id) => ambient.push(id)} />);
  // Tirada directa haciendo clic en el dado escultórico 3D
  fireEvent.click(await screen.findByRole("button", { name: "Agitar y lanzar el dado" }));
  expect(await screen.findByText("Hitman 2: Silent Assassin")).toBeTruthy();
  expect(ambient.at(-1)).toBe(6850);

  // Re-tirada con Espacio: Hitman pasa al rastro «Descartados hoy» y sale Portal
  fireEvent.keyDown(window, { code: "Space", key: " " });
  expect(screen.getByText("Portal")).toBeTruthy();
  expect(ambient.at(-1)).toBe(400);

  // Rescatar Hitman desde el rastro efímero lo devuelve a la mesa sin volver a pegarle al servidor
  fireEvent.click(screen.getByRole("button", { name: "Hitman 2: Silent Assassin" }));
  expect(screen.getByRole("heading", { level: 3, name: "Hitman 2: Silent Assassin" })).toBeTruthy();
  expect(ambient.at(-1)).toBe(6850);
});

test("un juego terminado que vuelve a jugar no se puede volver a terminar, sólo dejar", async () => {
  const calls = server([{ appid: 620, status: "main", replay: true }]);

  render(<Discover games={games} completedHours={10} />);
  const main = await screen.findByRole("region", { name: "Estás jugando" });
  expect(main.textContent).toContain("Rejugando");
  expect(screen.queryByRole("button", { name: "¡Lo terminé!" })).toBeNull();
  expect(screen.queryByText(/Podrás marcarlo como terminado/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Dejar de jugarlo" }));
  await waitFor(() => expect(calls).toEqual([{ appid: 620, status: null }]));
});

test("uno marcado «No contar como completado» entra con el filtro aunque pase de la meta", async () => {
  localStorage.setItem("skipCompleted", "true");
  // Portal pasa de la meta (10 h) pero no lo ha terminado; Portal 2 también tiene la marca, pero está vetado.
  server([
    { appid: 400, status: "unfinished", unfinished: true },
    { appid: 620, status: "banned", unfinished: true },
  ]);

  render(<Discover games={games} completedHours={10} />);
  expect(await screen.findByText(/entre tus 2 juegos que no llegan a tu meta/)).toBeTruthy();
  localStorage.removeItem("skipCompleted");
});

test("uno que volvería a jugar sale aunque esté terminado o pase la meta, con su calificación", async () => {
  localStorage.setItem("skipCompleted", "true");
  // Portal está terminado y pasa la meta; Portal 2 también tiene la marca, pero está vetado.
  server([
    { appid: 400, status: "completed", replayable: true, rating: 4 },
    { appid: 620, status: "banned", replayable: true },
  ]);
  random.mockReturnValue(0.99);

  render(<Discover games={games} completedHours={10} />);
  expect(await screen.findByText(/entre tus 2 juegos que no llegan a tu meta/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Elige por mí" }));
  expect(await screen.findByText("Ya lo terminaste")).toBeTruthy();
  expect(screen.getByRole("img", { name: "4 estrellas de 5" })).toBeTruthy();
  localStorage.removeItem("skipCompleted");
});

test("al terminarlo se puede marcar que lo volvería a jugar y vuelve a salir en Descubrir", async () => {
  const calls = server([{ appid: 400, status: "main" }]);

  render(<Discover games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "¡Lo terminé!" }));
  fireEvent.click(await screen.findByRole("radio", { name: "4 estrellas" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Volvería a jugarlo/ }));
  fireEvent.click(screen.getByRole("button", { name: "Consagrar y terminar" }));

  await screen.findByText(/entre tus 3 juegos/);
  expect(calls.slice(-2)).toEqual([
    { appid: 400, verdict: { rating: 4, review: null, finished_at: expect.any(Number), undated: false }, steam: false, playtime: 600 },
    { appid: 400, replayable: true },
  ]);
});

test("en una vuelta el progreso es el de la vuelta y dejarla pide calificarla en vez de quitarla sin más", async () => {
  // Portal (10 h en total) empezó esta vuelta con 8 h y una meta de 5 h.
  const calls = server([{ appid: 400, status: "main", replay: true, goal_hours: 5, start_playtime: 480 }]);

  render(<Discover games={games} completedHours={10} />);
  const playing = await screen.findByRole("region", { name: "Estás jugando" });
  expect(playing.textContent).toContain("Rejugando");
  expect(playing.textContent).toContain("2 h / 5 h en esta vuelta");
  expect(playing.textContent).toContain("40 %");

  fireEvent.click(screen.getByRole("button", { name: "Dejar de jugarlo" }));
  expect(await screen.findByText("¿Qué tal esta vuelta de Portal?")).toBeTruthy();
  expect(screen.getByText(/Jugaste 2 h de tu meta de 5 h/)).toBeTruthy();
  expect(calls).toEqual([]);
  fireEvent.click(screen.getByRole("radio", { name: "3 estrellas" }));
  fireEvent.click(screen.getByRole("button", { name: "Consagrar y terminar" }));
  expect(await screen.findByRole("button", { name: "Elige por mí" })).toBeTruthy();
  expect(calls).toEqual([{ appid: 400, verdict: { rating: 3, review: null, finished_at: expect.any(Number), undated: false }, steam: false, playtime: 600 }]);
});

test("la Cámara de Consagración centrada permite media estrella (0.5★), se cierra sola al terminar y deja pasar el Secundario a Principal", async () => {
  const calls = server([
    { appid: 400, status: "main" },
    { appid: 620, status: "secondary" },
  ]);

  render(<Discover games={games} completedHours={10} />);
  const [mainDone] = await screen.findAllByRole("button", { name: "¡Lo terminé!" });
  fireEvent.click(mainDone);

  // Abre la Cámara de Consagración centrada en el viewport (DialogPortal), y Escape permite cerrarla sin guardar.
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("¿Qué te pareció Portal?");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  // Reabre la Cámara, verifica media estrella (0.5★), luego prueba Obra Maestra (5★ -> Edición Foil) y consagra.
  fireEvent.click(screen.getAllByRole("button", { name: "¡Lo terminé!" })[0]);
  fireEvent.click(screen.getByRole("radio", { name: "0.5 estrellas" }));
  expect(screen.getByText("Olvidable")).toBeTruthy();
  expect(screen.getByText("0.5 / 5")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "5 estrellas" }));
  expect(screen.getByText("Obra maestra")).toBeTruthy();
  expect(screen.getByText("Edición Foil")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Consagrar y terminar" }));

  // El juego terminado desaparece solo de Descubrir sin tarjetas residuales, y el Secundario ofrece subir a Principal.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("region", { name: "Estás jugando" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Pasar a principal" }));

  const promotedMain = await screen.findByRole("region", { name: "Estás jugando" });
  expect(promotedMain.textContent).toContain("Portal 2");
  expect(calls).toEqual([
    { appid: 400, verdict: { rating: 5, review: null, finished_at: expect.any(Number), undated: false }, steam: false, playtime: 600 },
    { appid: 620, status: "main" },
  ]);
});

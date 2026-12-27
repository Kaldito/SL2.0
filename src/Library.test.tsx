import { expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Library } from "./Library";

const games = [
  { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false, playtime: 0 },
  { appid: 400, name: "Portal", owned: true, playtime: 600 },
];

type Pick = { appid: number; status: string };

/**
 * El servidor (reemplaza al que ocupaba el lugar, como la D1), el diálogo nativo, que contesta `answer`, y Steam, que
 * anota en `steam` las reseñas que se publican y se borran.
 */
function server(picks: Pick[] | null, answer = "Cambiar") {
  const asked: string[] = [];
  const saved: unknown[] = [];
  const logged: unknown[] = [];
  const steam: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "publish_steam_review" || cmd === "delete_steam_review") return void steam.push({ cmd, ...args });
    if (cmd === "get_picks") return picks;
    if (cmd === "log_action") return void logged.push(args);
    if (cmd === "plugin:dialog|message") {
      asked.push((args as { message: string }).message);
      return answer;
    }
    if (cmd === "set_pick") {
      const { appid, status } = args as Pick;
      saved.push(args);
      picks = picks!.filter((p) => p.appid !== appid && p.status !== status).concat(status ? { appid, status } : []);
      return picks;
    }
    if (cmd === "set_sidelined") {
      const { appid, sidelined } = args as { appid: number; sidelined: boolean };
      saved.push(args);
      picks = picks!.filter((p) => p.appid !== appid).concat(sidelined ? ({ appid, status: "sidelined", sidelined } as Pick) : []);
      return picks;
    }
    if (cmd === "start_run") {
      const { appid, goalHours, playtime } = args as { appid: number; goalHours: number; playtime: number };
      saved.push(args);
      picks = picks!.map((p) => (p.appid === appid ? ({ ...p, goal_hours: goalHours, start_playtime: playtime } as Pick) : p));
      return picks;
    }
    if (cmd === "set_replayable") {
      const { appid, replayable } = args as { appid: number; replayable: boolean };
      saved.push(args);
      // Como la D1: sin otro estado, sale como `unfinished` sin la marca `unfinished`.
      picks = picks!.filter((p) => p.appid !== appid).concat(replayable ? ({ appid, status: "unfinished", replayable } as Pick) : []);
      return picks;
    }
    if (cmd === "rate_game") {
      const { appid, verdict, steam } = args as { appid: number; verdict: { rating: number; review: string | null }; steam: boolean };
      saved.push(args);
      picks = picks!.filter((p) => p.appid !== appid).concat({ appid, status: "completed", ...verdict, steam } as Pick);
      return picks;
    }
  });
  return { asked, saved, logged, steam };
}

test("con el lugar libre elige el juego sin preguntar y lo guarda en el historial", async () => {
  const { asked, saved, logged } = server([]);

  render(<Library games={games} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elegir Portal como juego secundario" }));
  // Portal ya llegó a la meta (10 h): pide la meta de esta vuelta.
  fireEvent.click(await screen.findByRole("button", { name: "Empezar la vuelta" }));
  // El que ocupa el lugar lleva la etiqueta en vez del botón.
  await waitFor(() => expect(screen.queryByRole("button", { name: "Elegir Portal como juego secundario" })).toBeNull());
  expect(asked).toEqual([]);
  expect(saved).toEqual([{ appid: 400, status: "secondary" }, { appid: 400, goalHours: 10, playtime: 600 }]);
  await waitFor(() => expect(logged).toEqual([{ action: "library_secondary", appid: 400 }]));
});

test("si ya había un principal pide confirmación antes de reemplazarlo", async () => {
  const { asked, saved, logged } = server([{ appid: 6850, status: "main" }]);

  render(<Library games={games} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elegir Portal como juego principal" }));
  fireEvent.click(await screen.findByRole("button", { name: "Empezar la vuelta" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Elegir Portal como juego principal" })).toBeNull());
  expect(screen.getByRole("button", { name: "Elegir Hitman 2: Silent Assassin como juego principal" })).toBeTruthy();
  expect(asked).toEqual(["Tu juego principal es Hitman 2: Silent Assassin. ¿Lo cambias por Portal?"]);
  expect(saved).toEqual([{ appid: 400, status: "main" }, { appid: 400, goalHours: 10, playtime: 600 }]);
  await waitFor(() => expect(logged).toEqual([{ action: "library_main", appid: 400 }]));
});

test("si cancela la confirmación no cambia nada", async () => {
  const { asked, saved, logged } = server([{ appid: 6850, status: "main" }], "Cancelar");

  render(<Library games={games} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elegir Portal como juego principal" }));
  await waitFor(() => expect(asked).toHaveLength(1));
  expect(screen.queryByRole("button", { name: "Elegir Hitman 2: Silent Assassin como juego principal" })).toBeNull();
  expect(saved).toEqual([]);
  expect(logged).toEqual([]);
});

test("sin unirse al servidor no se puede elegir", async () => {
  server(null);

  render(<Library games={games} />);
  await screen.findByText("Portal");
  await waitFor(() => expect(screen.queryAllByRole("button", { name: /^Elegir .* como juego/ })).toEqual([]));
});

test("la búsqueda filtra por nombre sin importar mayúsculas ni acentos", async () => {
  server([]);

  render(<Library games={[...games, { appid: 1, name: "Pokémon", owned: true, playtime: 0 }]} />);
  fireEvent.change(await screen.findByRole("searchbox", { name: "Buscar" }), { target: { value: " POKEMON" } });
  expect(screen.getByText("Pokémon")).toBeTruthy();
  expect(screen.queryByText("Portal")).toBeNull();
});

test("filtra por categoría y alterna entre portadas y lista recordando la vista", async () => {
  server([{ appid: 400, status: "completed" } as Pick]);

  const { unmount } = render(<Library games={games} completedHours={10} />);
  await screen.findByText("Portal");

  fireEvent.click(screen.getByRole("button", { name: /Familia/i }));
  expect(screen.getByText("Hitman 2: Silent Assassin")).toBeTruthy();
  expect(screen.queryByText("Portal")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Completados/i }));
  expect(screen.getByText("Portal")).toBeTruthy();
  expect(screen.queryByText("Hitman 2: Silent Assassin")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Vista en lista" }));
  expect(screen.getByRole("button", { name: "Vista en lista" }).getAttribute("aria-pressed")).toBe("true");

  unmount();
  render(<Library games={games} completedHours={10} />);
  expect(screen.getByRole("button", { name: "Vista en lista" }).getAttribute("aria-pressed")).toBe("true");
});

test("llegar a la meta de horas completa el juego, y fuera de juego lo saca de completados, con su propio filtro, y se puede revertir", async () => {
  const { saved } = server([]);

  render(<Library games={games} completedHours={10} />);
  await screen.findByText("Portal");
  // Tiene 10 h, justo la meta.
  expect(screen.getByRole("button", { name: /Completados/ }).textContent).toContain("1");
  expect(screen.getByRole("button", { name: /En curso/ }).textContent).toContain("0");
  expect(screen.queryByRole("button", { name: /Fuera de juego/ })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Ver detalles de Portal" }));
  fireEvent.click(await screen.findByRole("button", { name: "Fuera de juego" }));
  await screen.findByRole("button", { name: "Volver a contarlo" });
  expect(screen.queryByRole("button", { name: "Calificar" })).toBeNull();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  expect(screen.getByRole("button", { name: /Completados/ }).textContent).toContain("0");
  expect(screen.getByRole("button", { name: /En curso/ }).textContent).toContain("0");
  expect(screen.getByRole("button", { name: /Sin jugar/ }).textContent).toContain("1");
  fireEvent.click(screen.getByRole("button", { name: /Fuera de juego/ }));
  expect(screen.getByText("Portal")).toBeTruthy();
  expect(screen.queryByText("Hitman 2: Silent Assassin")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Ver detalles de Portal" }));
  fireEvent.click(await screen.findByRole("button", { name: "Volver a contarlo" }));
  await screen.findByRole("button", { name: "Fuera de juego" });
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // Sin juegos fuera de juego, el filtro desaparece y vuelve a Todos.
  expect(screen.queryByRole("button", { name: /Fuera de juego/ })).toBeNull();
  expect(screen.getByText("Hitman 2: Silent Assassin")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Completados/ }).textContent).toContain("1");
  expect(saved).toEqual([
    { appid: 400, sidelined: true },
    { appid: 400, sidelined: false },
  ]);
});

test("Quick Look abre los detalles de un juego que alcanzó la meta y deja calificarlo como terminado", async () => {
  const { saved } = server([]);

  render(<Library games={games} completedHours={10} />);
  await screen.findByText("Portal");

  fireEvent.click(screen.getByRole("button", { name: "Ver detalles de Portal" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Portal");
  expect(dialog.textContent).toContain("10 h");
  expect(dialog.textContent).toContain("Meta de 10 h alcanzada.");
  expect(screen.queryByRole("button", { name: "Calificar" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "¡Lo terminé!" }));
  fireEvent.click(await screen.findByRole("radio", { name: "5 estrellas" }));
  fireEvent.click(screen.getByRole("button", { name: "Consagrar y terminar" }));
  await screen.findByRole("button", { name: "Desmarcar terminado" });
  expect(saved).toEqual([{ appid: 400, verdict: { rating: 5, review: null, finished_at: null, undated: true }, steam: false, playtime: 600 }]);
  expect(screen.getByRole("img", { name: "5 estrellas de 5" })).toBeTruthy();
});

test("uno que llegó a la meta se puede excluir de completados, y desmarcar un terminado también lo excluye", async () => {
  let picks: object[] = [];
  const saved: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "get_picks") return picks;
    if (cmd !== "set_unfinished" && cmd !== "set_pick") return;
    saved.push(args);
    if (cmd === "set_unfinished") {
      picks = (args as { unfinished: boolean }).unfinished ? [{ appid: 400, status: "unfinished", unfinished: true }] : [];
    }
    return picks;
  });
  const completed = () => screen.getByRole("button", { name: /Completados/, hidden: true }).textContent;

  const { unmount } = render(<Library games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "Ver detalles de Portal" }));
  expect(completed()).toContain("1");
  fireEvent.click(await screen.findByRole("button", { name: "No contar como completado" }));
  await waitFor(() => expect(completed()).toContain("0"));
  expect(screen.getByRole("dialog").textContent).toContain("Elegiste que no cuente como completado.");
  fireEvent.click(screen.getByRole("button", { name: "No contar como completado" }));
  await waitFor(() => expect(completed()).toContain("1"));
  unmount();

  picks = [{ appid: 400, status: "completed" }];
  saved.length = 0;
  render(<Library games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "Ver detalles de Portal" }));
  fireEvent.click(await screen.findByRole("button", { name: "Desmarcar terminado" }));
  fireEvent.click(await screen.findByRole("button", { name: /Desmarcar y borrar/ }));
  await waitFor(() => expect(completed()).toContain("0"));
  expect(saved).toEqual([{ appid: 400, unfinished: true }, { appid: 400, status: null }]);
});

test("con clic derecho se puede marcar terminado un juego por debajo de la meta y desmarcarlo", async () => {
  const { saved, logged, steam } = server([]);

  render(<Library games={games} completedHours={10} />);
  await screen.findByText("Portal");

  fireEvent.contextMenu(screen.getByRole("button", { name: "Ver detalles de Hitman 2: Silent Assassin" }));
  fireEvent.click(await screen.findByRole("button", { name: "¡Lo terminé!" }));

  // Obliga a calificarlo: sin estrellas no se puede guardar, y cancelar no lo marca.
  const save = await screen.findByRole<HTMLButtonElement>("button", { name: "Consagrar y terminar" });
  // Es de la familia: Steam no deja reseñarlo.
  expect(screen.queryByRole("button", { name: "Publicar en Steam" })).toBeNull();
  expect(save.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Consagrar y terminar" })).toBeNull());
  expect(saved).toEqual([]);

  fireEvent.click(screen.getByRole("button", { name: "¡Lo terminé!" }));
  fireEvent.click(await screen.findByRole("radio", { name: "3.5 estrellas" }));
  fireEvent.change(screen.getByLabelText(/Reseña/), { target: { value: "  Corto pero bueno " } });
  fireEvent.click(screen.getByRole("button", { name: "Consagrar y terminar" }));
  await screen.findByRole("button", { name: "Desmarcar terminado" });
  expect(screen.queryByRole("button", { name: "Vetar de Descubrir" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Desmarcar terminado" }));

  // Antes avisa lo que se borra; cancelar no lo desmarca.
  const lost = await screen.findByRole("list", { name: "Lo que se borrará" });
  expect(lost.textContent).toContain("Corto pero bueno");
  expect(lost.textContent).not.toContain("Steam");
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("list", { name: "Lo que se borrará" })).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Desmarcar terminado" }));
  fireEvent.click(await screen.findByRole("button", { name: "Desmarcar y borrar" }));
  await waitFor(() =>
    expect(saved).toEqual([
      { appid: 6850, verdict: { rating: 3.5, review: "Corto pero bueno", finished_at: null, undated: true }, steam: false, playtime: 0 },
      { appid: 6850, status: null },
    ]),
  );
  expect(logged).toEqual([{ action: "complete", appid: 6850 }]);
  expect(steam).toEqual([]);
});

test("publica la reseña en Steam de un juego propio y la borra de Steam al desmarcarlo", async () => {
  const { saved, steam } = server([]);

  render(<Library games={games} completedHours={100} />);
  fireEvent.contextMenu(await screen.findByRole("button", { name: "Ver detalles de Portal" }));
  fireEvent.click(await screen.findByRole("button", { name: "¡Lo terminé!" }));

  // Steam pide texto y el pulgar.
  const publish = await screen.findByRole<HTMLButtonElement>("button", { name: "Publicar en Steam" });
  fireEvent.click(screen.getByRole("radio", { name: "4 estrellas" }));
  fireEvent.change(screen.getByLabelText(/Reseña/), { target: { value: "Clásico " } });
  expect(publish.disabled).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: "Lo recomiendo" }));
  fireEvent.click(publish);

  await screen.findByRole("button", { name: "Desmarcar terminado" });
  expect(steam).toEqual([{ cmd: "publish_steam_review", appid: 400, review: "Clásico", rating: 4, recommended: true }]);
  expect(saved).toEqual([{ appid: 400, verdict: { rating: 4, review: "Clásico", finished_at: null, undated: true }, steam: true, playtime: 600 }]);

  fireEvent.click(screen.getByRole("button", { name: "Desmarcar terminado" }));
  expect((await screen.findByRole("list", { name: "Lo que se borrará" })).textContent).toContain(
    "Tu reseña pública en Steam",
  );
  fireEvent.click(screen.getByRole("button", { name: "Desmarcar y borrar" }));
  await waitFor(() => expect(saved.at(-1)).toEqual({ appid: 400, status: null }));
  expect(steam.at(-1)).toEqual({ cmd: "delete_steam_review", appid: 400 });
});

test("virtualiza bibliotecas grandes y sólo monta las filas cercanas al viewport", async () => {
  server([]);
  const manyGames = Array.from({ length: 400 }, (_, i) => ({
    appid: i + 1,
    name: `Juego ${String(i + 1).padStart(3, "0")}`,
    owned: true,
    playtime: i * 10,
  }));

  const originalGetComputedStyle = window.getComputedStyle;
  window.getComputedStyle = ((el: Element, pseudo?: string | null) => {
    const style = originalGetComputedStyle(el, pseudo);
    if (el.tagName === "UL" && el.getAttribute("aria-label") === "Juegos de la biblioteca") {
      return new Proxy(style, {
        get(target, prop) {
          if (prop === "gridTemplateColumns") return "180px 180px 180px 180px 180px";
          if (prop === "rowGap") return "14px";
          const val = Reflect.get(target, prop);
          return typeof val === "function" ? val.bind(target) : val;
        },
      });
    }
    return style;
  }) as typeof window.getComputedStyle;

  try {
    const { container } = render(
      <div data-scroll-container="" style={{ height: 800, overflowY: "auto" }}>
        <Library games={manyGames} />
      </div>,
    );

    const scrollEl = container.querySelector<HTMLElement>("[data-scroll-container]")!;
    const listEl = await screen.findByRole("list", { name: "Juegos de la biblioteca" });

    Object.defineProperty(scrollEl, "clientHeight", { configurable: true, value: 800 });
    scrollEl.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
    listEl.getBoundingClientRect = () => new DOMRect(0, 200, 956, 20000);

    // Dispara re-medición tras asignar geometría real del viewport.
    fireEvent(window, new Event("resize"));

    await waitFor(() => {
      const renderedItems = screen.getAllByRole("listitem");
      expect(renderedItems.length).toBeGreaterThan(0);
      expect(renderedItems.length).toBeLessThan(60);
    });
    expect(Number.parseInt(listEl.style.paddingBottom, 10)).toBeGreaterThan(10000);

    // Al desplazarse hacia abajo monta los juegos de esa zona y agrega paddingTop.
    Object.defineProperty(scrollEl, "scrollTop", { configurable: true, writable: true, value: 5000 });
    fireEvent.scroll(scrollEl);

    await waitFor(() => {
      expect(Number.parseInt(listEl.style.paddingTop, 10)).toBeGreaterThan(2000);
    });
    expect(screen.queryByRole("button", { name: "Ver detalles de Juego 001" })).toBeNull();
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
  }
});

test("uno terminado que vuelve a jugar como principal conserva su calificación y no se vuelve a terminar", async () => {
  const { saved } = server([{ appid: 6850, status: "main", replay: true, rating: 4 } as Pick]);

  render(<Library games={games} completedHours={100} />);
  fireEvent.contextMenu(await screen.findByRole("button", { name: "Ver detalles de Hitman 2: Silent Assassin" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Rejugando");
  expect(dialog.textContent).toContain("lo estás volviendo a jugar");
  expect(screen.getByRole("img", { name: "4 estrellas de 5" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "¡Lo terminé!" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Desmarcar terminado" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Dejar de jugarlo" }));
  await waitFor(() => expect(saved).toEqual([{ appid: 6850, status: null }]));
});

test("El Relicario activa el modo Overdrive al superar 1.5x la meta y luce la reseña guardada", async () => {
  server([
    {
      appid: 367520,
      status: "completed",
      rating: 5,
      review: "Una obra maestra subterránea.",
    } as Pick,
  ]);

  render(
    <Library
      games={[{ appid: 367520, name: "Hollow Knight", owned: true, playtime: 16146 }]}
      completedHours={10}
    />,
  );

  fireEvent.contextMenu(await screen.findByRole("button", { name: "Ver detalles de Hollow Knight" }), {
    clientX: 180,
    clientY: 420,
  });
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Overdrive · 26.9× meta");
  expect(dialog.textContent).toContain("+259.1 h");
  expect(dialog.textContent).toContain("Una obra maestra subterránea.");
});

test("dentro del Relicario el Duelo de Relevo reemplaza al juego activo in-glass sin abrir confirm() nativo", async () => {
  const { asked, saved, logged } = server([{ appid: 6850, status: "main" }]);

  render(<Library games={games} />);
  fireEvent.contextMenu(await screen.findByRole("button", { name: "Ver detalles de Portal" }));
  const dialog = await screen.findByRole("dialog");

  fireEvent.click(within(dialog).getByRole("button", { name: /Elegir como principal/i }));
  expect(dialog.textContent).toContain("Duelo de relevo");
  expect(dialog.textContent).toContain("Hitman 2: Silent Assassin");
  expect(asked).toEqual([]);

  // Cancelar regresa al altar sin guardar nada.
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  expect(saved).toEqual([]);

  // Confirmar relevo guarda el cambio sin diálogo nativo del SO.
  fireEvent.click(within(dialog).getByRole("button", { name: /Elegir como principal/i }));
  fireEvent.click(within(dialog).getByRole("button", { name: /Confirmar relevo/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Empezar la vuelta" }));
  await waitFor(() => expect(saved).toEqual([{ appid: 400, status: "main" }, { appid: 400, goalHours: 10, playtime: 600 }]));
  expect(asked).toEqual([]);
  await waitFor(() => expect(logged).toEqual([{ action: "library_main", appid: 400 }]));
});

test("Hold-to-Veto ignora toques cortos accidentales y sella el veto al mantener pulsado 650ms", async () => {
  const { saved, logged } = server([]);
  let now = 1000;
  const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => now);
  const rafQueue: FrameRequestCallback[] = [];
  const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });

  try {
    render(<Library games={games} completedHours={10} />);
    fireEvent.contextMenu(await screen.findByRole("button", { name: "Ver detalles de Hitman 2: Silent Assassin" }));
    const dialog = await screen.findByRole("dialog");
    const vetoBtn = within(dialog).getByRole("button", { name: "Vetar de Descubrir" });

    // Toque corto (< 650ms): no veta y muestra aviso táctil.
    fireEvent.pointerDown(vetoBtn, { button: 0 });
    now = 1180;
    fireEvent.pointerUp(vetoBtn);
    expect(saved).toEqual([]);
    expect(vetoBtn.textContent).toContain("Mantén pulsado 0.6s");

    // Mantener pulsado >= 650ms: completa el barrido y veta el título.
    rafQueue.length = 0;
    now = 2000;
    fireEvent.pointerDown(vetoBtn, { button: 0 });
    now = 2700;
    act(() => {
      const next = rafQueue.shift();
      next?.(now);
    });

    await waitFor(() => expect(saved).toEqual([{ appid: 6850, status: "banned" }]));
    await waitFor(() => expect(logged).toEqual([{ action: "ban", appid: 6850 }]));
  } finally {
    nowSpy.mockRestore();
    rafSpy.mockRestore();
  }
});

test("uno terminado se puede marcar como «volvería a jugarlo»", async () => {
  const { saved } = server([{ appid: 400, status: "completed" } as Pick]);

  render(<Library games={games} completedHours={10} />);
  fireEvent.click(await screen.findByRole("button", { name: "Ver detalles de Portal" }));
  const replay = await screen.findByRole("button", { name: "Volvería a jugarlo" });
  expect(replay.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(replay);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Volvería a jugarlo" }).getAttribute("aria-pressed")).toBe("true"),
  );
  expect(saved).toEqual([{ appid: 400, replayable: true }]);
});

test("reemplazar a uno que está en una vuelta primero pide cerrarla con su calificación y luego la meta del nuevo", async () => {
  const { saved } = server([{ appid: 6850, status: "main", goal_hours: 5, start_playtime: 0 } as Pick]);

  render(<Library games={games} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elegir Portal como juego principal" }));
  expect(await screen.findByText("¿Qué tal esta vuelta de Hitman 2: Silent Assassin?")).toBeTruthy();
  expect(saved).toEqual([]);
  fireEvent.click(screen.getByRole("radio", { name: "2 estrellas" }));
  fireEvent.click(screen.getByRole("button", { name: "Consagrar y terminar" }));
  fireEvent.click(await screen.findByRole("button", { name: "Empezar la vuelta" }));
  await waitFor(() =>
    expect(saved).toEqual([
      { appid: 6850, verdict: { rating: 2, review: null, finished_at: expect.any(Number), undated: false }, steam: false, playtime: 0 },
      { appid: 400, status: "main" },
      { appid: 400, goalHours: 10, playtime: 600 },
    ]),
  );
});

test("Hold-to-Seal carga el filamento perimetral al mantener 520ms, enfría si se suelta a mitad y activa Foil + Afterglow en obras maestras", async () => {
  const { saved } = server([]);
  let now = 1000;
  const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => now);
  const rafQueue: FrameRequestCallback[] = [];
  const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });

  try {
    const { container } = render(<Library games={games} completedHours={10} />);
    // Asegura vista en cuadrícula de portadas para verificar Foil y Afterglow sobre GamePosterCard.
    const gridToggle = await screen.findByRole("button", { name: "Vista en cuadrícula" });
    if (gridToggle.getAttribute("aria-pressed") !== "true") {
      fireEvent.click(gridToggle);
    }
    fireEvent.contextMenu(await screen.findByRole("button", { name: "Ver detalles de Hitman 2: Silent Assassin" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "¡Lo terminé!" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "5 estrellas" }));

    const sealBtn = within(dialog).getByRole("button", { name: "Consagrar y terminar" });

    // Soltar a mitad de forja (320ms): enfría el sello sin guardar por error.
    fireEvent.pointerDown(sealBtn, { button: 0 });
    now = 1320;
    fireEvent.pointerUp(sealBtn);
    expect(saved).toEqual([]);
    expect(sealBtn.textContent).toContain("Mantén 0.5s o pulsa");

    // Mantener pulsado >= 520ms: completa el circuito de oro líquido y consagra el Monolito.
    rafQueue.length = 0;
    now = 2000;
    fireEvent.pointerDown(sealBtn, { button: 0 });
    now = 2560;
    act(() => {
      const next = rafQueue.shift();
      next?.(now);
    });

    await waitFor(() =>
      expect(saved).toEqual([{ appid: 6850, verdict: { rating: 5, review: null, finished_at: null, undated: true }, steam: false, playtime: 0 }]),
    );
    expect(within(dialog).getByRole("status").textContent).toContain("¡Juego terminado!");

    // Al cerrar El Relicario, la portada en la estantería recibe el pulso Afterglow y queda marcada como Edición Foil.
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const foilPoster = container.querySelector("[data-foil='true']");
    expect(foilPoster).toBeTruthy();
    expect(foilPoster?.className).toContain("library-afterglow");
  } finally {
    nowSpy.mockRestore();
    rafSpy.mockRestore();
  }
});

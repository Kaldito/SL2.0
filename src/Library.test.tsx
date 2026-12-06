import { expect, test } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Library } from "./Library";

const games = [
  { appid: 6850, name: "Hitman 2: Silent Assassin", owned: false, playtime: 0 },
  { appid: 400, name: "Portal", owned: true, playtime: 600 },
];

type Pick = { appid: number; status: string };

/** El servidor (reemplaza al que ocupaba el lugar, como la D1) y el diálogo nativo, que contesta `answer`. */
function server(picks: Pick[] | null, answer = "Cambiar") {
  const asked: string[] = [];
  const saved: unknown[] = [];
  const logged: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd === "get_picks") return picks;
    if (cmd === "log_action") return void logged.push(args);
    if (cmd === "plugin:dialog|message") {
      asked.push((args as { message: string }).message);
      return answer;
    }
    if (cmd === "set_pick") {
      const { appid, status } = args as Pick;
      saved.push(args);
      picks = picks!.filter((p) => p.appid !== appid && p.status !== status).concat({ appid, status });
      return picks;
    }
  });
  return { asked, saved, logged };
}

test("con el lugar libre elige el juego sin preguntar y lo guarda en el historial", async () => {
  const { asked, saved, logged } = server([]);

  render(<Library games={games} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elegir Portal como juego secundario" }));
  // El que ocupa el lugar lleva la etiqueta en vez del botón.
  await waitFor(() => expect(screen.queryByRole("button", { name: "Elegir Portal como juego secundario" })).toBeNull());
  expect(asked).toEqual([]);
  expect(saved).toEqual([{ appid: 400, status: "secondary" }]);
  await waitFor(() => expect(logged).toEqual([{ action: "library_secondary", appid: 400 }]));
});

test("si ya había un principal pide confirmación antes de reemplazarlo", async () => {
  const { asked, saved, logged } = server([{ appid: 6850, status: "main" }]);

  render(<Library games={games} />);
  fireEvent.click(await screen.findByRole("button", { name: "Elegir Portal como juego principal" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Elegir Portal como juego principal" })).toBeNull());
  expect(screen.getByRole("button", { name: "Elegir Hitman 2: Silent Assassin como juego principal" })).toBeTruthy();
  expect(asked).toEqual(["Tu juego principal es Hitman 2: Silent Assassin. ¿Lo cambias por Portal?"]);
  expect(saved).toEqual([{ appid: 400, status: "main" }]);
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
  server([]);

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

test("Quick Look abre los detalles del juego y no ofrece terminar ni vetar uno que ya alcanzó la meta", async () => {
  server([]);

  render(<Library games={games} completedHours={10} />);
  await screen.findByText("Portal");

  fireEvent.click(screen.getByRole("button", { name: "Ver detalles de Portal" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Portal");
  expect(dialog.textContent).toContain("10 h");
  expect(screen.queryByRole("button", { name: "¡Lo terminé!" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Vetar de Descubrir" })).toBeNull();
});

test("con clic derecho se puede marcar terminado un juego por debajo de la meta y desmarcarlo", async () => {
  const { saved, logged } = server([]);

  render(<Library games={games} completedHours={10} />);
  await screen.findByText("Portal");

  fireEvent.contextMenu(screen.getByRole("button", { name: "Ver detalles de Hitman 2: Silent Assassin" }));
  fireEvent.click(await screen.findByRole("button", { name: "¡Lo terminé!" }));
  await screen.findByRole("button", { name: "Desmarcar terminado" });
  expect(screen.queryByRole("button", { name: "Vetar de Descubrir" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Desmarcar terminado" }));
  await waitFor(() =>
    expect(saved).toEqual([
      { appid: 6850, status: "completed" },
      { appid: 6850, status: null },
    ]),
  );
  expect(logged).toEqual([{ action: "complete", appid: 6850 }]);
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

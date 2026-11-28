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
  await waitFor(() => expect(screen.queryAllByRole("button")).toEqual([]));
});

test("la búsqueda filtra por nombre sin importar mayúsculas ni acentos", async () => {
  server([]);

  render(<Library games={[...games, { appid: 1, name: "Pokémon", owned: true, playtime: 0 }]} />);
  fireEvent.change(await screen.findByRole("searchbox", { name: "Buscar" }), { target: { value: " POKEMON" } });
  expect(screen.getByText("Pokémon")).toBeTruthy();
  expect(screen.queryByText("Portal")).toBeNull();
});

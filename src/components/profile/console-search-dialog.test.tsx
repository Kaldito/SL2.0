import { expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { ConsoleSearchDialog } from "./console-search-dialog";

test("Enter no elige un resultado de la búsqueda anterior", async () => {
  mockIPC((cmd, args) => {
    if (cmd !== "search_console") return null;
    const { query } = args as { query: string };
    return [{ igdb_id: query === "halo" ? 1 : 2, name: `Juego ${query}`, cover: null, year: 2020 }];
  });
  const onSelect = vi.fn();
  render(<ConsoleSearchDialog open onClose={() => {}} onSelect={onSelect} />);
  const search = await screen.findByLabelText("Buscar juego de consola");

  fireEvent.change(search, { target: { value: "halo" } });
  await screen.findByRole("heading", { name: "Juego halo" });
  fireEvent.change(search, { target: { value: "zelda" } });
  fireEvent.keyDown(search, { key: "Enter" });
  expect(onSelect).not.toHaveBeenCalled();

  await screen.findByRole("heading", { name: "Juego zelda" });
  fireEvent.keyDown(search, { key: "Enter" });
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: "Juego zelda" }));
});

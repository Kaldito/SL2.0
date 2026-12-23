import { expect, test } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { PosterArtwork } from "./game-artwork";

test("si la URL fija no existe, usa la portada que da la tienda", async () => {
  const poster = "https://cdn.test/3527290/480bd8/library_600x900.jpg?t=1";
  const asked: unknown[] = [];
  mockIPC((cmd, args) => {
    if (cmd !== "get_art") return;
    asked.push(args);
    return { poster, header: null, capsule: null, hero: null };
  });
  const { container } = render(<PosterArtwork appid={3527290} name="PEAK" />);
  const img = () => container.querySelector("img");

  expect(img()!.src).toMatch(/\/3527290\/library_600x900\.jpg$/);
  expect(asked).toEqual([]);
  fireEvent.error(img()!);

  await waitFor(() => expect(img()!.src).toBe(poster));
  expect(img()!.className).toContain("object-cover");
  expect(asked).toEqual([{ appid: 3527290 }]);
});

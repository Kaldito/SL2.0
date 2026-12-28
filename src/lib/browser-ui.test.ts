import { fireEvent } from "@testing-library/react";
import { afterEach, beforeAll, expect, test } from "vitest";
import { blockBrowserUi } from "./browser-ui";

beforeAll(blockBrowserUi);
afterEach(() => document.body.replaceChildren());

// `fireEvent` devuelve false si alguien llamó a preventDefault.
const allowed = (init: KeyboardEventInit) => fireEvent.keyDown(document.body, init);

test("bloquea los atajos del navegador", () => {
  for (const key of ["r", "p", "j", "s", "f", "g"]) expect(allowed({ key, ctrlKey: true }), key).toBe(false);
  for (const key of ["F3", "F5", "F7"]) expect(allowed({ key }), key).toBe(false);
  expect(allowed({ key: "P", ctrlKey: true, shiftKey: true })).toBe(false);
});

test("deja escribir, copiar y pegar", () => {
  for (const key of ["a", "c", "v", "x", "z"]) expect(allowed({ key, ctrlKey: true }), key).toBe(true);
  expect(allowed({ key: "r" })).toBe(true);
  expect(allowed({ key: "r", ctrlKey: true, altKey: true })).toBe(true);
});

test("el clic derecho sólo abre el menú en los textos largos", () => {
  const input = document.body.appendChild(document.createElement("input"));
  const textarea = document.body.appendChild(document.createElement("textarea"));
  expect(fireEvent.contextMenu(document.body)).toBe(false);
  expect(fireEvent.contextMenu(input)).toBe(false);
  expect(fireEvent.contextMenu(textarea)).toBe(true);
});

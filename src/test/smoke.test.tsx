import { expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { mockIPC } from "@tauri-apps/api/mocks";
import { Button } from "@/components/ui/button";

test("renderiza componentes con el alias @", () => {
  render(<Button>Jugar</Button>);
  expect(screen.getByRole("button", { name: "Jugar" })).toBeTruthy();
});

test("mockIPC intercepta invoke()", async () => {
  mockIPC((cmd, args) => (cmd === "saludar" ? `hola ${(args as { nombre: string }).nombre}` : undefined));
  await expect(invoke("saludar", { nombre: "Dante" })).resolves.toBe("hola Dante");
});

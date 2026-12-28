import { expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { SettingsDialog } from "@/components/settings-dialog";

function openSettings(onCompletedHoursChange = (_: number) => {}) {
  render(
    <SettingsDialog
      open
      onOpenChange={() => {}}
      dark
      onSetDark={() => {}}
      completedHours={10}
      onCompletedHoursChange={onCompletedHoursChange}
      shareProfile={false}
      onShareProfileChange={() => {}}
      onOpenNews={() => {}}
      onLogout={() => {}}
    />,
  );
  return screen.getByRole<HTMLInputElement>("checkbox", { name: /Abrir al encender la PC/ });
}

test("el inicio con Windows muestra lo que hay en el sistema y se puede apagar", async () => {
  let enabled = true;
  mockIPC((cmd, args) => {
    if (cmd === "get_autostart") return enabled;
    if (cmd === "set_autostart") enabled = (args as { enabled: boolean }).enabled;
  });
  const autostart = openSettings();
  await waitFor(() => expect(autostart.checked).toBe(true));
  fireEvent.click(autostart);
  await waitFor(() => expect(autostart.checked).toBe(false));
  expect(enabled).toBe(false);
});

test("la meta de horas acepta decimales con coma, y una inválida regresa a la guardada", () => {
  mockIPC(() => false);
  const onChange = vi.fn();
  openSettings(onChange);
  const goal = screen.getByRole<HTMLInputElement>("textbox", { name: "Meta de horas por juego" });
  expect(goal.maxLength).toBe(20);
  const write = (value: string) => {
    fireEvent.change(goal, { target: { value } });
    fireEvent.blur(goal);
  };
  for (const value of ["", "abc", "1.2.3", "0"]) {
    write(value);
    expect(goal.value, value).toBe("10");
  }
  expect(onChange).not.toHaveBeenCalled();
  write("12,5");
  expect(onChange).toHaveBeenCalledExactlyOnceWith(12.5);
});

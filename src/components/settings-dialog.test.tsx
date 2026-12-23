import { expect, test } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { SettingsDialog } from "@/components/settings-dialog";

function openSettings() {
  render(
    <SettingsDialog
      open
      onOpenChange={() => {}}
      dark
      onSetDark={() => {}}
      completedHours={10}
      onCompletedHoursChange={() => {}}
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

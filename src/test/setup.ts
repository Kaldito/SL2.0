import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { clearMocks } from "@tauri-apps/api/mocks";

// Sin `globals: true` Testing Library no limpia solo; y los mocks de IPC no deben filtrarse entre tests.
afterEach(() => {
  cleanup();
  clearMocks();
  localStorage.clear();
});

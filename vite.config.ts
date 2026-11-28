/// <reference types="vitest/config" />
import path from "node:path";
import process from "node:process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },

  // Opciones de Vite para Tauri (solo aplican en `tauri dev` o `tauri build`)
  // 1. no ocultar los errores de Rust
  clearScreen: false,
  // 2. Tauri espera un puerto fijo; falla si no está disponible
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: {
      // 3. no vigilar `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },

  test: {
    // `server/` tiene sus propios tests.
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
}));

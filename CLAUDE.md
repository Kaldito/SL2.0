# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# SteamLibrary 2.0

App de escritorio con Tauri 2 (backend en Rust) y React 19 + TypeScript + Vite (frontend). Gestor de paquetes: pnpm.

## Comandos

```bash
pnpm install
pnpm tauri dev      # levanta Vite en :1420 (puerto fijo, strictPort) y abre la app
pnpm tauri build    # instalador; corre `pnpm build` (tsc -b && vite build) antes
pnpm check          # sólo tipos (tsc -b)
pnpm test           # tests de frontend (vitest run)
pnpm test:watch     # vitest en modo watch
pnpm test <archivo> # un solo archivo
```

Rust (desde `src-tauri/`, que es la raíz del workspace de Cargo):

```bash
cargo check --workspace
cargo test -p steamlibrary-core              # tests de la lógica
cargo test -p steamlibrary-core <nombre>     # un solo test
```

Todavía no hay linter configurado.

## Tests

- **Rust (`steamlibrary-core`)**: aquí va el grueso de los tests, con `cargo test`. Unitarios en `#[cfg(test)] mod tests` junto al código; los que usan el crate como caja negra en `crates/core/tests/`. Archivos de ejemplo de Steam (`libraryfolders.vdf`, `appmanifest_*.acf`, …) en `crates/core/tests/fixtures/`, para no depender de tener Steam instalado. La capa de Tauri (`src-tauri/src`) no se testea: es delgada a propósito.
- **Frontend**: Vitest + Testing Library + jsdom; la config vive en el bloque `test` de `vite.config.ts` (reutiliza el alias `@`). Los tests van junto al código como `*.test.ts(x)`. `src/test/setup.ts` limpia el DOM y los mocks de IPC después de cada test.
  - El backend se simula con `mockIPC` de `@tauri-apps/api/mocks`, que intercepta `invoke()`; ver `src/test/smoke.test.tsx`. No llamar a Tauri de verdad desde los tests.
  - Probar lógica y comportamiento propios, no los componentes de `src/components/ui` (vienen de shadcn).
  - Si hace falta simular interacciones, agregar `@testing-library/user-event`.
- **E2E**: no hay (`tauri-driver` no vale la pena por ahora). Para probar la app completa se usa el MCP de Tauri (ver abajo).

## Arquitectura

- **`src-tauri/crates/core` (`steamlibrary-core`)**: toda la lógica de dominio va aquí, sin depender de Tauri, para poder probarla con `cargo test` sin la app.
- **`src-tauri/src/lib.rs` (`steamlibrary_lib`)**: capa delgada de Tauri. Registra plugins y los comandos en `generate_handler![]`. Los comandos nuevos deben delegar en `steamlibrary-core`.
  - La sesión de Steam (`SteamSession`) vive del lado de Rust; su refresh token se guarda en el llavero del SO (crate `keyring`), nunca en un archivo. Ningún token se manda al webview.
  - `single-instance` debe seguir siendo el **primer** plugin registrado.
  - `tauri-plugin-mcp-bridge` sólo se registra en debug y en `127.0.0.1` (su WebSocket no tiene auth); no quitar esas restricciones.
  - Logs con `tauri-plugin-log` a archivo (dir de logs, rotación), stdout y webview. Usar `log::info!` etc.
- **Dependencias compartidas** (`serde`, `serde_json`, `thiserror`, `log`) se declaran en `[workspace.dependencies]` de `src-tauri/Cargo.toml` y se usan con `{ workspace = true }`.
- **Permisos**: un plugin o comando nuevo que el frontend invoque necesita su permiso en `src-tauri/capabilities/default.json`.
- **Frontend**: `src/`, alias `@` → `src/`. Tailwind v4 (config en `src/index.css`, no hay `tailwind.config`). shadcn/ui estilo `base-nova` sobre Base UI (no Radix); componentes en `src/components/ui`, se agregan con `pnpm dlx shadcn@latest add <componente>`. Iconos: lucide-react.
- **TypeScript**: `tsconfig.json` sólo referencia `tsconfig.app.json` (src) y `tsconfig.node.json` (vite.config.ts); por eso se compila con `tsc -b`.

## Herramientas de Claude Code

`.mcp.json` configura el MCP de Tauri (`@hypothesi/tauri-mcp-server`), que se conecta a la app corriendo en `pnpm tauri dev` a través del mcp-bridge para inspeccionarla y probarla.

## Commits

Usamos [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/):
`<tipo>(<scope opcional>): <descripción>`, por ejemplo `feat(ui): agrega la vista de biblioteca`.

- Tipos: `feat`, `fix`, `refactor`, `perf`, `style`, `test`, `docs`, `build`, `ci`, `chore`.
- Descripción en español, imperativo, en minúscula y sin punto final.
- Cambio incompatible: `!` después del tipo (`feat!:`) o un footer `BREAKING CHANGE:`.

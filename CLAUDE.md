# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# SL2.0

App de escritorio con Tauri 2 (backend en Rust) y React 19 + TypeScript + Vite (frontend). Gestor de paquetes: pnpm.

## Comandos

```bash
pnpm install
pnpm tauri dev      # levanta Vite en :1420 (puerto fijo, strictPort) y abre la app
pnpm release        # compila el instalador NSIS firmado y lo publica como release de GitHub (ver abajo)
pnpm check          # sólo tipos (tsc -b)
pnpm test           # tests de frontend (vitest run)
pnpm test:watch     # vitest en modo watch
pnpm test <archivo> # un solo archivo
```

### Releases y auto-actualización

- `pnpm release` (`scripts/release.mjs`) corre `pnpm tauri build`, genera `latest.json` y crea el release `v<version>` con `gh`. Antes, subir `"version"` en `src-tauri/tauri.conf.json`; si el tag ya existe, falla.
- Cada versión lleva sus novedades al principio de `src/changelog.json` (título, qué hace y dónde encontrarlo; `view` agrega un botón que lleva a esa pestaña). La app se las muestra en un modal la primera vez que abre esa versión, junto con las de versiones que se haya saltado. `pnpm release` falla si la primera entrada no es la versión que se publica.
- Al abrir, la app consulta `releases/latest/download/latest.json` (`tauri-plugin-updater`, llamado desde Rust en `lib.rs`) y ofrece instalar la versión nueva. Por eso el repo tiene que ser público.
- Las actualizaciones van firmadas: la llave privada está en `~/.tauri/steamlibrary.key` (fuera del repo) y la pública en `plugins.updater.pubkey`. Sin la llave privada no se pueden publicar actualizaciones. `pnpm tauri build` a secas falla sin `TAURI_SIGNING_PRIVATE_KEY`; el script la pone.

Rust (desde `src-tauri/`, que es la raíz del workspace de Cargo):

```bash
cargo check --workspace
cargo test -p steamlibrary-core              # tests de la lógica
cargo test -p steamlibrary-core <nombre>     # un solo test
```

Servidor (desde `server/`, proyecto de pnpm aparte; su `pnpm install` es independiente del de la raíz):

```bash
pnpm dev            # wrangler dev en 127.0.0.1:8787, que es a donde apunta la app en debug
pnpm test           # tests del Worker (vitest en node)
pnpm check          # tipos
pnpm run deploy     # wrangler deploy a Cloudflare (`pnpm deploy` a secas es un comando de pnpm, no el script)
pnpm wrangler d1 execute sl2 --local --file schema.sql   # crea la tabla en la D1 local (--remote en producción)
```

Los secretos del Worker (`STEAM_API_KEY`, `TOKEN_SECRET` y, para buscar en IGDB, `TWITCH_CLIENT_ID` y `TWITCH_CLIENT_SECRET` de una app de dev.twitch.tv) van en `server/.dev.vars` para `wrangler dev` (ignorado por git) y con `pnpm wrangler secret put <NOMBRE>` en producción. Nunca en `wrangler.toml`: el repo es público.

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
  - Login de Steam: la página oficial (`store.steampowered.com/login/`) en una ventana aparte con label `steam`. Las cookies se quedan en el perfil de WebView2, y el navegador las renueva con el `auth_refresh.js` de Steam en una ventana oculta. Rust lee la cookie `steamLoginSecure` (`<steamid>%7C%7C<jwt>`) y usa su JWT como `access_token` de la Web API (`auth::session`, que lo valida con una llamada; un 401 es sesión revocada). Steam quitó `pointssummary/ajaxgetasyncconfig` en diciembre de 2026: no volver a él. El token (`SteamSession`) vive del lado de Rust y nunca se manda al webview de la app.
  - No volver al login por QR con `platform_type=3` (MobileApp): Steam lo tomó como phishing y restringió la cuenta.
  - La ventana `steam` carga contenido remoto: no agregarla a `capabilities/`.
  - Cerrar la ventana no termina el proceso: la oculta (`hide_main`) y deja el icono en la bandeja. `watch_games` la destruye (libera WebView2) a los 10 minutos o al abrirse el principal o el secundario, y `open_main` la muestra o la vuelve a crear. Se destruye en el acto si no terminó de cargar, si no responde o si ya se está jugando. Por eso `main` puede no existir o estar oculta, y el estado del frontend a veces sobrevive al cierre y a veces no.
  - Fin de sesión: `watch_games` consulta cada 250 ms en el registro de Windows (`sessions.rs` del core) si el principal o el secundario están abiertos; la app le manda cuáles son con `track_slots`. Al cerrarse uno tras 5 minutos o más, abre la ventana transparente `session` (`SessionToast`), que no toma el foco. Carga el mismo `index.html` y `main.tsx` la distingue por `window.__SESSION__`.
  - Meta de juego: el mismo `watch_games` anota cuánto se juega cada día (`playtime.rs` del core) en `play-days.json` (`play-days-dev.json` en debug) y lo manda al servidor cada 5 minutos y al cerrar el juego, tenga o no una meta. También cada sesión de 5 minutos o más (`PlaySession`, tabla `play_sessions` con `PUT /sessions`), con el progreso y la meta que tenía el juego al empezarla: de ahí saldrá la gráfica de avance, que aún no existe (tampoco un `GET` de las sesiones). Los hitos de la gráfica: cuándo empezó y dejó cada juego, y si lo terminó, en la tabla `campaigns` (la llena el Worker al cambiar `picks`); el 100 % lo saca el Worker de las sesiones y lo manda en `GET /playtime` (`hundred`), que es de donde lo toma el calendario de Meta. El día va de 4 a. m. a 4 a. m.: `DAY_STARTS` está en `playtime.rs` y en `src/lib/goals.ts`, y deben coincidir. Si un día se cumplió, o si la semana ya no lo exige, lo decide `src/lib/goals.ts`.
  - Meta de horas por juego (`completedHours`): es el 100 % del progreso (`goalProgress` en `src/lib/picks.ts`), que sigue subiendo después. Un juego cuenta como completado (`isGameCompleted`) si el usuario lo marcó como terminado o si llegó a la meta, salvo que tenga la marca `unfinished` («No contar como completado») o esté fuera de juego. Si al cambiarla en Ajustes cambia qué juegos cuentan, `GoalChangeDialog` pregunta antes cuáles conservar o excluir, y los guarda juntos con `PUT /picks`.
  - Aviso de meta cumplida: cuando `Log::goal_met` pasa a cumplida con el juego abierto (`GoalWatch` en `playtime.rs`), `watch_games` abre la ventana `goal` (`GoalToast`, por `window.__GOAL__`) en el monitor del juego (`sessions::game_center`). No toma el foco y los clics la atraviesan: no ponerle botones. El interruptor se guarda en `localStorage` y la app se lo manda a Rust con `set_goal_toast`.
  - `single-instance` debe seguir siendo el **primer** plugin registrado.
  - `tauri-plugin-mcp-bridge` sólo se registra en debug y en `127.0.0.1` (su WebSocket no tiene auth); no quitar esas restricciones.
  - Logs con `tauri-plugin-log` a archivo (dir de logs, rotación), stdout y webview. Usar `log::info!` etc.
- **`server/`**: API en un Cloudflare Worker (TypeScript) con D1. Registra usuarios con Steam OpenID y lista a los registrados.
  - La app abre `steamcommunity.com/openid/login` en una ventana `openid` y, con `on_navigation`, atrapa la redirección a `<server>/openid/return` sin cargarla. Rust le manda esos parámetros a `POST /login`, y el Worker los verifica con Steam (`check_authentication`) antes de crear el usuario. La app nunca le manda al servidor el token ni las cookies de Steam.
  - El Worker devuelve un token HMAC `<steamid>.<caducidad>.<firma>` que Rust guarda en `server-token` (`server-token-dev` en debug, para no borrar el de la app instalada; directorio de datos de la app) y manda en `GET /users`. Con un 401, Rust lo borra y la app vuelve a ofrecer unirse.
  - `SERVER` en `src-tauri/src/lib.rs` apunta a `wrangler dev` en debug y al Worker publicado en release.
  - Juegos de consola del Diario: van en `console_playthroughs` y `/console`, aparte de `picks` (que es sólo de Steam), y se buscan en IGDB a través del Worker (`/console/search`). En el frontend `src/lib/console.ts` los convierte en `Game` y `Pick` con `appid` e `id` negativos, que nunca deben salir hacia Rust ni el servidor. No cuentan en Biblioteca, Descubrir ni «completados».
  - `PRIVACY.md` es el aviso de privacidad que exigen los términos de la Steam Web API (la app lo abre desde la pestaña Usuarios). Si el servidor empieza a guardar otros datos de Steam o cambia de país, hay que actualizarlo **antes** de desplegar. La D1 se creó en Estados Unidos (`--location=enam`), que es lo que dice el aviso.
  - La app no debe parecer respaldada por Valve: el nombre no lleva "Steam" y la UI muestra "no está afiliada con Valve ni con Steam".
  - Hay versiones viejas de la app instaladas llamando a la API: no romper endpoints existentes, y desplegar el Worker antes de publicar la versión de la app que lo usa.
- **Dependencias compartidas** (`serde`, `serde_json`, `thiserror`, `log`) se declaran en `[workspace.dependencies]` de `src-tauri/Cargo.toml` y se usan con `{ workspace = true }`.
- **Permisos**: un plugin o comando nuevo que el frontend invoque necesita su permiso en `src-tauri/capabilities/default.json`.
- **Frontend**: `src/`, alias `@` → `src/`. Tailwind v4 (config en `src/index.css`, no hay `tailwind.config`). shadcn/ui estilo `base-nova` sobre Base UI (no Radix); componentes en `src/components/ui`, se agregan con `pnpm dlx shadcn@latest add <componente>`. Iconos: lucide-react.
- **Design System (`DESIGN.md`)**: fuente de verdad visual y de UX (*Liquid Cobalt & Ember v2.0*: ventana frameless + escenario espacial edge-to-edge con atmósfera nocturna Steam + chrome flotante *Liquid Glass* estilo Apple —isla superior con lente deslizante, cápsula dinámica inferior *Jugando ahora* y modal de Ajustes de cristal— + acento distintivo *Ember Gold* e *Ice Teal*; Dark-first con paridad Light). **Antes de crear o modificar vistas, componentes o estilos en `src/`**, leer `DESIGN.md` y respetar sus tokens semánticos OKLCH, materiales Liquid Glass, utilidades `type-*`, reglas de Base UI (`render` en lugar de `asChild`), ausencia de colores crudos de Tailwind / overrides `dark:` manuales y rechazo a patrones genéricos de panel admin.
- **TypeScript**: `tsconfig.json` sólo referencia `tsconfig.app.json` (src) y `tsconfig.node.json` (vite.config.ts); por eso se compila con `tsc -b`.

## Herramientas de Claude Code

`.mcp.json` configura el MCP de Tauri (`@hypothesi/tauri-mcp-server`), que se conecta a la app corriendo en `pnpm tauri dev` a través del mcp-bridge para inspeccionarla y probarla.

## Ramas

- Todo el desarrollo nuevo (features, fixes, refactors, docs) se hace sobre `develop`: ahí van los commits del día a día. Nunca se commitea directo en `main`; si la sesión empieza en `main`, cambiarse a `develop` (y traer lo último con `git pull`) antes de tocar nada.
- `main` sólo recibe PRs desde `develop`, y cada merge es una versión nueva: en `develop` subir `"version"` en `src-tauri/tauri.conf.json` y agregar sus novedades a `src/changelog.json`, abrir el PR a `main`, mergearlo y correr `pnpm release` desde `main` actualizado (el release crea el tag sobre `main` en GitHub).

## Commits

Usamos [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/):
`<tipo>(<scope opcional>): <descripción>`, por ejemplo `feat(ui): agrega la vista de biblioteca`.

- Tipos: `feat`, `fix`, `refactor`, `perf`, `style`, `test`, `docs`, `build`, `ci`, `chore`.
- Descripción en español, imperativo, en minúscula y sin punto final.
- Cambio incompatible: `!` después del tipo (`feat!:`) o un footer `BREAKING CHANGE:`.

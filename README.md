# SteamLibrary 2.0

App de escritorio hecha con Tauri 2.

## Stack

- **Frontend:** React 19 + TypeScript + Vite, Tailwind CSS v4 y shadcn/ui (estilo `base-nova`, sobre Base UI)
- **Backend:** Rust con Tauri 2 y los plugins `single-instance`, `log` y `dialog`
- **Workspace de Rust:** `src-tauri` (la app Tauri) y `src-tauri/crates/core` (la lógica, sin depender de Tauri)
- **Gestor de paquetes:** pnpm

## Desarrollo

```bash
pnpm install
pnpm tauri dev      # abre la app en modo desarrollo
pnpm tauri build    # genera el instalador
pnpm check          # revisa los tipos
```

## Agregar componentes de shadcn

```bash
pnpm dlx shadcn@latest add card dialog
```

Los componentes quedan en `src/components/ui`.

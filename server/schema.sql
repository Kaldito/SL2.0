-- Aplicar con `pnpm wrangler d1 execute sl2 --file schema.sql` (`--local` para `wrangler dev`, `--remote` para producción).
CREATE TABLE IF NOT EXISTS users (
  steam_id     TEXT PRIMARY KEY,
  persona_name TEXT NOT NULL,
  avatar_url   TEXT,
  -- Segundos Unix.
  created_at   INTEGER NOT NULL,
  last_login   INTEGER NOT NULL
);

-- Los juegos que el usuario eligió en Descubrir o en Biblioteca.
CREATE TABLE IF NOT EXISTS picks (
  steam_id   TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  appid      INTEGER NOT NULL,
  -- main: el que juega; secondary: el que alterna; banned: no vuelve a salir; completed: lo terminó.
  status     TEXT NOT NULL CHECK (status IN ('main', 'secondary', 'banned', 'completed')),
  -- Segundos Unix.
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (steam_id, appid)
);
-- Un solo juego principal y un solo secundario por usuario.
CREATE UNIQUE INDEX IF NOT EXISTS picks_one_per_slot ON picks (steam_id, status) WHERE status IN ('main', 'secondary');

-- Historial de lo que hace el usuario en Descubrir y Biblioteca (`ACTIONS` en src/index.ts). Se muestra en Perfil.
CREATE TABLE IF NOT EXISTS actions (
  -- Da el orden: varias acciones caen en el mismo segundo.
  id         INTEGER PRIMARY KEY,
  steam_id   TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  action     TEXT NOT NULL,
  -- El juego sobre el que actuó, si hay uno.
  appid      INTEGER,
  -- Segundos Unix.
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS actions_by_user ON actions (steam_id, id);

-- El perfil que el usuario comparte con los demás (lo activa en Ajustes). Sin fila, no lo comparte y nadie ve
-- su biblioteca, sus juegos elegidos ni su historial.
CREATE TABLE IF NOT EXISTS shared_profiles (
  steam_id        TEXT PRIMARY KEY REFERENCES users (steam_id) ON DELETE CASCADE,
  -- Horas a partir de las que cuenta un juego como completado.
  completed_hours REAL NOT NULL,
  -- JSON: [{ appid, name, owned, playtime }], su biblioteca con los juegos de la familia; playtime en minutos.
  games           TEXT NOT NULL,
  -- Segundos Unix.
  updated_at      INTEGER NOT NULL
);

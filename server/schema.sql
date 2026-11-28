-- Aplicar con `pnpm wrangler d1 execute sl2 --file schema.sql` (`--local` para `wrangler dev`, `--remote` para producción).
CREATE TABLE IF NOT EXISTS users (
  steam_id     TEXT PRIMARY KEY,
  persona_name TEXT NOT NULL,
  avatar_url   TEXT,
  -- Segundos Unix.
  created_at   INTEGER NOT NULL,
  last_login   INTEGER NOT NULL
);

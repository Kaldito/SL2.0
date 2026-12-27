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
  -- 1: lo terminó y lo está volviendo a jugar (main o secondary). Al dejarlo vuelve a `completed`, con su calificación.
  -- En una D1 que ya tenía la tabla: ALTER TABLE picks ADD COLUMN replay INTEGER NOT NULL DEFAULT 0 CHECK (replay IN (0, 1));
  replay     INTEGER NOT NULL DEFAULT 0 CHECK (replay IN (0, 1)),
  -- Segundos Unix.
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (steam_id, appid)
);
-- Un solo juego principal y un solo secundario por usuario.
CREATE UNIQUE INDEX IF NOT EXISTS picks_one_per_slot ON picks (steam_id, status) WHERE status IN ('main', 'secondary');

-- La calificación que el usuario le dio a un juego al terminarlo. Vive con su fila de `picks`: sigue si lo vuelve a jugar
-- (`replay`) y se borra al desmarcarlo (con la fila) o al vetarlo.
CREATE TABLE IF NOT EXISTS reviews (
  steam_id   TEXT NOT NULL,
  appid      INTEGER NOT NULL,
  -- De 0.5 a 5 estrellas, en medias estrellas.
  -- En una D1 que ya tenía CHECK (rating BETWEEN 1 AND 5 ...): recrear `reviews` con `PRAGMA defer_foreign_keys = ON`
  -- copiando `(steam_id, appid, rating, review, steam, updated_at)` por nombre para no disparar el ON DELETE CASCADE de `playthroughs`.
  rating     REAL NOT NULL CHECK (rating BETWEEN 0.5 AND 5 AND rating * 2 = CAST(rating * 2 AS INTEGER)),
  -- Opcional.
  review     TEXT,
  -- 1 si también la publicó en Steam desde la app (al desmarcarlo, la app la borra de Steam).
  steam      INTEGER NOT NULL DEFAULT 0 CHECK (steam IN (0, 1)),
  -- Segundos Unix.
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (steam_id, appid),
  FOREIGN KEY (steam_id, appid) REFERENCES picks (steam_id, appid) ON DELETE CASCADE
);

-- Los juegos que el usuario todavía no termina aunque pasaron su meta de horas: no cuentan como completados. Aparte de
-- `picks` para que la marca siga al elegirlo, dejarlo o vetarlo. `/picks` los devuelve con `unfinished`.
CREATE TABLE IF NOT EXISTS unfinished (
  steam_id   TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  appid      INTEGER NOT NULL,
  -- Segundos Unix.
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (steam_id, appid)
);

-- Los juegos fuera de juego: no se pueden terminar (multijugador cerrado, sólo con amigos…) y no cuentan como sin jugar, en
-- curso ni completados. Aparte de `picks`, como `unfinished`. `/picks` los devuelve con `sidelined`.
CREATE TABLE IF NOT EXISTS sidelined (
  steam_id   TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  appid      INTEGER NOT NULL,
  -- Segundos Unix.
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (steam_id, appid)
);

-- Los juegos que el usuario volvería a jugar: aunque los haya terminado o pasado su meta de horas, pueden volver a salir en
-- Descubrir. Aparte de `picks`, como `unfinished`. `/picks` los devuelve con `replayable`.
CREATE TABLE IF NOT EXISTS replayable (
  steam_id   TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  appid      INTEGER NOT NULL,
  -- Segundos Unix.
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (steam_id, appid)
);

-- La vuelta en curso de un `main` o `secondary` que ya había terminado o pasado su meta: tiene meta propia y su progreso
-- se mide desde las horas que tenía al empezar. Al calificarlo pasa a `playthroughs` y se borra.
CREATE TABLE IF NOT EXISTS runs (
  steam_id       TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  appid          INTEGER NOT NULL,
  -- La meta de esta vuelta, en horas.
  goal_hours     REAL NOT NULL,
  -- Las horas totales que tenía en Steam al empezar, en minutos.
  start_playtime INTEGER NOT NULL,
  -- Segundos Unix.
  started_at     INTEGER NOT NULL,
  PRIMARY KEY (steam_id, appid)
);

-- Cada vez que el usuario terminó un juego, con la calificación y la reseña de esa vez; `reviews` guarda sólo la última (por
-- fecha; las que no tienen cuentan como las más viejas).
-- Se borran con ella (al desmarcarlo o vetarlo). Como mucho `MAX_PLAYTHROUGHS` por juego (server/src/index.ts).
CREATE TABLE IF NOT EXISTS playthroughs (
  -- Desempata el orden.
  id          INTEGER PRIMARY KEY,
  steam_id    TEXT NOT NULL,
  appid       INTEGER NOT NULL,
  rating      REAL NOT NULL,
  review      TEXT,
  -- La meta de esa vuelta, en horas; NULL si no tenía una propia (la primera vez que lo terminó).
  goal_hours  REAL,
  -- Los minutos que jugó en esa vuelta (los totales, si no tenía meta propia); NULL si la app no los mandó.
  played      INTEGER,
  -- Segundos Unix; `started_at` es NULL si no tenía meta propia.
  started_at  INTEGER,
  finished_at INTEGER NOT NULL,
  -- 1: el usuario no recuerda cuándo lo terminó y `finished_at` es sólo cuándo lo registró (no puede ser NULL: la app 1.8.0 no lo lee).
  -- En una D1 que ya tenía la tabla: ALTER TABLE playthroughs ADD COLUMN undated INTEGER NOT NULL DEFAULT 0 CHECK (undated IN (0, 1));
  undated     INTEGER NOT NULL DEFAULT 0 CHECK (undated IN (0, 1)),
  FOREIGN KEY (steam_id, appid) REFERENCES reviews (steam_id, appid) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS playthroughs_by_game ON playthroughs (steam_id, appid, id);
-- Las calificaciones de antes de que existiera esta tabla cuentan como la primera vez. Se puede correr de nuevo sin duplicar.
INSERT INTO playthroughs (steam_id, appid, rating, review, finished_at)
SELECT r.steam_id, r.appid, r.rating, r.review, r.updated_at FROM reviews r
WHERE NOT EXISTS (SELECT 1 FROM playthroughs t WHERE t.steam_id = r.steam_id AND t.appid = r.appid);

-- Cada vez que el usuario terminó un juego de consola, buscado en IGDB. Aparte de `picks` y `playthroughs`, que son de Steam: las
-- versiones viejas de la app no los ven y no cuentan en la biblioteca. Como mucho `MAX_PLAYTHROUGHS` por juego y consola.
CREATE TABLE IF NOT EXISTS console_playthroughs (
  -- Desempata el orden.
  id          INTEGER PRIMARY KEY,
  steam_id    TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  igdb_id     INTEGER NOT NULL,
  -- Dónde lo jugó (`CONSOLES` en src/index.ts). Sin CHECK, para agregar consolas sin recrear la tabla.
  console     TEXT NOT NULL,
  name        TEXT NOT NULL,
  -- El `image_id` de su portada en IGDB; NULL si no tiene.
  cover       TEXT,
  -- De 0.5 a 5 estrellas, en medias estrellas.
  rating      REAL NOT NULL,
  review      TEXT,
  -- Los minutos que le tomó, si los sabe.
  played      INTEGER,
  -- Segundos Unix. Con `undated`, sólo cuándo lo registró.
  finished_at INTEGER NOT NULL,
  undated     INTEGER NOT NULL DEFAULT 0 CHECK (undated IN (0, 1))
);
CREATE INDEX IF NOT EXISTS console_playthroughs_by_game ON console_playthroughs (steam_id, igdb_id, console);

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

-- Las metas de juego del usuario. Cada una vale desde su día hasta la siguiente: cambiarla no toca los días anteriores.
CREATE TABLE IF NOT EXISTS goals (
  steam_id TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  -- AAAA-MM-DD en la hora local del usuario. El día va de 4 a. m. a 4 a. m. (lo calcula la app).
  day      TEXT NOT NULL,
  -- Minutos al día; 0 si quitó la meta.
  minutes  INTEGER NOT NULL,
  -- Cuántos días de la semana (de lunes a domingo) quiere cumplirla.
  days     INTEGER NOT NULL,
  PRIMARY KEY (steam_id, day)
);

-- Cuánto jugó cada día a los juegos que tenía como principal o secundario, tenga o no una meta. Un total por equipo
-- (`device`, un número al azar que inventa la app): así reenviarlo no lo suma dos veces.
CREATE TABLE IF NOT EXISTS play_days (
  steam_id TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  day      TEXT NOT NULL,
  appid    INTEGER NOT NULL,
  device   TEXT NOT NULL,
  seconds  INTEGER NOT NULL,
  PRIMARY KEY (steam_id, day, appid, device)
);

-- Cada vez que un juego fue el principal o el secundario: cuándo lo eligió, cuándo lo dejó y si fue porque lo terminó. Pasarlo de
-- uno al otro cierra una y abre otra. Lo mantiene `syncCampaigns` (src/index.ts).
CREATE TABLE IF NOT EXISTS campaigns (
  id         INTEGER PRIMARY KEY,
  steam_id   TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  appid      INTEGER NOT NULL,
  slot       TEXT NOT NULL CHECK (slot IN ('main', 'secondary')),
  -- Segundos Unix; `ended_at` es NULL mientras siga ahí.
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  -- 1: la cerró porque lo terminó. La fecha que puso el usuario está en `playthroughs`.
  finished   INTEGER NOT NULL DEFAULT 0 CHECK (finished IN (0, 1))
);
CREATE UNIQUE INDEX IF NOT EXISTS campaigns_one_per_slot ON campaigns (steam_id, slot) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS campaigns_by_user ON campaigns (steam_id, started_at);
-- Los que ya estaban elegidos cuando se creó esta tabla. Se puede correr de nuevo sin duplicar.
INSERT INTO campaigns (steam_id, appid, slot, started_at)
SELECT p.steam_id, p.appid, p.status, p.updated_at FROM picks p
WHERE p.status IN ('main', 'secondary')
  AND NOT EXISTS (SELECT 1 FROM campaigns c WHERE c.steam_id = p.steam_id AND c.slot = p.status AND c.ended_at IS NULL);

-- Cada sesión de 5 minutos o más con el principal o el secundario, para graficar el progreso. Llegó al 100 % en la primera con
-- `minutes + played >= goal_hours * 60`, a los `goal_hours * 60 - minutes` minutos de empezarla.
CREATE TABLE IF NOT EXISTS play_sessions (
  steam_id   TEXT NOT NULL REFERENCES users (steam_id) ON DELETE CASCADE,
  -- El mismo de `play_days`.
  device     TEXT NOT NULL,
  -- Segundos Unix.
  started_at INTEGER NOT NULL,
  appid      INTEGER NOT NULL,
  -- El día en que empezó, como en `play_days`; una que pasa de las 4 a. m. cuenta entera para la noche anterior.
  day        TEXT NOT NULL,
  slot       TEXT NOT NULL CHECK (slot IN ('main', 'secondary')),
  -- El progreso que llevaba al empezarla (el de la vuelta, si estaba en una) y lo que duró, en minutos.
  minutes    INTEGER NOT NULL,
  played     INTEGER NOT NULL,
  -- La meta que tenía entonces: cambiarla después no cambia el porcentaje de esta sesión.
  goal_hours REAL NOT NULL,
  PRIMARY KEY (steam_id, device, started_at, appid)
);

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

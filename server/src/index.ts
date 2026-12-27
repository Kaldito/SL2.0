// API de SL2.0: registra a los usuarios con Steam OpenID, lista a los registrados, guarda los juegos que eligen
// y el perfil que deciden compartir con los demás.

export interface Env {
  DB: D1Database;
  /** Web API key de Steam, para el nombre y el avatar (`GetPlayerSummaries`). */
  STEAM_API_KEY: string;
  /** Con lo que se firman los tokens; si cambia, todos tienen que volver a unirse. */
  TOKEN_SECRET: string;
  /** Cuántas escrituras puede hacer cada usuario (`[[ratelimits]]` en wrangler.toml), para que nadie llene la D1. */
  WRITES: RateLimit;
  /** La app registrada en dev.twitch.tv con la que se busca en IGDB. Sin ellos, sólo falla la búsqueda de juegos de consola. */
  TWITCH_CLIENT_ID?: string;
  TWITCH_CLIENT_SECRET?: string;
}

const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const TOKEN_TTL = 365 * 24 * 60 * 60;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/login") return login(req, env, `${url.origin}/openid/return`);
    if (req.method === "GET" && url.pathname === "/users") return users(req, env);
    const review = url.pathname.match(/^\/picks\/(\d+)\/review$/);
    if (req.method === "PUT" && review) return rate(req, env, review[1]);
    const played = url.pathname.match(/^\/picks\/(\d+)\/playthroughs(?:\/(\d+))?$/);
    if (played && (played[2] ? ["PUT", "DELETE"] : ["POST"]).includes(req.method)) return playthrough(req, env, played[1], played[2]);
    const marked = url.pathname.match(/^\/picks\/(\d+)\/(unfinished|sidelined|replayable)$/);
    if ((req.method === "PUT" || req.method === "DELETE") && marked) return mark(req, env, marked[1], marked[2] as Mark);
    const run = url.pathname.match(/^\/picks\/(\d+)\/run$/);
    if (req.method === "PUT" && run) return startRun(req, env, run[1]);
    if (req.method === "PUT" && url.pathname === "/picks") return markMany(req, env);
    const pick = url.pathname.match(/^\/picks(?:\/(\d+))?$/);
    if (pick) return picks(req, env, pick[1]);
    if (req.method === "POST" && url.pathname === "/actions") return action(req, env);
    if (req.method === "GET" && url.pathname === "/actions") return history(req, env);
    if ((req.method === "PUT" || req.method === "DELETE") && url.pathname === "/profile") return share(req, env);
    if ((req.method === "GET" || req.method === "PUT") && url.pathname === "/playtime") return playtime(req, env);
    if (req.method === "PUT" && url.pathname === "/sessions") return saveSessions(req, env);
    if (req.method === "PUT" && url.pathname === "/goal") return setGoal(req, env);
    if (req.method === "GET" && url.pathname === "/console/search") return searchConsole(req, env, url.searchParams);
    const consoleRun = url.pathname.match(/^\/console(?:\/(\d+))?$/);
    if (consoleRun && (consoleRun[1] ? ["PUT", "DELETE"] : ["GET", "POST"]).includes(req.method)) return consoles(req, env, consoleRun[1]);
    const other = url.pathname.match(/^\/users\/(\d{17})$/);
    if (req.method === "GET" && other) return sharedProfile(req, env, other[1]);
    return new Response("no encontrado", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/** Recibe los `openid.*` con los que Steam redirigió a `return_to`, registra al usuario y le da un token. */
async function login(req: Request, env: Env, returnTo: string) {
  const steamid = await verifyOpenId(new URLSearchParams(await req.text()), returnTo);
  if (!steamid) return new Response("Steam no confirmó tu identidad", { status: 401 });
  const { name, avatar } = await profile(steamid, env.STEAM_API_KEY);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO users (steam_id, persona_name, avatar_url, created_at, last_login) VALUES (?1, ?2, ?3, ?4, ?4)
     ON CONFLICT (steam_id) DO UPDATE SET persona_name = excluded.persona_name, avatar_url = excluded.avatar_url, last_login = excluded.last_login`,
  )
    .bind(steamid, name, avatar, now)
    .run();
  return new Response(await sign(steamid, now + TOKEN_TTL, env.TOKEN_SECRET));
}

/** El steamid del token si es válido y el usuario sigue registrado; si no, `null`. */
async function authorize(req: Request, env: Env) {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  const steamid = await verify(token, env.TOKEN_SECRET);
  // Si se borró al usuario de la tabla, su token deja de valer y la app le vuelve a ofrecer unirse.
  if (!steamid || !(await env.DB.prepare("SELECT 1 FROM users WHERE steam_id = ?1").bind(steamid).first())) return null;
  return steamid;
}

const unauthorized = () => new Response("token inválido", { status: 401 });

/** `null` si el usuario puede escribir; si no, la respuesta 429. */
async function throttle(env: Env, steamid: string) {
  const { success } = await env.WRITES.limit({ key: steamid });
  return success ? null : new Response("demasiados cambios seguidos, espera unos segundos", { status: 429 });
}

/** Los appid de Steam son enteros positivos de 32 bits (`u32` en la app). */
const isAppid = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 0xffffffff;

/** Los demás usuarios registrados (sin el que pregunta). */
async function users(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const { results } = await env.DB.prepare("SELECT steam_id, persona_name, avatar_url FROM users WHERE steam_id != ?1 ORDER BY created_at")
    .bind(steamid)
    .all();
  return Response.json(results);
}

/**
 * Pone `campaigns` al día con `picks`: cierra las de los juegos que ya no están en su lugar y abre las de los nuevos. Va al final
 * del mismo batch que cambia `picks`. `finished`: el juego que se cierra porque lo terminó, si es por eso.
 */
const syncCampaigns = (env: Env, steamid: string, now: number, finished: number | null = null) => [
  env.DB.prepare(
    `UPDATE campaigns SET ended_at = ?2, finished = appid IS ?3 WHERE steam_id = ?1 AND ended_at IS NULL AND NOT EXISTS
       (SELECT 1 FROM picks p WHERE p.steam_id = ?1 AND p.appid = campaigns.appid AND p.status = campaigns.slot)`,
  ).bind(steamid, now, finished),
  env.DB.prepare(
    `INSERT INTO campaigns (steam_id, appid, slot, started_at)
     SELECT p.steam_id, p.appid, p.status, p.updated_at FROM picks p WHERE p.steam_id = ?1 AND p.status IN ('main', 'secondary')
       AND NOT EXISTS (SELECT 1 FROM campaigns c WHERE c.steam_id = ?1 AND c.slot = p.status AND c.ended_at IS NULL)`,
  ).bind(steamid),
];

const STATUSES = ["main", "secondary", "banned", "completed"];

/**
 * Los juegos que eligió el usuario en Descubrir o en Biblioteca. `PUT /picks/<appid>` con el estado en el cuerpo lo guarda,
 * `DELETE /picks/<appid>` lo quita. Todos responden con la lista completa.
 */
async function picks(req: Request, env: Env, appid?: string) {
  if (appid && !isAppid(Number(appid))) return new Response("appid inválido", { status: 400 });
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  if (appid && (req.method === "PUT" || req.method === "DELETE")) {
    const limited = await throttle(env, steamid);
    if (limited) return limited;
  }
  const now = Math.floor(Date.now() / 1000);
  if (appid && req.method === "PUT") {
    const status = await req.text();
    if (!STATUSES.includes(status)) return new Response("estado inválido", { status: 400 });
    // Elegir como principal o secundario uno que ya terminó no le quita el terminado: lo vuelve a jugar (`replay`).
    const upsert = env.DB.prepare(
      `INSERT INTO picks (steam_id, appid, status, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (steam_id, appid) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at,
         replay = excluded.status IN ('main', 'secondary') AND (picks.status = 'completed' OR picks.replay = 1)`,
    ).bind(steamid, Number(appid), status, now);
    if (status === "main" || status === "secondary") {
      // Sólo hay un principal y un secundario (`picks_one_per_slot`): el nuevo reemplaza al que había, en la misma
      // transacción. Si el de antes lo estaba volviendo a jugar, regresa a terminado (ver `DELETE`).
      await env.DB.batch([
        env.DB.prepare("DELETE FROM picks WHERE steam_id = ?1 AND status = ?2 AND appid != ?3 AND replay = 0").bind(steamid, status, Number(appid)),
        env.DB.prepare(
          `UPDATE picks SET status = 'completed', replay = 0, updated_at = ?4
           WHERE steam_id = ?1 AND status = ?2 AND appid != ?3 AND replay = 1`,
        ).bind(steamid, status, Number(appid), now),
        upsert,
        ...syncCampaigns(env, steamid, now),
      ]);
    } else if (status === "banned") {
      // Vetado ya no cuenta como terminado: su calificación no vale.
      const unrated = env.DB.prepare("DELETE FROM reviews WHERE steam_id = ?1 AND appid = ?2").bind(steamid, Number(appid));
      await env.DB.batch([upsert, unrated, ...syncCampaigns(env, steamid, now)]);
    } else {
      await env.DB.batch([upsert, ...syncCampaigns(env, steamid, now, Number(appid))]);
    }
  } else if (appid && req.method === "DELETE") {
    // Si lo estaba volviendo a jugar, regresa a terminado con su calificación. Primero el DELETE: el UPDATE deja `replay` en 0.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM picks WHERE steam_id = ?1 AND appid = ?2 AND replay = 0").bind(steamid, Number(appid)),
      env.DB.prepare("UPDATE picks SET status = 'completed', replay = 0, updated_at = ?3 WHERE steam_id = ?1 AND appid = ?2 AND replay = 1")
        .bind(steamid, Number(appid), now),
      ...syncCampaigns(env, steamid, now),
    ]);
  } else if (appid || req.method !== "GET") {
    return new Response("no encontrado", { status: 404 });
  }
  const { results } = await picksOf(env, steamid).all();
  return Response.json(results);
}

// `rating`, `review` y `steam` son de la última vez que lo terminó y `history` (JSON) trae todas, de la más vieja a la más nueva
// (sin fecha va primero); `goal_hours` y demás, de la vuelta en curso. Uno que sólo tiene marcas sale como `sidelined` o
// `unfinished`, que las versiones viejas toman por sin estado.
const picksOf = (env: Env, steamid: string) =>
  env.DB.prepare(
    `SELECT p.appid, p.status, p.replay, u.appid IS NOT NULL AS unfinished, s.appid IS NOT NULL AS sidelined,
       x.appid IS NOT NULL AS replayable, r.rating, r.review, r.steam, n.goal_hours, n.start_playtime, n.started_at,
       (SELECT json_group_array(json_object('id', id, 'undated', undated, 'rating', rating, 'review', review, 'goal_hours', goal_hours, 'played', played,
                                            'started_at', started_at, 'finished_at', finished_at))
        FROM (SELECT * FROM playthroughs t WHERE t.steam_id = p.steam_id AND t.appid = p.appid
              ORDER BY t.undated DESC, t.finished_at, t.id)) AS history
     FROM picks p
     LEFT JOIN reviews r ON r.steam_id = p.steam_id AND r.appid = p.appid
     LEFT JOIN unfinished u ON u.steam_id = p.steam_id AND u.appid = p.appid
     LEFT JOIN sidelined s ON s.steam_id = p.steam_id AND s.appid = p.appid
     LEFT JOIN replayable x ON x.steam_id = p.steam_id AND x.appid = p.appid
     LEFT JOIN runs n ON n.steam_id = p.steam_id AND n.appid = p.appid AND p.status IN ('main', 'secondary')
     WHERE p.steam_id = ?1
     UNION ALL
     SELECT m.appid, IIF(s.appid IS NULL, 'unfinished', 'sidelined'), 0, u.appid IS NOT NULL, s.appid IS NOT NULL,
       x.appid IS NOT NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
     FROM (SELECT appid FROM unfinished WHERE steam_id = ?1 UNION SELECT appid FROM sidelined WHERE steam_id = ?1
           UNION SELECT appid FROM replayable WHERE steam_id = ?1) m
     LEFT JOIN unfinished u ON u.steam_id = ?1 AND u.appid = m.appid
     LEFT JOIN sidelined s ON s.steam_id = ?1 AND s.appid = m.appid
     LEFT JOIN replayable x ON x.steam_id = ?1 AND x.appid = m.appid
     WHERE NOT EXISTS (SELECT 1 FROM picks p WHERE p.steam_id = ?1 AND p.appid = m.appid)`,
  ).bind(steamid);

/** Las marcas que siguen al juego aunque lo elija, lo deje o lo vete; cada una es una tabla con el mismo nombre. */
type Mark = "unfinished" | "sidelined" | "replayable";

/**
 * `PUT /picks/<appid>/unfinished`: todavía no lo termina aunque pasó su meta de horas, así que no cuenta como completado.
 * `PUT /picks/<appid>/sidelined`: fuera de juego, no se puede terminar (multijugador cerrado, sólo con amigos…); no cuenta
 * como sin jugar, en curso ni completado. `PUT /picks/<appid>/replayable`: lo volvería a jugar, así que puede volver a salir en
 * Descubrir aunque lo haya terminado o pasado su meta. `DELETE` quita la marca. Responden como `/picks`.
 */
async function mark(req: Request, env: Env, appid: string, table: Mark) {
  if (!isAppid(Number(appid))) return new Response("appid inválido", { status: 400 });
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const stmt =
    req.method === "PUT"
      ? env.DB.prepare(`INSERT OR IGNORE INTO ${table} (steam_id, appid, updated_at) VALUES (?1, ?2, ?3)`).bind(
          steamid,
          Number(appid),
          Math.floor(Date.now() / 1000),
        )
      : env.DB.prepare(`DELETE FROM ${table} WHERE steam_id = ?1 AND appid = ?2`).bind(steamid, Number(appid));
  await stmt.run();
  const { results } = await picksOf(env, steamid).all();
  return Response.json(results);
}

/** Cuántos juegos se marcan de una vez, como mucho. */
const MAX_MARKED = 5000;

/**
 * `PUT /picks` con `{ status, appids }`, al cambiar la meta de horas: `completed` los conserva como terminados, sin tocar los que
 * ya tienen un estado, y `unfinished` hace que no cuenten. Juntos, para no chocar con el límite de escrituras ni quedar a medias.
 */
async function markMany(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const body = await req.json<{ status?: unknown; appids?: unknown }>().catch(() => null);
  const appids = body?.appids;
  if (
    (body?.status !== "completed" && body?.status !== "unfinished") ||
    !Array.isArray(appids) ||
    appids.length > MAX_MARKED ||
    !appids.every(isAppid)
  ) {
    return new Response("juegos inválidos", { status: 400 });
  }
  const insert =
    body.status === "completed"
      ? "INSERT OR IGNORE INTO picks (steam_id, appid, status, updated_at) SELECT ?1, value, 'completed', ?3 FROM json_each(?2)"
      : "INSERT OR IGNORE INTO unfinished (steam_id, appid, updated_at) SELECT ?1, value, ?3 FROM json_each(?2)";
  await env.DB.prepare(insert).bind(steamid, JSON.stringify(appids), Math.floor(Date.now() / 1000)).run();
  const { results } = await picksOf(env, steamid).all();
  return Response.json(results);
}

/**
 * `PUT /picks/<appid>/run` con `{ goal_hours, playtime }`: empieza una vuelta de un juego que es principal o secundario, con su
 * meta de horas y las horas totales (en minutos) que tiene ahora en Steam. Si ya tenía una, la reemplaza. Responde como `/picks`.
 */
async function startRun(req: Request, env: Env, appid: string) {
  if (!isAppid(Number(appid))) return new Response("appid inválido", { status: 400 });
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const body = await req.json<{ goal_hours?: unknown; playtime?: unknown }>().catch(() => null);
  const goal = body?.goal_hours;
  const playtime = body?.playtime;
  if (typeof goal !== "number" || !(goal > 0 && goal <= 100_000) || !isPlaytime(playtime)) {
    return new Response("vuelta inválida", { status: 400 });
  }
  await env.DB.prepare(
    `INSERT INTO runs (steam_id, appid, goal_hours, start_playtime, started_at)
     SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM picks WHERE steam_id = ?1 AND appid = ?2 AND status IN ('main', 'secondary'))
     ON CONFLICT (steam_id, appid) DO UPDATE
     SET goal_hours = excluded.goal_hours, start_playtime = excluded.start_playtime, started_at = excluded.started_at`,
  )
    .bind(steamid, Number(appid), goal, playtime, Math.floor(Date.now() / 1000))
    .run();
  const { results } = await picksOf(env, steamid).all();
  return Response.json(results);
}

/** Horas jugadas en minutos, como las da Steam. */
const isPlaytime = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

/** Lo más largo que puede ser una reseña, en caracteres. */
const MAX_REVIEW = 2000;
/** Cuántas veces terminado se guardan por juego; de ahí en adelante se borra la más vieja. */
const MAX_PLAYTHROUGHS = 20;

type Verdict = { rating?: unknown; review?: unknown; finished_at?: unknown; undated?: unknown };

/** La calificación, la reseña y la fecha (segundos Unix; `null` si no viene) de una vez que lo terminó, o `null` si algo no vale. */
function parseVerdict(body: Verdict | null) {
  const rating = body?.rating;
  const review = typeof body?.review === "string" ? body.review.trim() || null : (body?.review ?? null);
  const finishedAt = body?.finished_at ?? null;
  const undated = body?.undated ?? false;
  if (
    typeof rating !== "number" ||
    !(rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2)) ||
    !(review === null || (typeof review === "string" && review.length <= MAX_REVIEW)) ||
    // Un día de margen, por las zonas horarias.
    !(finishedAt === null || (Number.isInteger(finishedAt) && (finishedAt as number) > 0 && (finishedAt as number) <= Date.now() / 1000 + 86_400)) ||
    typeof undated !== "boolean"
  ) {
    return null;
  }
  return { rating, review, finishedAt: finishedAt as number | null, undated: undated ? 1 : 0 };
}

/** Deja en `reviews` la calificación y la reseña de la última vez que lo terminó (una sin fecha cuenta como la más vieja). */
const syncReview = (env: Env, steamid: string, appid: string) =>
  env.DB.prepare(
    `UPDATE reviews SET (rating, review, updated_at) =
       (SELECT rating, review, ?3 FROM playthroughs WHERE steam_id = ?1 AND appid = ?2 ORDER BY undated, finished_at DESC, id DESC LIMIT 1)
     WHERE steam_id = ?1 AND appid = ?2`,
  ).bind(steamid, Number(appid), Math.floor(Date.now() / 1000));

/**
 * `POST /picks/<appid>/playthroughs` con `{ rating, review?, finished_at | undated }`: agrega otra vez que terminó un juego ya
 * calificado, sin tocar su estado ni su vuelta. `PUT .../<id>` edita una con los mismos campos y `DELETE .../<id>` la borra si no
 * es la única (para eso se desmarca el juego). Responden como `/picks`.
 */
async function playthrough(req: Request, env: Env, appid: string, id?: string) {
  if (!isAppid(Number(appid)) || (id && !Number.isSafeInteger(Number(id)))) return new Response("juego inválido", { status: 400 });
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const verdict = req.method === "DELETE" ? null : parseVerdict(await req.json<Verdict>().catch(() => null));
  if (req.method !== "DELETE" && (!verdict || (verdict.finishedAt === null && !verdict.undated))) {
    return new Response("calificación inválida", { status: 400 });
  }
  const count =
    (await env.DB.prepare("SELECT count(*) AS n FROM playthroughs WHERE steam_id = ?1 AND appid = ?2").bind(steamid, Number(appid)).first<number>("n")) ?? 0;
  let stmt: D1PreparedStatement;
  if (!verdict) {
    if (count < 2) return new Response("es la única vez que lo terminó", { status: 409 });
    stmt = env.DB.prepare("DELETE FROM playthroughs WHERE steam_id = ?1 AND appid = ?2 AND id = ?3").bind(steamid, Number(appid), Number(id));
  } else if (id) {
    // Sin fecha conserva la que tenía: las versiones viejas de la app siempre muestran una.
    stmt = env.DB.prepare(
      `UPDATE playthroughs SET rating = ?4, review = ?5, finished_at = COALESCE(?6, finished_at), undated = ?7
       WHERE steam_id = ?1 AND appid = ?2 AND id = ?3`,
    ).bind(steamid, Number(appid), Number(id), verdict.rating, verdict.review, verdict.finishedAt, verdict.undated);
  } else {
    if (count < 1 || count >= MAX_PLAYTHROUGHS) return new Response("no se puede agregar otra vez", { status: 409 });
    stmt = env.DB.prepare(
      "INSERT INTO playthroughs (steam_id, appid, rating, review, finished_at, undated) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    ).bind(steamid, Number(appid), verdict.rating, verdict.review, verdict.finishedAt ?? Math.floor(Date.now() / 1000), verdict.undated);
  }
  await env.DB.batch([stmt, syncReview(env, steamid, appid)]);
  const { results } = await picksOf(env, steamid).all();
  return Response.json(results);
}

/**
 * `PUT /picks/<appid>/review` con `{ rating, review?, steam?, playtime?, finished_at?, undated? }`: lo marca como terminado (en
 * Steam la reseña es obligatoria), lo suma a `playthroughs` con lo que jugó según `playtime` (minutos totales) y cierra su vuelta.
 * Sin `finished_at` lo terminó ahora. Responde como `/picks`.
 */
async function rate(req: Request, env: Env, appid: string) {
  if (!isAppid(Number(appid))) return new Response("appid inválido", { status: 400 });
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const body = await req.json<Verdict & { steam?: unknown; playtime?: unknown }>().catch(() => null);
  const verdict = parseVerdict(body);
  const playtime = body?.playtime ?? null;
  const steam = body?.steam ?? false;
  if (
    !verdict ||
    typeof steam !== "boolean" ||
    (steam && verdict.review === null) ||
    !(playtime === null || isPlaytime(playtime))
  ) {
    return new Response("calificación inválida", { status: 400 });
  }
  const { rating, review, undated } = verdict;
  const now = Math.floor(Date.now() / 1000);
  // Primero el pick: la reseña lo referencia.
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO picks (steam_id, appid, status, updated_at) VALUES (?1, ?2, 'completed', ?3)
       ON CONFLICT (steam_id, appid) DO UPDATE SET status = excluded.status, replay = 0, updated_at = excluded.updated_at`,
    ).bind(steamid, Number(appid), now),
    // `steam` no se apaga: la reseña de una vuelta anterior sigue en Steam y hay que borrarla al desmarcarlo.
    env.DB.prepare(
      `INSERT INTO reviews (steam_id, appid, rating, review, steam, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (steam_id, appid) DO UPDATE
       SET rating = excluded.rating, review = excluded.review, steam = MAX(excluded.steam, reviews.steam), updated_at = excluded.updated_at`,
    ).bind(steamid, Number(appid), rating, review, steam ? 1 : 0, now),
    // Sin vuelta en curso el LEFT JOIN no encuentra nada: queda sin meta y con las horas totales.
    env.DB.prepare(
      `INSERT INTO playthroughs (steam_id, appid, rating, review, goal_hours, played, started_at, finished_at, undated)
       SELECT ?1, ?2, ?3, ?4, n.goal_hours, IIF(n.appid IS NULL, ?5, MAX(0, ?5 - n.start_playtime)), n.started_at, ?6, ?7
       FROM (SELECT 1) LEFT JOIN runs n ON n.steam_id = ?1 AND n.appid = ?2`,
    ).bind(steamid, Number(appid), rating, review, playtime, verdict.finishedAt ?? now, undated),
    env.DB.prepare("DELETE FROM runs WHERE steam_id = ?1 AND appid = ?2").bind(steamid, Number(appid)),
    env.DB.prepare(
      `DELETE FROM playthroughs WHERE steam_id = ?1 AND appid = ?2 AND id NOT IN
         (SELECT id FROM playthroughs WHERE steam_id = ?1 AND appid = ?2 ORDER BY id DESC LIMIT ?3)`,
    ).bind(steamid, Number(appid), MAX_PLAYTHROUGHS),
    syncReview(env, steamid, appid),
    ...syncCampaigns(env, steamid, now, Number(appid)),
  ]);
  const { results } = await picksOf(env, steamid).all();
  return Response.json(results);
}

// Las mismas que `CONSOLES` en src/lib/console.ts de la app. Los números son plataformas de IGDB: la consola y las anteriores que corre.
const CONSOLES: Record<string, number[]> = {
  ps5: [167, 48], // PS5, PS4
  xbox: [169, 49, 12, 11], // Series X|S, One, 360, Xbox
  switch2: [508, 130], // Switch 2, Switch
};
const isConsole = (c: unknown): c is string => typeof c === "string" && Object.hasOwn(CONSOLES, c);

/** El `image_id` de una portada en IGDB. Nunca una URL: la app de otros usuarios la carga al ver un perfil compartido. */
const isCover = (c: unknown): c is string => typeof c === "string" && /^[a-z0-9_]{1,64}$/i.test(c);

/** Lo más que se acepta que le tomó, en minutos: las 100,000 horas que también son el tope de una meta. */
const MAX_RUN_MINUTES = 6_000_000;

/** Cada vez que terminó un juego de consola, de la más vieja a la más nueva (sin fecha va primero, como en `picksOf`). */
const consolesOf = (env: Env, steamid: string) =>
  env.DB.prepare(
    `SELECT id, igdb_id, console, name, cover, rating, review, played, finished_at, undated FROM console_playthroughs
     WHERE steam_id = ?1 ORDER BY undated DESC, finished_at, id`,
  ).bind(steamid);

/**
 * `GET /console` da cada vez que terminó un juego de consola; `POST` agrega una (`{ igdb_id, console, name, cover?, played?, ...Verdict }`), y
 * `PUT` (`{ played?, ...Verdict }`) y `DELETE /console/<id>` la editan y la borran. Todos responden con la lista completa.
 */
async function consoles(req: Request, env: Env, id?: string) {
  if (id && !Number.isSafeInteger(Number(id))) return new Response("juego inválido", { status: 400 });
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  if (req.method !== "GET") {
    const limited = await throttle(env, steamid);
    if (limited) return limited;
  }
  if (req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM console_playthroughs WHERE steam_id = ?1 AND id = ?2").bind(steamid, Number(id)).run();
  } else if (req.method !== "GET") {
    const body = await req
      .json<Verdict & { igdb_id?: unknown; console?: unknown; name?: unknown; cover?: unknown; played?: unknown }>()
      .catch(() => null);
    const verdict = parseVerdict(body);
    if (!verdict || (verdict.finishedAt === null && !verdict.undated)) return new Response("calificación inválida", { status: 400 });
    const played = body!.played ?? null;
    if (!(played === null || (isPlaytime(played) && played <= MAX_RUN_MINUTES))) return new Response("horas inválidas", { status: 400 });
    if (id) {
      await env.DB.prepare(
        `UPDATE console_playthroughs SET rating = ?3, review = ?4, finished_at = COALESCE(?5, finished_at), undated = ?6, played = ?7
         WHERE steam_id = ?1 AND id = ?2`,
      )
        .bind(steamid, Number(id), verdict.rating, verdict.review, verdict.finishedAt, verdict.undated, played)
        .run();
    } else {
      const { igdb_id, console, cover = null } = body!;
      const name = typeof body!.name === "string" ? body!.name.trim() : "";
      // Los id de IGDB también caben en 32 bits.
      if (!isAppid(igdb_id) || !isConsole(console) || !name || name.length > 500 || !(cover === null || isCover(cover))) {
        return new Response("juego inválido", { status: 400 });
      }
      const count = await env.DB.prepare(
        "SELECT count(*) AS n FROM console_playthroughs WHERE steam_id = ?1 AND igdb_id = ?2 AND console = ?3",
      )
        .bind(steamid, igdb_id, console)
        .first<number>("n");
      if ((count ?? 0) >= MAX_PLAYTHROUGHS) return new Response("no se puede agregar otra vez", { status: 409 });
      await env.DB.prepare(
        `INSERT INTO console_playthroughs (steam_id, igdb_id, console, name, cover, rating, review, finished_at, undated, played)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
      )
        .bind(
          steamid,
          igdb_id,
          console,
          name,
          cover,
          verdict.rating,
          verdict.review,
          verdict.finishedAt ?? Math.floor(Date.now() / 1000),
          verdict.undated,
          played,
        )
        .run();
    }
  }
  const { results } = await consolesOf(env, steamid).all();
  return Response.json(results);
}

// shortcut: cada instancia del Worker pide su propio token y Twitch sólo mantiene vivos 25; si llega a haber tantas, guardarlo en la D1.
let twitchToken: { value: string; expires: number } | undefined;

async function twitchAuth(id: string, secret: string) {
  if (twitchToken && twitchToken.expires > Date.now()) return twitchToken.value;
  const body = new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" });
  const res = await fetch("https://id.twitch.tv/oauth2/token", { method: "POST", body });
  if (!res.ok) throw new Error(`Twitch respondió ${res.status} al pedir el token`);
  const { access_token, expires_in } = await res.json<{ access_token: string; expires_in: number }>();
  // Un minuto de margen, para no usarlo justo al caducar.
  twitchToken = { value: access_token, expires: Date.now() + (expires_in - 60) * 1000 };
  return access_token;
}

// Los `game_type` de IGDB que se pueden terminar: todos menos mods (5), temporadas (7), paquetes de contenido (13) y actualizaciones (14).
const FINISHABLE = [0, 1, 2, 3, 4, 6, 8, 9, 10, 11, 12];

/** Lo más largo que se le pasa a la búsqueda de IGDB. */
const MAX_QUERY = 100;

/** `GET /console/search?console=<consola>&q=<texto>`: hasta 20 juegos de IGDB. Pasa por aquí porque IGDB pide un secreto. */
async function searchConsole(req: Request, env: Env, params: URLSearchParams) {
  const console_ = params.get("console");
  // Lo que en la consulta de IGDB cierra la cadena o la instrucción.
  const q = (params.get("q") ?? "").replace(/["\\;]/g, " ").trim().slice(0, MAX_QUERY);
  if (!isConsole(console_) || !q) return new Response("búsqueda inválida", { status: 400 });
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  // IGDB acepta 4 peticiones por segundo entre todos: que nadie se las acabe con un script.
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const { TWITCH_CLIENT_ID: id, TWITCH_CLIENT_SECRET: secret } = env;
  if (!id || !secret) return new Response("la búsqueda no está configurada", { status: 503 });

  const ask = async () =>
    fetch("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: { "Client-ID": id, Authorization: `Bearer ${await twitchAuth(id, secret)}` },
      body: `search "${q}"; fields name, cover.image_id, first_release_date; where platforms = (${CONSOLES[console_]}) & version_parent = null & game_type = (${FINISHABLE}); limit 20;`,
    });
  let res = await ask();
  if (res.status === 401) {
    twitchToken = undefined;
    res = await ask();
  }
  if (!res.ok) {
    console.error(`IGDB respondió ${res.status}`);
    // Nunca su 401: la app lo tomaría por un token nuestro rechazado y sacaría al usuario.
    return new Response("IGDB no respondió", { status: res.status === 429 ? 429 : 502 });
  }
  const games = await res.json<{ id: number; name: string; cover?: { image_id: string }; first_release_date?: number }[]>();
  return Response.json(
    games.map((g) => ({
      igdb_id: g.id,
      name: g.name,
      cover: isCover(g.cover?.image_id) ? g.cover.image_id : null,
      year: g.first_release_date == null ? null : new Date(g.first_release_date * 1000).getUTCFullYear(),
    })),
  );
}

/** Lo que se puede hacer en Descubrir y en Biblioteca; los mismos nombres que `Action` en `src/Discover.tsx` de la app. */
const ACTIONS = [
  "suggest", // la app sugirió `appid`
  "skip", // "Hoy no, tira otra vez"
  "play_main",
  "play_secondary",
  "ban",
  "complete",
  "change", // "Cambiar de juego"
  "drop", // "Dejar de jugarlo"
  "want_secondary",
  "only_uncompleted_on",
  "only_uncompleted_off",
  "library_main", // eligió `appid` como principal desde Biblioteca (reemplaza al que hubiera)
  "library_secondary",
];

/** `POST /actions` con `{ action, appid? }`: guarda una acción en el historial del usuario. */
async function action(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const body = await req.json<{ action?: unknown; appid?: unknown }>().catch(() => null);
  const action = body?.action;
  const appid = body?.appid ?? null;
  if (!ACTIONS.includes(action as string) || !(appid === null || isAppid(appid))) {
    return new Response("acción inválida", { status: 400 });
  }
  await env.DB.prepare("INSERT INTO actions (steam_id, action, appid, created_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(steamid, action, appid, Math.floor(Date.now() / 1000))
    .run();
  return new Response(null, { status: 204 });
}

/** `GET /actions`: las últimas acciones del usuario, de la más reciente a la más vieja. */
async function history(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const { results } = await historyOf(env, steamid).all();
  return Response.json(results);
}

const historyOf = (env: Env, steamid: string) =>
  env.DB.prepare("SELECT action, appid, created_at FROM actions WHERE steam_id = ?1 ORDER BY id DESC LIMIT 200").bind(steamid);

const DAY_MS = 86_400_000;

/** Un día que existe (`AAAA-MM-DD`), de `maxAge` días de antigüedad como mucho. Es el del usuario: puede ir uno adelante de UTC. */
function isDay(day: unknown, maxAge = Infinity): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const time = Date.parse(day);
  // Al volver a escribirlo, un 31 de febrero sale como marzo.
  return time <= Date.now() + DAY_MS && time >= Date.now() - maxAge * DAY_MS && new Date(time).toISOString().startsWith(day);
}

/** El número al azar que distingue a cada equipo del usuario. */
const isDevice = (d: unknown): d is string => typeof d === "string" && /^[0-9a-f]{16}$/.test(d);

/** Cuántos totales o sesiones se aceptan por petición (`MAX_SENT` en crates/core/src/playtime.rs de la app). */
const MAX_PLAYED = 100;

type Played = { day: string; appid: number; seconds: number };

const isPlayed = (p: Partial<Played> | null): p is Played =>
  p != null && isDay(p.day) && isAppid(p.appid) && Number.isInteger(p.seconds) && p.seconds! >= 0 && p.seconds! <= 86_400;

/** Las metas del usuario, de la más vieja a la más nueva, lo que jugó cada día por juego y equipo, y qué día llegó cada juego al 100 %. */
async function playtimeOf(env: Env, steamid: string) {
  // shortcut: manda todo el historial (unas dos filas por día); si llega a pesar, pedirlo por año.
  const [goals, played, hundred] = await env.DB.batch([
    env.DB.prepare("SELECT day, minutes, days FROM goals WHERE steam_id = ?1 ORDER BY day").bind(steamid),
    env.DB.prepare("SELECT device, day, appid, seconds FROM play_days WHERE steam_id = ?1 ORDER BY day").bind(steamid),
    // La sesión en la que pasó la meta. Si ya la había pasado antes de la primera guardada, no se sabe cuándo fue.
    env.DB.prepare(
      `SELECT day, appid FROM (
         SELECT day, appid, started_at, minutes + played >= goal_hours * 60 AS reached,
                COALESCE(LAG(minutes + played >= goal_hours * 60) OVER (PARTITION BY appid ORDER BY started_at),
                         minutes >= goal_hours * 60) AS already
         FROM play_sessions WHERE steam_id = ?1
       ) WHERE reached AND NOT already ORDER BY started_at`,
    ).bind(steamid),
  ]);
  return Response.json({ goals: goals.results, played: played.results, hundred: hundred.results });
}

/**
 * `GET /playtime`: las metas, lo jugado cada día y cuándo llegó cada juego al 100 %. `PUT` con `{ device, played: [{ day, appid, seconds }] }` guarda el total de
 * ese equipo en cada día y juego (nunca baja: repetirlo o que llegue en desorden no cambia nada) y responde igual.
 */
async function playtime(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  if (req.method === "PUT") {
    const limited = await throttle(env, steamid);
    if (limited) return limited;
    const body = await req.json<{ device?: unknown; played?: unknown }>().catch(() => null);
    const device = body?.device;
    const played = body?.played;
    if (
      !isDevice(device) ||
      !Array.isArray(played) ||
      played.length > MAX_PLAYED ||
      !played.every(isPlayed)
    ) {
      return new Response("tiempo jugado inválido", { status: 400 });
    }
    // Una sola consulta: D1 limita cuántas se hacen por petición. El WHERE evita que SQLite tome el ON por el de un JOIN.
    await env.DB.prepare(
      `INSERT INTO play_days (steam_id, day, appid, device, seconds)
       SELECT ?1, value ->> 'day', value ->> 'appid', ?2, value ->> 'seconds' FROM json_each(?3) WHERE true
       ON CONFLICT (steam_id, day, appid, device) DO UPDATE SET seconds = MAX(seconds, excluded.seconds)`,
    )
      .bind(steamid, device, JSON.stringify(played))
      .run();
  }
  return playtimeOf(env, steamid);
}

type PlaySession = { day: string; started_at: number; appid: number; slot: string; minutes: number; played: number; goal_hours: number };

const isPlaySession = (s: Partial<PlaySession> | null): s is PlaySession =>
  s != null &&
  isDay(s.day) &&
  Number.isInteger(s.started_at) &&
  s.started_at! > 0 &&
  s.started_at! * 1000 <= Date.now() + DAY_MS &&
  isAppid(s.appid) &&
  (s.slot === "main" || s.slot === "secondary") &&
  isPlaytime(s.minutes) &&
  isPlaytime(s.played) &&
  s.minutes + s.played <= MAX_RUN_MINUTES &&
  typeof s.goal_hours === "number" &&
  s.goal_hours > 0 &&
  s.goal_hours <= 100_000;

/**
 * `PUT /sessions` con `{ device, sessions: PlaySession[] }`: guarda las sesiones de ese equipo. Una en curso se manda varias
 * veces y vale la más larga: repetirla o que llegue en desorden no la acorta.
 */
async function saveSessions(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const body = await req.json<{ device?: unknown; sessions?: unknown }>().catch(() => null);
  const device = body?.device;
  const sessions = body?.sessions;
  if (!isDevice(device) || !Array.isArray(sessions) || sessions.length > MAX_PLAYED || !sessions.every(isPlaySession)) {
    return new Response("sesiones inválidas", { status: 400 });
  }
  // Una sola consulta con WHERE, como en `playtime`.
  await env.DB.prepare(
    `INSERT INTO play_sessions (steam_id, device, started_at, appid, day, slot, minutes, played, goal_hours)
     SELECT ?1, ?2, value ->> 'started_at', value ->> 'appid', value ->> 'day', value ->> 'slot', value ->> 'minutes',
            value ->> 'played', value ->> 'goal_hours' FROM json_each(?3) WHERE true
     ON CONFLICT (steam_id, device, started_at, appid) DO UPDATE
     SET slot = excluded.slot, minutes = excluded.minutes, played = excluded.played, goal_hours = excluded.goal_hours
     WHERE excluded.played >= play_sessions.played`,
  )
    .bind(steamid, device, JSON.stringify(sessions))
    .run();
  return new Response(null, { status: 204 });
}

/**
 * `PUT /goal` con `{ day, minutes, days }`: la meta que vale desde `day`, que es hoy para el usuario (0 minutos la quita).
 * Responde como `/playtime`.
 */
async function setGoal(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  const body = await req.json<{ day?: unknown; minutes?: unknown; days?: unknown }>().catch(() => null);
  const between = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  // Dos días de margen, por las zonas horarias: no se cambian las metas de días pasados.
  if (!isDay(body?.day, 2) || !between(body.minutes, 0, 1440) || !between(body.days, 1, 7)) {
    return new Response("meta inválida", { status: 400 });
  }
  await env.DB.prepare(
    `INSERT INTO goals (steam_id, day, minutes, days) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (steam_id, day) DO UPDATE SET minutes = excluded.minutes, days = excluded.days`,
  )
    .bind(steamid, body.day, body.minutes, body.days)
    .run();
  return playtimeOf(env, steamid);
}

/** Un juego de la biblioteca como lo manda la app (`Game` en src/lib/games.ts); `playtime` en minutos. */
type Game = { appid: number; name: string; owned: boolean; playtime: number };

const isGame = (g: Partial<Game> | null): g is Game =>
  g != null &&
  isAppid(g.appid) &&
  typeof g.name === "string" &&
  g.name.length <= 500 &&
  typeof g.owned === "boolean" &&
  Number.isInteger(g.playtime) &&
  g.playtime! >= 0;

/** Lo más que cabe en una fila de D1 (2 MB), con margen. */
const MAX_LIBRARY_BYTES = 1_900_000;

/**
 * `PUT /profile` con `{ completed_hours, games }`: el usuario comparte su perfil con los demás (su biblioteca, su meta de horas
 * y, con eso, sus juegos elegidos y su historial). `DELETE /profile` deja de compartirlo y borra la biblioteca.
 */
async function share(req: Request, env: Env) {
  const steamid = await authorize(req, env);
  if (!steamid) return unauthorized();
  const limited = await throttle(env, steamid);
  if (limited) return limited;
  if (req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM shared_profiles WHERE steam_id = ?1").bind(steamid).run();
    return new Response(null, { status: 204 });
  }
  const body = await req.json<{ completed_hours?: unknown; games?: unknown }>().catch(() => null);
  const hours = body?.completed_hours;
  const games = body?.games;
  if (typeof hours !== "number" || !(hours > 0 && hours <= 100_000) || !Array.isArray(games) || !games.every(isGame)) {
    return new Response("perfil inválido", { status: 400 });
  }
  // Sólo estos campos: lo que no está en el aviso de privacidad no se guarda.
  const library = JSON.stringify(games.map(({ appid, name, owned, playtime }) => ({ appid, name, owned, playtime })));
  if (encoder.encode(library).length > MAX_LIBRARY_BYTES) return new Response("biblioteca demasiado grande", { status: 413 });
  await env.DB.prepare(
    `INSERT INTO shared_profiles (steam_id, completed_hours, games, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (steam_id) DO UPDATE SET completed_hours = excluded.completed_hours, games = excluded.games, updated_at = excluded.updated_at`,
  )
    .bind(steamid, hours, library, Math.floor(Date.now() / 1000))
    .run();
  return new Response(null, { status: 204 });
}

/** `GET /users/<steamid>`: el perfil que compartió ese usuario, o `null` si no lo comparte. */
async function sharedProfile(req: Request, env: Env, steamid: string) {
  if (!(await authorize(req, env))) return unauthorized();
  const row = await env.DB.prepare("SELECT completed_hours, games FROM shared_profiles WHERE steam_id = ?1")
    .bind(steamid)
    .first<{ completed_hours: number; games: string }>();
  if (!row) return Response.json(null);
  const [picks, actions, console] = await env.DB.batch([picksOf(env, steamid), historyOf(env, steamid), consolesOf(env, steamid)]);
  return Response.json({
    completed_hours: row.completed_hours,
    games: JSON.parse(row.games),
    picks: picks.results,
    actions: actions.results,
    console: console.results,
  });
}

/** El SteamID64 si Steam confirma que firmó esta respuesta para nuestro `return_to`; si no, `null`. */
export async function verifyOpenId(params: URLSearchParams, returnTo: string, fetcher: typeof fetch = fetch) {
  const signed = params.get("openid.signed")?.split(",") ?? [];
  const claimed = params.get("openid.claimed_id")?.match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  // El nonce empieza con la hora en que Steam la emitió: una respuesta vieja no se acepta.
  const issued = Date.parse(params.get("openid.response_nonce")?.slice(0, 20) ?? "");
  if (
    params.get("openid.mode") !== "id_res" ||
    // Sin esto valdría una respuesta que Steam firmó para otra web.
    params.get("openid.return_to") !== returnTo ||
    !["claimed_id", "return_to", "response_nonce"].every((f) => signed.includes(f)) ||
    !(Date.now() - issued < 5 * 60 * 1000) ||
    !claimed
  ) {
    return null;
  }
  const check = new URLSearchParams(params);
  check.set("openid.mode", "check_authentication");
  const res = await fetcher(STEAM_OPENID, { method: "POST", body: check });
  return /^is_valid:true$/m.test(await res.text()) ? claimed[1] : null;
}

async function profile(steamid: string, key: string) {
  const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?${new URLSearchParams({ key, steamids: steamid })}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GetPlayerSummaries respondió ${res.status}`);
  const { response } = await res.json<{ response: { players: { personaname: string; avatarfull: string }[] } }>();
  const p = response.players[0];
  return { name: p?.personaname ?? steamid, avatar: p?.avatarfull ?? null };
}

const encoder = new TextEncoder();
const hmacKey = (secret: string) =>
  crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** `<steamid>.<caducidad>.<firma>`. La app lee el steamid del principio. */
export async function sign(steamid: string, exp: number, secret: string) {
  const payload = `${steamid}.${exp}`;
  return `${payload}.${hex(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload)))}`;
}

/** El steamid del token si lo firmamos nosotros y no ha caducado; si no, `null`. */
export async function verify(token: string, secret: string, now = Date.now() / 1000) {
  const parts = token.split(".");
  const [steamid, exp, sig] = parts;
  if (parts.length !== 3 || !/^[0-9a-f]{64}$/.test(sig) || !(Number(exp) > now)) return null;
  const bytes = Uint8Array.from(sig.match(/../g)!, (h) => parseInt(h, 16));
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), bytes, encoder.encode(`${steamid}.${exp}`));
  return ok ? steamid : null;
}

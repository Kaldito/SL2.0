// API de SL2.0: registra a los usuarios con Steam OpenID, lista a los registrados y guarda los juegos que eligen.

export interface Env {
  DB: D1Database;
  /** Web API key de Steam, para el nombre y el avatar (`GetPlayerSummaries`). */
  STEAM_API_KEY: string;
  /** Con lo que se firman los tokens; si cambia, todos tienen que volver a unirse. */
  TOKEN_SECRET: string;
  /** Cuántas escrituras puede hacer cada usuario (`[[ratelimits]]` en wrangler.toml), para que nadie llene la D1. */
  WRITES: RateLimit;
}

const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const TOKEN_TTL = 365 * 24 * 60 * 60;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/login") return login(req, env, `${url.origin}/openid/return`);
    if (req.method === "GET" && url.pathname === "/users") return users(req, env);
    const pick = url.pathname.match(/^\/picks(?:\/(\d+))?$/);
    if (pick) return picks(req, env, pick[1]);
    if (req.method === "POST" && url.pathname === "/actions") return action(req, env);
    if (req.method === "GET" && url.pathname === "/actions") return history(req, env);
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

async function users(req: Request, env: Env) {
  if (!(await authorize(req, env))) return unauthorized();
  const { results } = await env.DB.prepare("SELECT steam_id, persona_name, avatar_url FROM users ORDER BY created_at").all();
  return Response.json(results);
}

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
  if (appid && req.method === "PUT") {
    const status = await req.text();
    if (!STATUSES.includes(status)) return new Response("estado inválido", { status: 400 });
    const upsert = env.DB.prepare(
      `INSERT INTO picks (steam_id, appid, status, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (steam_id, appid) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    ).bind(steamid, Number(appid), status, Math.floor(Date.now() / 1000));
    // Sólo hay un principal y un secundario (`picks_one_per_slot`): el nuevo reemplaza al que había, en la misma transacción.
    const replaced = env.DB.prepare("DELETE FROM picks WHERE steam_id = ?1 AND status = ?2 AND appid != ?3").bind(steamid, status, Number(appid));
    await env.DB.batch(status === "main" || status === "secondary" ? [replaced, upsert] : [upsert]);
  } else if (appid && req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM picks WHERE steam_id = ?1 AND appid = ?2").bind(steamid, Number(appid)).run();
  } else if (appid || req.method !== "GET") {
    return new Response("no encontrado", { status: 404 });
  }
  const { results } = await env.DB.prepare("SELECT appid, status FROM picks WHERE steam_id = ?1").bind(steamid).all();
  return Response.json(results);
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
  const { results } = await env.DB.prepare("SELECT action, appid, created_at FROM actions WHERE steam_id = ?1 ORDER BY id DESC LIMIT 200")
    .bind(steamid)
    .all();
  return Response.json(results);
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

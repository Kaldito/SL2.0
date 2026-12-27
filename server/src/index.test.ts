import { afterEach, expect, test, vi } from "vitest";
import Worker, { type Env, sign, verify, verifyOpenId } from "./index";

const RETURN_TO = "https://api.example/openid/return";
const ME = "76561198000000001";

afterEach(() => vi.unstubAllGlobals());

/** Lo que manda Steam al redirigir a `return_to`, emitido hace `ageMs`. */
function steamResponse(ageMs = 0) {
  const issued = new Date(Date.now() - ageMs).toISOString().slice(0, 19) + "Z";
  return new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": "https://steamcommunity.com/openid/login",
    "openid.claimed_id": `https://steamcommunity.com/openid/id/${ME}`,
    "openid.identity": `https://steamcommunity.com/openid/id/${ME}`,
    "openid.return_to": RETURN_TO,
    "openid.response_nonce": `${issued}abc123`,
    "openid.assoc_handle": "1234567890",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "firma",
  });
}

/** Steam contestando a `check_authentication`; guarda lo que se le preguntó. */
function steam(valid: boolean) {
  const asked: URLSearchParams[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    asked.push(init.body as URLSearchParams);
    return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${valid}\n`);
  }) as typeof fetch;
  return { fetcher, asked };
}

test("acepta la respuesta de OpenID sólo si Steam confirma que la firmó para nuestro return_to", async () => {
  const ok = steam(true);
  expect(await verifyOpenId(steamResponse(), RETURN_TO, ok.fetcher)).toBe(ME);
  expect(ok.asked[0].get("openid.mode")).toBe("check_authentication");
  expect(ok.asked[0].get("openid.sig")).toBe("firma");

  expect(await verifyOpenId(steamResponse(), RETURN_TO, steam(false).fetcher)).toBeNull();
});

test("rechaza sin preguntarle a Steam las respuestas para otra web, viejas o con campos sin firmar", async () => {
  const { fetcher, asked } = steam(true);
  expect(await verifyOpenId(steamResponse(), "https://otra.web/openid/return", fetcher)).toBeNull();
  expect(await verifyOpenId(steamResponse(10 * 60 * 1000), RETURN_TO, fetcher)).toBeNull();

  const unsigned = steamResponse();
  unsigned.set("openid.signed", "signed,op_endpoint,identity,response_nonce,assoc_handle");
  expect(await verifyOpenId(unsigned, RETURN_TO, fetcher)).toBeNull();

  const notSteam = steamResponse();
  notSteam.set("openid.claimed_id", "https://otra.web/openid/id/76561198000000001");
  expect(await verifyOpenId(notSteam, RETURN_TO, fetcher)).toBeNull();

  expect(asked).toHaveLength(0);
});

test("el token sólo vale con nuestra firma, sin cambios y antes de caducar", async () => {
  const token = await sign(ME, 2000, "secreto");
  expect(await verify(token, "secreto", 1000)).toBe(ME);
  expect(await verify(token, "otro-secreto", 1000)).toBeNull();
  expect(await verify(token, "secreto", 3000)).toBeNull();
  expect(await verify(token.replace(ME, "76561198000000002"), "secreto", 1000)).toBeNull();
  expect(await verify(token.replace(".2000.", ".9999."), "secreto", 1000)).toBeNull();
  expect(await verify("basura", "secreto", 1000)).toBeNull();
});

/**
 * El Worker con una D1 en la que el usuario existe y un límite que deja escribir `allowed` veces.
 * `shared` es la fila de `shared_profiles` que devuelve la D1; `bound`, los parámetros de cada consulta;
 * `played`, cuántas veces terminó el juego.
 */
async function worker(allowed: number, shared: { completed_hours: number; games: string } | null = null, played = 1) {
  const token = await sign(ME, Math.floor(Date.now() / 1000) + 60, "secreto");
  const writes: string[] = [];
  const bound: unknown[][] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: (...args: unknown[]) => {
        bound.push(args);
        return {
          first: async () => (sql.includes("shared_profiles") ? shared : sql.includes("count(*)") ? played : 1),
          run: async () => ({}),
          all: async () => ({ results: [{ action: "skip", appid: 570, created_at: 1 }] }),
        };
      },
    }),
    batch: (stmts: { all: () => Promise<unknown> }[]) => Promise.all(stmts.map((s) => s.all())),
  };
  const env = {
    DB: db,
    TOKEN_SECRET: "secreto",
    TWITCH_CLIENT_ID: "twitch-id",
    TWITCH_CLIENT_SECRET: "twitch-secreto",
    WRITES: { limit: async ({ key }: { key: string }) => ({ success: writes.push(key) <= allowed }) },
  } as unknown as Env;
  const call = (method: string, path: string, body?: string) =>
    Worker.fetch(new Request(`https://api.example${path}`, { method, body, headers: { Authorization: `Bearer ${token}` } }) as never, env);
  return { call, writes, bound, env };
}

test("rechaza appids que no caben en un u32 antes de tocar la D1", async () => {
  const { call, writes } = await worker(99);
  for (const appid of ["0", "4294967296", "99999999999999999999"]) {
    expect((await call("PUT", `/picks/${appid}`, "banned")).status).toBe(400);
  }
  expect((await call("POST", "/actions", JSON.stringify({ action: "suggest", appid: 4294967296 }))).status).toBe(400);
  expect(writes).toHaveLength(1); // sólo la acción llegó al límite; los PUT ni eso
});

test("con el límite agotado las escrituras responden 429 sin guardar nada", async () => {
  const { call, writes } = await worker(1);
  expect((await call("POST", "/actions", JSON.stringify({ action: "skip" }))).status).toBe(204);
  expect((await call("POST", "/actions", JSON.stringify({ action: "skip" }))).status).toBe(429);
  expect((await call("DELETE", "/picks/570")).status).toBe(429);
  expect(writes).toEqual([ME, ME, ME]);
});

test("calificar exige de 0.5 a 5 en medias estrellas y una reseña opcional de hasta 2000 caracteres", async () => {
  const { call, bound } = await worker(99);
  for (const body of [
    { rating: 0 },
    { rating: 0.25 },
    { rating: 5.5 },
    { rating: 4.3 },
    { rating: "4" },
    {},
    { rating: 4, review: 7 },
    { rating: 4, review: "a".repeat(2001) },
    { rating: 4, review: "Bueno", steam: 1 },
    // En Steam no hay reseña sin texto.
    { rating: 4, review: "  ", steam: true },
    null,
  ]) {
    expect((await call("PUT", "/picks/570/review", JSON.stringify(body))).status).toBe(400);
  }
  expect((await call("PUT", "/picks/0/review", JSON.stringify({ rating: 4 }))).status).toBe(400);

  expect((await call("PUT", "/picks/570/review", JSON.stringify({ rating: 0.5 }))).status).toBe(200);
  expect(bound.at(-8)).toEqual([ME, 570, 0.5, null, 0, expect.any(Number)]);

  expect((await call("PUT", "/picks/570/review", JSON.stringify({ rating: 4.5, review: "  Buenísimo  " }))).status).toBe(200);
  // El pick, la última reseña, esta vez en `playthroughs` (sin `playtime`, como las versiones viejas), cerrar la vuelta, el
  // tope por juego, la reseña vigente, lo que cierra y abre en `campaigns` y la lista.
  expect(bound.slice(-9)).toEqual([
    [ME, 570, expect.any(Number)],
    [ME, 570, 4.5, "Buenísimo", 0, expect.any(Number)],
    [ME, 570, 4.5, "Buenísimo", null, expect.any(Number), 0],
    [ME, 570],
    [ME, 570, 20],
    [ME, 570, expect.any(Number)],
    [ME, expect.any(Number), 570],
    [ME],
    [ME],
  ]);
  // Una reseña en blanco no se guarda.
  await call("PUT", "/picks/570/review", JSON.stringify({ rating: 1, review: "   " }));
  expect(bound.at(-8)).toEqual([ME, 570, 1, null, 0, expect.any(Number)]);
  await call("PUT", "/picks/570/review", JSON.stringify({ rating: 2, review: "Meh", steam: true, playtime: 600 }));
  expect(bound.slice(-8, -6)).toEqual([
    [ME, 570, 2, "Meh", 1, expect.any(Number)],
    [ME, 570, 2, "Meh", 600, expect.any(Number), 0],
  ]);
  expect((await call("PUT", "/picks/570/review", JSON.stringify({ rating: 2, playtime: 1.5 }))).status).toBe(400);
});

test("calificar acepta cuándo lo terminó o que no lo recuerda", async () => {
  const { call, bound } = await worker(99);
  const future = Math.floor(Date.now() / 1000) + 2 * 86_400;
  for (const extra of [{ finished_at: 0 }, { finished_at: 1.5 }, { finished_at: "2019" }, { finished_at: future }, { undated: 1 }]) {
    expect((await call("PUT", "/picks/570/review", JSON.stringify({ rating: 4, ...extra }))).status).toBe(400);
  }
  await call("PUT", "/picks/570/review", JSON.stringify({ rating: 4, finished_at: 1_560_000_000 }));
  expect(bound.at(-7)).toEqual([ME, 570, 4, null, null, 1_560_000_000, 0]);
  await call("PUT", "/picks/570/review", JSON.stringify({ rating: 4, undated: true }));
  expect(bound.at(-7)).toEqual([ME, 570, 4, null, null, expect.any(Number), 1]);
});

test("agrega, edita y borra una vez terminado, siempre del usuario que pregunta", async () => {
  const { call, bound } = await worker(99, null, 2);
  const now = expect.any(Number);
  const body = JSON.stringify({ rating: 4, review: " Sí ", finished_at: 1_560_000_000 });
  expect((await call("POST", "/picks/570/playthroughs", body)).status).toBe(200);
  expect(bound.slice(-3)).toEqual([[ME, 570, 4, "Sí", 1_560_000_000, 0], [ME, 570, now], [ME]]);
  expect((await call("PUT", "/picks/570/playthroughs/7", JSON.stringify({ rating: 2, undated: true }))).status).toBe(200);
  expect(bound.slice(-3)).toEqual([[ME, 570, 7, 2, null, null, 1], [ME, 570, now], [ME]]);
  expect((await call("DELETE", "/picks/570/playthroughs/7")).status).toBe(200);
  expect(bound.slice(-3)).toEqual([[ME, 570, 7], [ME, 570, now], [ME]]);

  // Ni fecha ni «sin fecha», y rutas que no existen.
  expect((await call("PUT", "/picks/570/playthroughs/7", JSON.stringify({ rating: 2 }))).status).toBe(400);
  expect((await call("POST", "/picks/0/playthroughs", body)).status).toBe(400);
  expect((await call("POST", "/picks/570/playthroughs/7", body)).status).toBe(404);
  expect((await call("DELETE", "/picks/570/playthroughs")).status).toBe(404);
});

test("no borra la única vez terminado, ni agrega a un juego sin calificar o con el tope", async () => {
  const body = JSON.stringify({ rating: 4, undated: true });
  expect((await (await worker(99, null, 1)).call("DELETE", "/picks/570/playthroughs/7")).status).toBe(409);
  expect((await (await worker(99, null, 0)).call("POST", "/picks/570/playthroughs", body)).status).toBe(409);
  expect((await (await worker(99, null, 20)).call("POST", "/picks/570/playthroughs", body)).status).toBe(409);
});

test("empezar una vuelta exige una meta y las horas que lleva", async () => {
  const { call, bound } = await worker(99);
  for (const body of [{ goal_hours: 0, playtime: 60 }, { goal_hours: "10", playtime: 60 }, { goal_hours: 10 }, { goal_hours: 10, playtime: -1 }, null]) {
    expect((await call("PUT", "/picks/570/run", JSON.stringify(body))).status).toBe(400);
  }
  expect((await call("PUT", "/picks/570/run", JSON.stringify({ goal_hours: 12.5, playtime: 600 }))).status).toBe(200);
  expect(bound.slice(-2)).toEqual([[ME, 570, 12.5, 600, expect.any(Number)], [ME]]);
});

test("volver a jugar uno terminado conserva su calificación; vetarlo la borra", async () => {
  const { call, bound } = await worker(99);
  const now = expect.any(Number);
  // Lo que cierra y abre en `campaigns`, y la lista.
  const rest = [[ME, now, null], [ME], [ME]];
  // El upsert (se arma primero), el que estaba de principal se quita o, si lo volvía a jugar, regresa a terminado.
  await call("PUT", "/picks/570", "main");
  expect(bound.slice(-6)).toEqual([[ME, 570, "main", now], [ME, "main", 570], [ME, "main", 570, now], ...rest]);
  // Dejarlo: se borra o regresa a terminado.
  await call("DELETE", "/picks/570");
  expect(bound.slice(-5)).toEqual([[ME, 570], [ME, 570, now], ...rest]);
  // Sólo el veto toca `reviews`.
  await call("PUT", "/picks/570", "banned");
  expect(bound.slice(-5)).toEqual([[ME, 570, "banned", now], [ME, 570], ...rest]);
});

test("marcar «aún no lo termino» y quitarlo responden con la lista y gastan una escritura", async () => {
  const { call, bound, writes } = await worker(99);
  const res = await call("PUT", "/picks/570/unfinished");
  expect(res.status).toBe(200);
  expect(bound.slice(-2)).toEqual([[ME, 570, expect.any(Number)], [ME]]);
  await call("DELETE", "/picks/570/unfinished");
  expect(bound.slice(-2)).toEqual([[ME, 570], [ME]]);
  expect((await call("PUT", "/picks/0/unfinished")).status).toBe(400);
  expect((await call("GET", "/picks/570/unfinished")).status).toBe(404);
  await call("PUT", "/picks/570/sidelined");
  expect(bound.slice(-2)).toEqual([[ME, 570, expect.any(Number)], [ME]]);
  await call("PUT", "/picks/570/replayable");
  expect(bound.slice(-2)).toEqual([[ME, 570, expect.any(Number)], [ME]]);
  expect((await call("PUT", "/picks/570/otra")).status).toBe(404);
  expect(writes).toEqual([ME, ME, ME, ME]);
});

test("marcar varios juegos a la vez rechaza lo inválido sin guardar nada", async () => {
  const { call, bound } = await worker(99);
  for (const body of [
    {},
    { status: "main", appids: [570] },
    { status: "completed", appids: 570 },
    { status: "completed", appids: [570, 0] },
    { status: "unfinished", appids: Array(5001).fill(570) },
  ]) {
    expect((await call("PUT", "/picks", JSON.stringify(body))).status).toBe(400);
  }
  expect(bound.every((args) => args.length === 1)).toBe(true); // sólo `authorize`
});

test("el historial se lee sin gastar escrituras", async () => {
  const { call, writes } = await worker(0);
  const res = await call("GET", "/actions");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual([{ action: "skip", appid: 570, created_at: 1 }]);
  expect(writes).toHaveLength(0);
});

test("compartir el perfil guarda sólo los campos conocidos de cada juego y rechaza lo inválido", async () => {
  const { call, bound } = await worker(99);
  const game = { appid: 400, name: "Portal", owned: false, playtime: 577 };
  for (const body of [
    { completed_hours: 0, games: [game] },
    { completed_hours: "10", games: [game] },
    { completed_hours: 10 },
    { completed_hours: 10, games: [{ ...game, appid: 0 }] },
    { completed_hours: 10, games: [{ ...game, playtime: -1 }] },
    { completed_hours: 10, games: [null] },
    null,
  ]) {
    expect((await call("PUT", "/profile", JSON.stringify(body))).status).toBe(400);
  }
  // Los dueños del préstamo familiar son de otros usuarios: no se guardan aunque la app los mande.
  const extra = { ...game, owner_steamids: ["76561198000000002"] };
  expect((await call("PUT", "/profile", JSON.stringify({ completed_hours: 12.5, games: [extra] }))).status).toBe(204);
  expect(bound.at(-1)).toEqual([ME, 12.5, JSON.stringify([game]), expect.any(Number)]);
});

test("el perfil de otro usuario sólo se ve si lo comparte", async () => {
  const other = "76561198000000002";
  expect(await (await (await worker(0)).call("GET", `/users/${other}`)).json()).toBeNull();

  const games = [{ appid: 570, name: "Dota 2", owned: true, playtime: 60 }];
  const { call, writes } = await worker(0, { completed_hours: 20, games: JSON.stringify(games) });
  const res = await call("GET", `/users/${other}`);
  expect(await res.json()).toEqual({
    completed_hours: 20,
    games,
    picks: [{ action: "skip", appid: 570, created_at: 1 }],
    actions: [{ action: "skip", appid: 570, created_at: 1 }],
    console: [{ action: "skip", appid: 570, created_at: 1 }],
  });
  expect(writes).toHaveLength(0);
  expect((await call("GET", "/users/123")).status).toBe(404);
});

test("la meta exige minutos y días posibles, desde hoy", async () => {
  const { call, bound, writes } = await worker(99);
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const goal = { day: day(0), minutes: 60, days: 4 };
  for (const body of [
    { ...goal, minutes: -1 },
    { ...goal, minutes: 1441 },
    { ...goal, minutes: 1.5 },
    { ...goal, days: 0 },
    { ...goal, days: 8 },
    { ...goal, day: "hoy" },
    { ...goal, day: day(-4) },
    { ...goal, day: day(3) },
    null,
  ]) {
    expect((await call("PUT", "/goal", JSON.stringify(body))).status).toBe(400);
  }
  const before = bound.length;
  expect((await call("PUT", "/goal", JSON.stringify(goal))).status).toBe(200);
  expect(bound.slice(before + 1)).toEqual([[ME, goal.day, 60, 4], [ME], [ME], [ME]]);
  expect((await call("PUT", "/goal", JSON.stringify({ ...goal, minutes: 0 }))).status).toBe(200);
  expect(writes).toHaveLength(11);
});

test("lo jugado cada día se guarda por equipo y rechaza lo inválido", async () => {
  const { call, bound, writes } = await worker(99);
  const device = "0123456789abcdef";
  const played = { day: "2026-12-01", appid: 400, seconds: 90 };
  for (const body of [
    { device: "mi-pc", played: [played] },
    { device, played: played },
    { device, played: [{ ...played, day: "2026-02-31" }] },
    { device, played: [{ ...played, day: "2999-01-01" }] },
    { device, played: [{ ...played, appid: 0 }] },
    { device, played: [{ ...played, seconds: 86_401 }] },
    { device, played: [{ ...played, seconds: -1 }] },
    { device, played: [null] },
    { device, played: Array(101).fill(played) },
    null,
  ]) {
    expect((await call("PUT", "/playtime", JSON.stringify(body))).status).toBe(400);
  }
  const before = bound.length;
  expect((await call("PUT", "/playtime", JSON.stringify({ device, played: [played] }))).status).toBe(200);
  expect(bound.slice(before + 1)).toEqual([[ME, device, JSON.stringify([played])], [ME], [ME], [ME]]);

  const spent = writes.length;
  const res = await call("GET", "/playtime");
  expect(Object.keys((await res.json()) as object)).toEqual(["goals", "played", "hundred"]);
  expect(writes).toHaveLength(spent);
});

test("cada sesión se guarda con su progreso y su meta, y rechaza las inválidas", async () => {
  const { call, bound } = await worker(99);
  const device = "0123456789abcdef";
  const session = { day: "2026-12-01", started_at: 1_796_100_000, appid: 400, slot: "main", minutes: 480, played: 90, goal_hours: 10 };
  for (const body of [
    { device: "mi-pc", sessions: [session] },
    { device, sessions: session },
    { device, sessions: [{ ...session, day: "2026-02-31" }] },
    { device, sessions: [{ ...session, started_at: 1.5 }] },
    { device, sessions: [{ ...session, started_at: 99_999_999_999 }] },
    { device, sessions: [{ ...session, appid: 0 }] },
    { device, sessions: [{ ...session, slot: "banned" }] },
    { device, sessions: [{ ...session, minutes: -1 }] },
    { device, sessions: [{ ...session, played: "90" }] },
    { device, sessions: [{ ...session, goal_hours: 0 }] },
    { device, sessions: [null] },
    { device, sessions: Array(101).fill(session) },
    null,
  ]) {
    expect((await call("PUT", "/sessions", JSON.stringify(body))).status).toBe(400);
  }
  expect((await call("PUT", "/sessions", JSON.stringify({ device, sessions: [session] }))).status).toBe(204);
  expect(bound.at(-1)).toEqual([ME, device, JSON.stringify([session])]);
});

const bloodborne = { igdb_id: 7334, console: "ps5", name: "Bloodborne", cover: "co1rba", rating: 5, undated: true };

test("un juego de consola exige una consola conocida, una portada de IGDB y una calificación con fecha", async () => {
  const { call, bound, writes } = await worker(99);
  for (const body of [
    { ...bloodborne, igdb_id: 0 },
    { ...bloodborne, console: "epic" },
    { ...bloodborne, console: "toString" },
    { ...bloodborne, name: "  " },
    { ...bloodborne, name: "a".repeat(501) },
    { ...bloodborne, cover: "https://otra.web/foto.jpg" },
    { ...bloodborne, cover: "../foto" },
    { ...bloodborne, rating: 6 },
    { ...bloodborne, undated: false },
    { ...bloodborne, played: 1.5 },
    { ...bloodborne, played: -60 },
    { ...bloodborne, played: 6_000_001 },
    null,
  ]) {
    expect((await call("POST", "/console", JSON.stringify(body))).status).toBe(400);
  }
  expect((await call("POST", "/console", JSON.stringify(bloodborne))).status).toBe(200);
  expect(bound.at(-2)).toEqual([ME, 7334, "ps5", "Bloodborne", "co1rba", 5, null, expect.any(Number), 1, null]);
  expect((await call("POST", "/console", JSON.stringify({ ...bloodborne, cover: null }))).status).toBe(200);

  const spent = writes.length;
  expect((await call("GET", "/console")).status).toBe(200);
  expect(writes).toHaveLength(spent);
  expect((await call("POST", "/console/3", JSON.stringify(bloodborne))).status).toBe(404);
  expect((await call("DELETE", "/console")).status).toBe(404);
});

test("de un juego de consola se guardan hasta 20 veces, y se edita o borra sólo la propia", async () => {
  const full = await worker(99, null, 20);
  expect((await full.call("POST", "/console", JSON.stringify(bloodborne))).status).toBe(409);

  const { call, bound } = await worker(99);
  const edit = { rating: 4, review: " Difícil ", finished_at: 1_700_000_000, played: 2130 };
  expect((await call("PUT", "/console/3", JSON.stringify(edit))).status).toBe(200);
  expect(bound.at(-2)).toEqual([ME, 3, 4, "Difícil", 1_700_000_000, 0, 2130]);
  expect((await call("PUT", "/console/3", JSON.stringify({ rating: 4 }))).status).toBe(400);
  expect((await call("DELETE", "/console/3")).status).toBe(200);
  expect(bound.at(-2)).toEqual([ME, 3]);
});

test("la búsqueda limpia el texto, pide otro token si Twitch lo revocó y no deja pasar el 401 de IGDB", async () => {
  const queries: string[] = [];
  let tokens = 0;
  let rejected = 1;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("https://id.twitch.tv/")) return Response.json({ access_token: `t${++tokens}`, expires_in: 5000 });
    queries.push(init.body as string);
    if (rejected-- > 0) return new Response("", { status: 401 });
    return Response.json([
      { id: 7334, name: "Bloodborne", cover: { id: 1, image_id: "co1rba" }, first_release_date: 1427155200 },
      { id: 8, name: "Sin portada" },
    ]);
  });
  const { call, env } = await worker(99);
  const res = await call("GET", `/console/search?console=ps5&q=${encodeURIComponent('blood"; where id = 1;\\')}`);
  expect(await res.json()).toEqual([
    { igdb_id: 7334, name: "Bloodborne", cover: "co1rba", year: 2015 },
    { igdb_id: 8, name: "Sin portada", cover: null, year: null },
  ]);
  expect(tokens).toBe(2);
  expect(queries[1]).toContain('search "blood   where id = 1";');
  expect(queries[1]).toContain("platforms = (167,48)");
  expect(queries[1]).toContain("game_type = (0,1,2,3,4,6,8,9,10,11,12)");

  rejected = 2;
  expect((await call("GET", "/console/search?console=xbox&q=halo")).status).toBe(502);

  for (const bad of ["console=epic&q=halo", "console=ps5&q=", "console=ps5&q=%22", "console=ps5"]) {
    expect((await call("GET", `/console/search?${bad}`)).status).toBe(400);
  }
  delete env.TWITCH_CLIENT_SECRET;
  expect((await call("GET", "/console/search?console=ps5&q=halo")).status).toBe(503);
  expect((await (await worker(0)).call("GET", "/console/search?console=ps5&q=halo")).status).toBe(429);
});

// @ts-expect-error el Worker no usa los tipos de Node; sólo esta prueba, que corre en Node
import { readFileSync } from "node:fs";
// @ts-expect-error igual
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import Worker, { type Env, sign } from "./index";

const ME = "76561198000000001";
type Row = Record<string, string | number | null>;
const schema: string = readFileSync("schema.sql", "utf8");

/** El Worker sobre un SQLite de verdad con `schema.sql`: aquí importa lo que hacen las consultas, no sólo sus parámetros. */
async function worker() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(schema);
  sqlite.prepare("INSERT INTO users VALUES (?, 'Gordon', NULL, 1, 1)").run(ME);
  const prepare = (sql: string) => ({
    bind: (...args: (string | number | null)[]) => {
      const all = async () => ({ results: sqlite.prepare(sql).all(...args) });
      return { all, run: all, first: async () => sqlite.prepare(sql).get(...args) ?? null };
    },
  });
  const batch = async (stmts: { run: () => Promise<unknown> }[]) => {
    const results = [];
    for (const s of stmts) results.push(await s.run());
    return results;
  };
  const env = { DB: { prepare, batch }, TOKEN_SECRET: "secreto", WRITES: { limit: async () => ({ success: true }) } } as unknown as Env;
  const token = await sign(ME, Math.floor(Date.now() / 1000) + 60, "secreto");
  const call = async (method: string, path: string, body?: string) => {
    const req = new Request(`https://api.example${path}`, { method, body, headers: { Authorization: `Bearer ${token}` } });
    const res = await Worker.fetch(req as never, env);
    expect(res.ok).toBe(true);
    return res;
  };
  /** `juego lugar`, y cómo quedó. */
  const campaigns = () =>
    sqlite
      .prepare("SELECT appid, slot, started_at, ended_at, finished FROM campaigns ORDER BY id")
      .all()
      .map((c: Row) => `${c.appid} ${c.slot}: ${c.ended_at === null ? "sigue" : c.finished ? "terminado" : "dejado"}`);
  return { call, campaigns, sqlite };
}

test("guarda cuándo empezó y dejó cada juego, y distingue terminarlo de soltarlo", async () => {
  const { call, campaigns } = await worker();
  await call("PUT", "/picks/400", "main");
  await call("PUT", "/picks/400", "main"); // repetirlo no abre otra
  await call("PUT", "/picks/620", "secondary");
  expect(campaigns()).toEqual(["400 main: sigue", "620 secondary: sigue"]);

  await call("PUT", "/picks/400/review", JSON.stringify({ rating: 4 }));
  await call("PUT", "/picks/570", "main");
  await call("PUT", "/picks/440", "main"); // reemplaza al 570
  await call("DELETE", "/picks/620");
  expect(campaigns()).toEqual(["400 main: terminado", "620 secondary: dejado", "570 main: dejado", "440 main: sigue"]);

  // Vuelve a jugar el 400 y lo suelta: regresa a terminado, pero esta vez no lo terminó.
  await call("PUT", "/picks/400", "secondary");
  await call("DELETE", "/picks/400");
  expect(campaigns().at(-1)).toBe("400 secondary: dejado");
});

test("al cambiar la meta conserva o deja de contar varios juegos a la vez, sin tocar los que ya tienen un estado", async () => {
  const { call, sqlite } = await worker();
  await call("PUT", "/picks/400", "main");
  await call("PUT", "/picks/570", "banned");
  await call("PUT", "/picks", JSON.stringify({ status: "completed", appids: [400, 570, 620, 440] }));
  const res = await call("PUT", "/picks", JSON.stringify({ status: "unfinished", appids: [400, 730] }));
  const picks = (await res.json()) as Row[];
  expect(picks.map((p) => `${p.appid} ${p.status} ${p.unfinished}`).sort()).toEqual([
    "400 main 1",
    "440 completed 0",
    "570 banned 0",
    "620 completed 0",
    "730 unfinished 1",
  ]);
  expect(sqlite.prepare("SELECT count(*) AS n FROM picks").get()!.n).toBe(4);
});

test("pasar de principal a secundario cierra uno y abre el otro, y el esquema recoge a los que ya estaban", async () => {
  const { call, campaigns, sqlite } = await worker();
  sqlite.prepare("INSERT INTO picks (steam_id, appid, status, updated_at) VALUES (?, 400, 'main', 7)").run(ME);
  sqlite.exec(schema);
  sqlite.exec(schema);
  expect(campaigns()).toEqual(["400 main: sigue"]);
  expect(sqlite.prepare("SELECT started_at FROM campaigns").get()!.started_at).toBe(7);

  await call("PUT", "/picks/400", "secondary");
  expect(campaigns()).toEqual(["400 main: dejado", "400 secondary: sigue"]);
  // Borrar al usuario se lleva todo.
  sqlite.prepare("DELETE FROM users").run();
  expect(campaigns()).toEqual([]);
});

test("una sesión reenviada nunca se acorta", async () => {
  const { call, sqlite } = await worker();
  const session = { day: "2026-12-27", started_at: 1_796_100_000, appid: 400, slot: "main", minutes: 480, played: 30, goal_hours: 10 };
  for (const played of [30, 90, 60]) {
    await call("PUT", "/sessions", JSON.stringify({ device: "0123456789abcdef", sessions: [{ ...session, played }] }));
  }
  expect(sqlite.prepare("SELECT minutes, played FROM play_sessions").all().map((s: Row) => ({ ...s }))).toEqual([{ minutes: 480, played: 90 }]);
});

test("dice qué día llegó cada juego al 100 %, una vez por vuelta, y no lo inventa si ya había llegado", async () => {
  const { call } = await worker();
  let started_at = 1_796_100_000;
  const session = (day: number, appid: number, minutes: number, played: number, goal_hours = 10) => ({
    day: `2026-12-${day}`, started_at: started_at++, appid, slot: "main", minutes, played, goal_hours,
  });
  const sessions = [
    session(10, 400, 500, 60),
    session(11, 400, 560, 60), // pasa de 10 h
    session(12, 400, 560, 90), // Steam todavía no sumaba la anterior
    session(13, 400, 0, 60, 5), // otra vuelta
    session(14, 400, 60, 240, 5), // justo en la meta
    session(15, 620, 900, 60), // ya la había pasado
    session(16, 570, 500, 60),
    session(17, 570, 610, 30), // la pasó en un rato sin registrar
  ];
  await call("PUT", "/sessions", JSON.stringify({ device: "0123456789abcdef", sessions }));
  const { hundred } = await (await call("GET", "/playtime")).json<{ hundred: Row[] }>();
  expect(hundred).toEqual([
    { day: "2026-12-11", appid: 400 },
    { day: "2026-12-14", appid: 400 },
    { day: "2026-12-17", appid: 570 },
  ]);
});

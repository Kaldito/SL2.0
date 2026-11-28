import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Dices, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users } from "@/Users";

/** `playtime` en minutos. */
type Game = { appid: number; name: string; owned: boolean; playtime: number };

// Formato fijo: "." para decimales y "," para miles, sin importar el idioma del sistema.
const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format;
const hours = (minutes: number) => `${num(minutes / 60)} h`;

// Con horas empatadas, `sort` es estable y deja el orden alfabético que manda el backend.
const sorts = {
  "name-asc": ["Nombre (A-Z)", (a, b) => a.name.localeCompare(b.name, "es")],
  "name-desc": ["Nombre (Z-A)", (a, b) => b.name.localeCompare(a.name, "es")],
  "playtime-desc": ["Más horas jugadas", (a, b) => b.playtime - a.playtime],
  "playtime-asc": ["Menos horas jugadas", (a, b) => a.playtime - b.playtime],
} satisfies Record<string, [string, (a: Game, b: Game) => number]>;
type Sort = keyof typeof sorts;

function savedSort(): Sort {
  const sort = localStorage.getItem("sort");
  return sort && Object.hasOwn(sorts, sort) ? (sort as Sort) : "name-asc";
}

// Horas mínimas para contar un juego como completado; se cambia en Ajustes.
function savedCompletedHours() {
  const h = Number(localStorage.getItem("completedHours"));
  return h > 0 ? h : 10;
}

// Los términos de la Steam Web API piden que no parezca que Valve respalda la app.
const notAffiliated = <p className="mt-8 text-center text-xs text-muted-foreground">SL2.0 no está afiliada con Valve ni con Steam.</p>;

function App() {
  const [loggingIn, setLoggingIn] = useState(false);
  const [games, setGames] = useState<Game[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [sort, setSort] = useState(savedSort);
  const [pick, setPick] = useState<Game>();
  const [completedHours, setCompletedHours] = useState(savedCompletedHours);

  async function load(signIn: () => Promise<boolean>) {
    setError(undefined);
    setBusy(true);
    try {
      if (await signIn()) setGames(await invoke<Game[]>("get_library"));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoggingIn(false);
      setBusy(false);
    }
  }

  const login = () =>
    load(async () => {
      setLoggingIn(true);
      await invoke("login");
      setLoggingIn(false);
      return true;
    });

  // Vuelve a la pantalla de login aunque falle: Rust ya olvidó la sesión.
  async function logout() {
    setError(undefined);
    try {
      await invoke("logout");
    } catch (e) {
      setError(String(e));
    }
    setGames(undefined);
    setPick(undefined);
  }

  // Al abrir la app retoma la sesión guardada; si no hay, se queda el botón de login.
  useEffect(() => {
    load(() => invoke<boolean>("restore_session"));
  }, []);

  if (games) {
    const played = games.filter((g) => g.playtime > 0).length;
    const completed = games.filter((g) => g.playtime >= completedHours * 60).length;
    return (
      <Tabs defaultValue="library" className="min-h-screen bg-background p-6 text-foreground">
        <div className="flex items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="library">Biblioteca</TabsTrigger>
            <TabsTrigger value="discover">Descubrir</TabsTrigger>
            <TabsTrigger value="users">Usuarios</TabsTrigger>
            <TabsTrigger value="settings">Ajustes</TabsTrigger>
          </TabsList>
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut />
            Cerrar sesión
          </Button>
        </div>
        <TabsContent value="library" className="text-base">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-semibold">Biblioteca · {num(games.length)} juegos</h1>
              <p className="text-sm text-muted-foreground tabular-nums">
                {`${num(played)}/${num(games.length)} jugados (${games.length ? Math.round((played / games.length) * 100) : 0} %) · ${num(completed)} completados · ${hours(games.reduce((sum, g) => sum + g.playtime, 0))} en total`}
              </p>
            </div>
            <select
              aria-label="Ordenar"
              className="rounded-md border bg-background px-2 py-1 text-sm"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as Sort);
                localStorage.setItem("sort", e.target.value);
              }}
            >
              {Object.entries(sorts).map(([value, [label]]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <ul className="divide-y">
            {[...games].sort(sorts[sort][1]).map((g) => (
              <li key={g.appid} className="flex items-center justify-between gap-2 py-2">
                {g.name}
                <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground tabular-nums">
                  {!g.owned && <span className="rounded bg-muted px-2 py-0.5 text-xs">Familia</span>}
                  {hours(g.playtime)}
                </span>
              </li>
            ))}
          </ul>
        </TabsContent>
        <TabsContent value="discover" className="flex flex-col items-center justify-center gap-6 py-16 text-center">
          <div>
            <h2 className="text-2xl font-semibold">¿No sabes qué jugar?</h2>
            <p className="text-muted-foreground">Deja que el azar elija entre tus {num(games.length)} juegos.</p>
          </div>
          <Button
            size="lg"
            className="h-14 px-8 text-lg"
            disabled={!games.length}
            onClick={() => setPick(games[Math.floor(Math.random() * games.length)])}
          >
            <Dices className="size-6" />
            {pick ? "Elegir otro" : "Elige por mí"}
          </Button>
          {pick && (
            <div aria-live="polite" className="rounded-lg border px-8 py-6">
              <p className="text-2xl font-semibold">{pick.name}</p>
              <p className="text-muted-foreground tabular-nums">
                {pick.playtime ? `${hours(pick.playtime)} jugadas` : "Sin jugar todavía"}
                {!pick.owned && " · Familia"}
              </p>
            </div>
          )}
        </TabsContent>
        <TabsContent value="users">
          <Users />
        </TabsContent>
        <TabsContent value="settings" className="py-4">
          <label className="flex flex-col gap-1 text-sm">
            Horas para contar un juego como completado
            {/* Sin controlar: así se puede borrar el campo para escribir otro número; sólo se guardan valores > 0. */}
            <input
              type="number"
              min={1}
              step="any"
              defaultValue={completedHours}
              className="w-32 rounded-md border bg-background px-2 py-1 tabular-nums"
              onChange={(e) => {
                const h = e.target.valueAsNumber;
                if (h > 0) {
                  setCompletedHours(h);
                  localStorage.setItem("completedHours", String(h));
                }
              }}
            />
          </label>
        </TabsContent>
        {notAffiliated}
      </Tabs>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-foreground">
      {loggingIn ? (
        <>
          <p className="text-sm text-muted-foreground">Inicia sesión en la ventana de Steam…</p>
          {/* Sin "Recordarme" Steam pone cookies de sesión y hay que volver a entrar cada vez que se abre la app. */}
          <p className="text-xs text-muted-foreground">Marca "Recordarme" para no tener que volver a entrar.</p>
        </>
      ) : busy ? (
        <p className="text-sm text-muted-foreground">Cargando biblioteca…</p>
      ) : (
        <Button onClick={login}>Iniciar sesión con Steam</Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notAffiliated}
    </main>
  );
}

export default App;

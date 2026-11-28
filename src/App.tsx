import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";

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

function App() {
  const [loggingIn, setLoggingIn] = useState(false);
  const [games, setGames] = useState<Game[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [sort, setSort] = useState(savedSort);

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

  // Al abrir la app retoma la sesión guardada; si no hay, se queda el botón de login.
  useEffect(() => {
    load(() => invoke<boolean>("restore_session"));
  }, []);

  if (games) {
    const played = games.filter((g) => g.playtime > 0).length;
    return (
      <main className="min-h-screen bg-background p-6 text-foreground">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold">Biblioteca · {num(games.length)} juegos</h1>
            <p className="text-sm text-muted-foreground tabular-nums">
              {`${num(played)}/${num(games.length)} jugados (${games.length ? Math.round((played / games.length) * 100) : 0} %) · ${hours(games.reduce((sum, g) => sum + g.playtime, 0))} en total`}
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
      </main>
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
    </main>
  );
}

export default App;

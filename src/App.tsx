import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Trophy } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell, type AppView } from "@/components/app-shell";
import { AuthScreen } from "@/components/auth-screen";
import { NowPlayingCapsule } from "@/components/now-playing-capsule";
import { SettingsDialog } from "@/components/settings-dialog";
import { usePicks } from "@/hooks/use-picks";
import { Users } from "@/Users";
import { Discover } from "@/Discover";
import { Library } from "@/Library";
import { type Game, hours, num } from "@/lib/games";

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

function App() {
  const [view, setView] = useState<AppView>("library");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [games, setGames] = useState<Game[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [sort, setSort] = useState(savedSort);
  const [completedHours, setCompletedHours] = useState(savedCompletedHours);
  // main.tsx ya puso la clase `dark` guardada antes del primer render.
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  const { picks, error: picksError, setPicks, refresh: refreshPicks } = usePicks(Boolean(games));

  const applyDark = useCallback((next: boolean) => {
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
    setDark(next);
  }, []);

  const toggleTheme = useCallback(() => {
    applyDark(!dark);
  }, [applyDark, dark]);

  const updateCompletedHours = useCallback((h: number) => {
    setCompletedHours(h);
    localStorage.setItem("completedHours", String(h));
  }, []);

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
    setSettingsOpen(false);
    setView("library");
  }

  // Al abrir la app retoma la sesión guardada; si no hay, se queda el botón de login.
  useEffect(() => {
    load(() => invoke<boolean>("restore_session"));
  }, []);

  if (!games) {
    return (
      <TooltipProvider>
        <AuthScreen
          loggingIn={loggingIn}
          busy={busy}
          error={error}
          dark={dark}
          onToggleTheme={toggleTheme}
          onLogin={login}
        />
      </TooltipProvider>
    );
  }

  const played = games.filter((g) => g.playtime > 0).length;
  const playedPct = games.length ? Math.round((played / games.length) * 100) : 0;
  const completed = games.filter((g) => g.playtime >= completedHours * 60).length;
  const totalMinutes = games.reduce((sum, g) => sum + g.playtime, 0);

  return (
    <TooltipProvider>
      <AppShell
        view={view}
        onViewChange={setView}
        gamesCount={games.length}
        dark={dark}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setSettingsOpen((open) => !open)}
        onLogout={logout}
        capsule={
          <NowPlayingCapsule
            games={games}
            picks={picks}
            completedHours={completedHours}
            hidden={view === "discover"}
            onOpenDiscover={() => setView("discover")}
          />
        }
      >
        {view === "library" && (
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h1 className="type-hero text-foreground">Biblioteca</h1>
                <select
                  aria-label="Ordenar"
                  className="h-8 rounded-4xl border border-border-strong bg-card/70 px-3.5 text-sm text-foreground backdrop-blur-md outline-none transition-colors duration-120 hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as Sort);
                    localStorage.setItem("sort", e.target.value);
                  }}
                >
                  {Object.entries(sorts).map(([value, [label]]) => (
                    <option key={value} value={value} className="bg-popover text-popover-foreground">
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Franja editorial de métricas integrada directo al lienzo (sin cajas KPI de SaaS) */}
              <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3 border-b border-border pb-5 tabular-nums">
                <div className="flex items-baseline gap-2">
                  <span className="type-title text-foreground">{num(games.length)}</span>
                  <span className="type-caption text-muted-foreground">juegos</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="type-title text-foreground">
                    {num(played)}/{num(games.length)}
                  </span>
                  <span className="type-caption text-muted-foreground">jugados ({playedPct} %)</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="inline-flex items-center gap-1.5 type-title text-foreground">
                    <Trophy className="size-4 text-ember-text" aria-hidden="true" />
                    {num(completed)}
                  </span>
                  <span className="type-caption text-muted-foreground">completados</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="type-title text-foreground">{hours(totalMinutes)}</span>
                  <span className="type-caption text-muted-foreground">en total</span>
                </div>
              </div>
            </section>

            <Library games={[...games].sort(sorts[sort][1])} picks={picks} onPicksChange={setPicks} />
          </div>
        )}

        {view === "discover" && (
          <div className="flex min-h-[calc(100vh-15rem)] flex-col items-center justify-center gap-6 text-center">
            <Discover
              games={games}
              completedHours={completedHours}
              picks={picks}
              picksError={picksError}
              onPicksChange={setPicks}
            />
          </div>
        )}

        {view === "users" && <Users onJoined={refreshPicks} />}
      </AppShell>

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        dark={dark}
        onSetDark={applyDark}
        completedHours={completedHours}
        onCompletedHoursChange={updateCompletedHours}
        onLogout={logout}
      />
    </TooltipProvider>
  );
}

export default App;

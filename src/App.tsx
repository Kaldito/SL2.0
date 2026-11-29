import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell, type AppView } from "@/components/app-shell";
import { AuthScreen } from "@/components/auth-screen";
import { NowPlayingCapsule } from "@/components/now-playing-capsule";
import { SettingsDialog } from "@/components/settings-dialog";
import { usePicks } from "@/hooks/use-picks";
import { Users } from "@/Users";
import { Discover } from "@/Discover";
import { Library } from "@/Library";
import type { Game } from "@/lib/games";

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
  const [completedHours, setCompletedHours] = useState(savedCompletedHours);
  const [ambientAppId, setAmbientAppId] = useState<number | null>(null);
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
    setAmbientAppId(null);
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

  return (
    <TooltipProvider>
      <AppShell
        view={view}
        onViewChange={setView}
        gamesCount={games.length}
        ambientAppId={ambientAppId}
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
          <Library
            games={games}
            completedHours={completedHours}
            picks={picks}
            onPicksChange={setPicks}
            onAmbientAppChange={setAmbientAppId}
          />
        )}

        {view === "discover" && (
          <div className="flex min-h-[calc(100vh-15rem)] flex-col items-center justify-center gap-6">
            <Discover
              games={games}
              completedHours={completedHours}
              picks={picks}
              picksError={picksError}
              onPicksChange={setPicks}
              onAmbientAppChange={setAmbientAppId}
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

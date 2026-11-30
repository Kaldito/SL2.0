import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell, type AppView } from "@/components/app-shell";
import { AuthScreen } from "@/components/auth-screen";
import { NowPlayingCapsule } from "@/components/now-playing-capsule";
import { SettingsDialog } from "@/components/settings-dialog";
import { usePicks } from "@/hooks/use-picks";
import { setAmbientApp } from "@/lib/ambient-store";
import { Users } from "@/Users";
import { Discover } from "@/Discover";
import { Library } from "@/Library";
import { Profile } from "@/Profile";
import type { Game } from "@/lib/games";

// Horas mínimas para contar un juego como completado; se cambia en Ajustes.
function savedCompletedHours() {
  const h = Number(localStorage.getItem("completedHours"));
  return h > 0 ? h : 10;
}

function App() {
  const [view, setView] = useState<AppView>("profile");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [games, setGames] = useState<Game[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(true);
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

  const toggleSettings = useCallback(() => {
    setSettingsOpen((open) => !open);
  }, []);

  const openDiscover = useCallback(() => {
    setView("discover");
  }, []);

  const openLibrary = useCallback(() => {
    setView("library");
  }, []);

  const openUsers = useCallback(() => {
    setView("users");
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
  const logout = useCallback(async () => {
    setError(undefined);
    try {
      await invoke("logout");
    } catch (e) {
      setError(String(e));
    }
    setGames(undefined);
    setAmbientApp(null);
    setSettingsOpen(false);
    setView("profile");
  }, []);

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
        dark={dark}
        onToggleTheme={toggleTheme}
        onOpenSettings={toggleSettings}
        onLogout={logout}
        capsule={
          <NowPlayingCapsule
            games={games}
            picks={picks}
            completedHours={completedHours}
            hidden={view === "discover" || view === "profile"}
            onOpenDiscover={openDiscover}
          />
        }
      >
        {view === "profile" && (
          <div className="animate-view-enter">
            <Profile
              games={games}
              picks={picks}
              completedHours={completedHours}
              onAmbientAppChange={setAmbientApp}
              onOpenDiscover={openDiscover}
              onOpenLibrary={openLibrary}
              onOpenUsers={openUsers}
            />
          </div>
        )}

        {/* Biblioteca permanece montada en segundo plano para que volver a ella sea instantáneo */}
        <div
          hidden={view !== "library"}
          aria-hidden={view !== "library"}
          className={view === "library" ? "animate-view-enter" : undefined}
        >
          <Library
            games={games}
            completedHours={completedHours}
            picks={picks}
            onPicksChange={setPicks}
            onAmbientAppChange={setAmbientApp}
            active={view === "library"}
          />
        </div>

        {view === "discover" && (
          <div className="animate-view-enter flex min-h-[calc(100vh-15rem)] flex-col items-center justify-center gap-6">
            <Discover
              games={games}
              completedHours={completedHours}
              picks={picks}
              picksError={picksError}
              onPicksChange={setPicks}
              onAmbientAppChange={setAmbientApp}
            />
          </div>
        )}

        {view === "users" && (
          <div className="animate-view-enter">
            <Users onJoined={refreshPicks} />
          </div>
        )}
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

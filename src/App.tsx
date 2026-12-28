import { useCallback, useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell, type AppView } from "@/components/app-shell";
import { AuthScreen } from "@/components/auth-screen";
import { type GoalChange, GoalChangeDialog } from "@/components/goal-change-dialog";
import { NowPlayingCapsule } from "@/components/now-playing-capsule";
import { SettingsDialog } from "@/components/settings-dialog";
import { WhatsNewDialog } from "@/components/whats-new-dialog";
import { usePicks } from "@/hooks/use-picks";
import { usePlaytime } from "@/hooks/use-playtime";
import { setAmbientApp } from "@/lib/ambient-store";
import { allReleases, type Release, releasesSince } from "@/lib/changelog";
import { Users } from "@/Users";
import { Discover } from "@/Discover";
import { Library, type LibraryHandle } from "@/Library";
import { Profile } from "@/Profile";
import type { Game } from "@/lib/games";
import { goalToastEnabled, setGoalToast } from "@/lib/goals";
import { changedByGoal } from "@/lib/picks";
import { type EndedSession, FINISH_KEY, slotsOf } from "@/lib/sessions";

// La meta de horas por juego (su 100 %); se cambia en Ajustes.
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
  // El cambio de meta que espera a que el usuario decida qué hacer con los juegos que cambian.
  const [goalChange, setGoalChange] = useState<GoalChange | null>(null);
  // Si los demás usuarios pueden ver tu perfil; se cambia en Ajustes. Apagado hasta que lo actives.
  const [shareProfile, setShareProfile] = useState(() => localStorage.getItem("shareProfile") === "true");
  // main.tsx ya puso la clase `dark` guardada antes del primer render.
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [news, setNews] = useState<Release[]>([]);
  // El juego que el aviso de fin de sesión pidió calificar: lo deja en `localStorage`, haya o no una ventana abierta.
  const [finishing, setFinishing] = useState(() => Number(localStorage.getItem(FINISH_KEY)));
  // Si entró con la sesión guardada: sin `seenVersion` eso significa que viene de una versión sin el aviso de novedades.
  const restored = useRef(false);

  const { picks, error: picksError, setPicks, refresh: refreshPicks } = usePicks(Boolean(games));
  // `picks` es `null` mientras no se una al servidor.
  const joined = Boolean(picks);
  const { playtime, error: playtimeError, setPlaytime } = usePlaytime(joined);
  const hasMainPick = Boolean(picks?.some((p) => p.status === "main"));
  const hasSecondaryPick = Boolean(picks?.some((p) => p.status === "secondary"));

  // Sube al servidor el perfil que ven los demás (biblioteca con la familia y meta de horas), o lo borra si dejó de
  // compartirlo. Espera un segundo por si cambian varias cosas seguidas.
  useEffect(() => {
    if (!games || !joined) return;
    const timer = setTimeout(() => {
      const shared = shareProfile ? { completed_hours: completedHours, games } : null;
      invoke("share_profile", { shared }).catch((e) => console.warn("perfil compartido:", e));
    }, 1000);
    return () => clearTimeout(timer);
  }, [games, joined, shareProfile, completedHours]);

  // Rust vigila cuándo se cierran el principal y el secundario; sin juegos o elegidos cargados conserva los que ya tenía.
  useEffect(() => {
    if (!games || picks === undefined) return;
    const slots = slotsOf(games, picks, completedHours);
    invoke("track_slots", { slots }).catch((e) => console.warn("sesiones de juego:", e));
  }, [games, picks, completedHours]);

  useEffect(() => setGoalToast(goalToastEnabled()), []);

  // Suma lo que falte de la sesión que acaba de terminar: Steam tarda en contarla y la biblioteca sólo se pide al abrir, que
  // pudo ser a media sesión.
  useEffect(() => {
    const unlisten = listen<EndedSession>("session-ended", ({ payload }) =>
      setGames((all) =>
        all?.map((g) => (g.appid === payload.appid ? { ...g, playtime: g.playtime + payload.added } : g)),
      ),
    );
    unlisten.catch((e) => console.warn("fin de sesión:", e));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === FINISH_KEY && e.newValue) setFinishing(Number(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!finishing || !picks) return;
    localStorage.removeItem(FINISH_KEY);
    setView("discover");
  }, [finishing, picks]);

  // La primera vez que abre una versión nueva le muestra sus novedades. Quien acaba de instalar la app no las ve.
  useEffect(() => {
    if (!games) return;
    getVersion()
      .then((version) => {
        const seen = localStorage.getItem("seenVersion");
        localStorage.setItem("seenVersion", version);
        const unseen = seen || restored.current ? releasesSince(seen, version) : [];
        // Sin vaciarlas: en dev StrictMode corre esto dos veces y la segunda ya ve `seenVersion` guardada.
        if (unseen.length) setNews(unseen);
      })
      .catch((e) => console.warn("novedades:", e));
  }, [games]);

  const applyDark = useCallback((next: boolean) => {
    const root = document.documentElement;
    // Sin transiciones durante el cambio: animar el color de toda la ventana a la vez dispara la CPU.
    root.classList.add("theme-switching");
    root.classList.toggle("dark", next);
    void root.offsetHeight; // aplica los estilos ya, antes de devolver las transiciones
    root.classList.remove("theme-switching");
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

  /** Si la meta nueva cambia qué juegos cuentan como completados, primero pregunta (y cierra Ajustes para no apilarlos). */
  const requestCompletedHours = (h: number) => {
    const changed = changedByGoal(games ?? [], picks, completedHours, h);
    if (!changed.length) return updateCompletedHours(h);
    setSettingsOpen(false);
    setGoalChange({ from: completedHours, to: h, games: changed });
  };

  const updateShareProfile = useCallback((share: boolean) => {
    setShareProfile(share);
    localStorage.setItem("shareProfile", String(share));
  }, []);

  const toggleSettings = useCallback(() => {
    setSettingsOpen((open) => !open);
  }, []);

  const openDiscover = useCallback(() => {
    setView("discover");
  }, []);

  const clearFinishing = useCallback(() => {
    setFinishing(0);
  }, []);

  const openLibrary = useCallback(() => {
    setView("library");
  }, []);

  const library = useRef<LibraryHandle>(null);
  const inspect = useCallback<LibraryHandle["inspect"]>((game, origin) => library.current?.inspect(game, origin), []);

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
    // Se guarda por equipo, no por cuenta: quien entre después no debe compartir su perfil sin activarlo.
    updateShareProfile(false);
    setAmbientApp(null);
    setSettingsOpen(false);
    setGoalChange(null);
    setView("profile");
  }, [updateShareProfile]);

  // Al abrir la app retoma la sesión guardada; si no hay, se queda el botón de login.
  useEffect(() => {
    load(async () => (restored.current = await invoke<boolean>("restore_session")));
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
        hasMainPick={hasMainPick}
        hasSecondaryPick={hasSecondaryPick}
        dark={dark}
        onToggleTheme={toggleTheme}
        onOpenSettings={toggleSettings}
        onLogout={logout}
        capsule={
          <NowPlayingCapsule
            games={games}
            picks={picks}
            completedHours={completedHours}
            playtime={playtime}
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
              onInspect={inspect}
              onOpenUsers={openUsers}
              onPicksChange={setPicks}
              playtime={playtime}
              playtimeError={playtimeError}
              onPlaytimeChange={setPlaytime}
              onFinish={setFinishing}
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
            ref={library}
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
              finishing={finishing}
              onFinishingHandled={clearFinishing}
            />
          </div>
        )}

        {view === "users" && (
          <div className="animate-view-enter">
            <Users onJoined={refreshPicks} sharing={shareProfile} />
          </div>
        )}
      </AppShell>

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        dark={dark}
        onSetDark={applyDark}
        completedHours={completedHours}
        onCompletedHoursChange={requestCompletedHours}
        shareProfile={shareProfile}
        onShareProfileChange={updateShareProfile}
        onOpenNews={() => setNews(allReleases)}
        onLogout={logout}
      />

      <GoalChangeDialog
        change={goalChange}
        picks={picks}
        onPicksChange={setPicks}
        onConfirm={(h) => {
          updateCompletedHours(h);
          setGoalChange(null);
        }}
        onCancel={() => setGoalChange(null)}
      />

      <WhatsNewDialog releases={news} onClose={() => setNews([])} onOpenView={setView} />
    </TooltipProvider>
  );
}

export default App;

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, Flame, History as HistoryIcon, Target } from "lucide-react";
import { cn } from "cn";
import type { LaunchOrigin } from "@/components/library/game-quick-look-dialog";
import { type Achievement, type AchievementsByGame } from "@/components/profile/achievements-panel";
import { CampaignStage, type SpotlightTone } from "@/components/profile/campaign-stage";
import { GoalPanel } from "@/components/profile/goal-panel";
import { GameReviews } from "@/components/profile/game-reviews";
import { LibraryTrail } from "@/components/profile/library-trail";
import { ProfileHero, type SteamProfile } from "@/components/profile/profile-hero";
import { type LoggedAction, VisualChronicle } from "@/components/profile/visual-chronicle";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { emitBrandPulse } from "@/lib/brand-pulse";
import type { ConsoleRun } from "@/lib/console";
import type { Game } from "@/lib/games";
import type { Playtime } from "@/lib/goals";
import { type Pick, resolveSlot } from "@/lib/picks";

// La coreografía de ignición de entrada se reproduce una sola vez por sesión al abrir la app.
let hasPlayedIgnition = false;

type ProfileProps = {
  games: Game[];
  picks: Pick[] | null | undefined;
  completedHours: number;
  /** El perfil de otro usuario, con lo que compartió. Sin esto es el tuyo y se lo pide a Steam y al servidor. */
  other?: { profile: SteamProfile; actions: LoggedAction[]; console: ConsoleRun[] };
  onAmbientAppChange?: (appid: number | null) => void;
  onOpenDiscover?: () => void;
  onOpenLibrary?: () => void;
  /** Abre la ficha de un juego encima del perfil. */
  onInspect?: (game: Game, origin?: LaunchOrigin) => void;
  onOpenUsers?: () => void;
  /** Sin esto (perfil ajeno) no se pueden mover los juegos entre principal y secundario. */
  onPicksChange?: (next: Pick[] | null) => void;
  /** Tus metas de juego y lo que jugaste cada día; `null` si no te has unido. No se comparten: en un perfil ajeno no van. */
  playtime?: Playtime | null;
  playtimeError?: string;
  onPlaytimeChange?: (next: Playtime | null) => void;
  /** Abre la calificación de un juego en curso para terminarlo. */
  onFinish?: (appid: number) => void;
};

/**
 * Pestaña Perfil — «El Pórtico»:
 * puerta de entrada a SL2.0 con coreografía de ignición en 4 tiempos (una vez por sesión),
 * medallón orbital de identidad, Editorial Metric Strip, escenario dual de campaña con
 * Spotlight Shift, micro-brasas Ember, Vitrina de Estela y Crónica Visual del Oráculo.
 */
export function Profile({
  games,
  picks,
  completedHours,
  other,
  onAmbientAppChange,
  onOpenDiscover,
  onOpenLibrary,
  onInspect,
  onOpenUsers,
  onPicksChange,
  playtime,
  playtimeError,
  onPlaytimeChange,
  onFinish,
}: ProfileProps) {
  const [ignite] = useState(() => !other && !hasPlayedIgnition);
  const [tab, setTab] = useState("playing");
  const [profile, setProfile] = useState<SteamProfile>();
  const [error, setError] = useState<string>();
  const [actions, setActions] = useState<LoggedAction[] | null>();
  const [consoleRuns, setConsoleRuns] = useState<ConsoleRun[] | null>();
  const [achievements, setAchievements] = useState<AchievementsByGame>({});
  const [spotlight, setSpotlight] = useState<{ appid: number; tone: SpotlightTone } | null>(null);

  const main = resolveSlot(games, picks, "main");
  const secondary = resolveSlot(games, picks, "secondary");

  const topPlayed = useMemo(() => {
    let best: Game | undefined;
    for (const g of games) {
      if (!best || g.playtime > best.playtime) best = g;
    }
    return best;
  }, [games]);

  const excludeFromTrail = useMemo(
    () => [main?.appid, secondary?.appid].filter((id): id is number => id !== undefined),
    [main?.appid, secondary?.appid],
  );

  useEffect(() => {
    hasPlayedIgnition = true;
  }, []);

  const loadActions = useCallback(() => {
    invoke<LoggedAction[] | null>("get_actions").then(setActions, (e) => {
      setActions((prev) => prev ?? []);
      setError(String(e));
    });
  }, []);

  useEffect(() => {
    if (other) return;
    invoke<SteamProfile>("get_profile").then(setProfile, (e) => setError(String(e)));
    loadActions();
    invoke<ConsoleRun[] | null>("get_console").then(setConsoleRuns, (e) => setError(String(e)));
  }, [other, loadActions]);

  const changeTab = (next: string) => {
    setTab(next);
    // La ficha de un juego puede haber agregado acciones desde que se abrió el perfil.
    if (next === "history" && !other) loadActions();
  };

  useEffect(() => {
    if (other) return;
    for (const appid of [main?.appid, secondary?.appid]) {
      if (appid === undefined) continue;
      const store = (list: Achievement[] | null) => setAchievements((all) => ({ ...all, [appid]: list }));
      invoke<Achievement[]>("get_achievements", { appid }).then(store, () => store(null));
    }
  }, [other, main?.appid, secondary?.appid]);

  const defaultAmbientAppId = main?.appid ?? secondary?.appid ?? topPlayed?.appid ?? null;
  const defaultTone: SpotlightTone = main ? "ember" : secondary ? "teal" : "cobalt";
  const activeTone: SpotlightTone = spotlight?.tone ?? defaultTone;
  const activeAmbientAppId = spotlight?.appid ?? defaultAmbientAppId;

  useEffect(() => {
    onAmbientAppChange?.(activeAmbientAppId);
  }, [activeAmbientAppId, onAmbientAppChange]);

  const handleSpotlightChange = useCallback((appid: number, tone: SpotlightTone) => {
    setSpotlight({ appid, tone });
  }, []);

  const handleSpotlightReset = useCallback(() => {
    setSpotlight(null);
  }, []);

  const [swapping, setSwapping] = useState(false);
  /** Pasa el principal a secundario y, si había secundario, lo sube a principal. */
  const swapSlots = useCallback(async () => {
    if (!main || !onPicksChange) return;
    setSwapping(true);
    setError(undefined);
    try {
      // El servidor mueve de a uno: al pasar el principal a secundario quita el secundario de antes (o lo regresa a
      // terminado si lo volvía a jugar), y la segunda llamada lo trae de vuelta como principal con su `replay`.
      onPicksChange(await invoke<Pick[] | null>("set_pick", { appid: main.appid, status: "secondary" }));
      if (secondary) onPicksChange(await invoke<Pick[] | null>("set_pick", { appid: secondary.appid, status: "main" }));
      emitBrandPulse(secondary ? "lock-ember" : "lock-teal");
    } catch (e) {
      setError(String(e));
    } finally {
      setSwapping(false);
    }
  }, [main, secondary, onPicksChange]);

  return (
    <div className={cn("relative mx-auto flex max-w-5xl flex-col gap-6", ignite && "profile-ignite")}>
      {/* Aura contextual reactiva al Spotlight Shift (Ember <-> Ice Teal <-> Cobalt) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-10 -top-12 -z-10 h-72 rounded-4xl blur-3xl transition-opacity duration-500"
        style={{
          background:
            activeTone === "teal"
              ? "radial-gradient(62% 78% at 68% 24%, var(--ambient-teal), transparent 72%)"
              : activeTone === "ember"
                ? "radial-gradient(62% 78% at 30% 24%, var(--ambient-ember), transparent 72%)"
                : "radial-gradient(62% 78% at 42% 24%, var(--ambient-cobalt), transparent 72%)",
        }}
      />

      <ProfileHero
        profile={other?.profile ?? profile}
        error={error}
        games={games}
        picks={picks}
        main={main}
        secondary={secondary}
        completedHours={completedHours}
        other={Boolean(other)}
        playtime={other || picks === null ? undefined : playtime}
        goalActive={tab === "goal"}
        onOpenGoal={() => setTab("goal")}
        ignite={ignite}
        spotlightTone={activeTone}
      />

      {/* Navegación editorial anclada al contenido para separar identidad de vistas */}
      <Tabs value={tab} onValueChange={changeTab} className="gap-4">
        <TabsList
          variant="line"
          className="profile-stage-enter gap-5 p-0"
          style={{ "--stage-delay": "180ms" } as CSSProperties}
        >
          <TabsTrigger
            value="playing"
            className="group/tab px-0.5 pb-1.5 pt-0.5 type-label text-muted-foreground hover:text-foreground data-active:text-foreground after:rounded-full after:bg-ember group-data-horizontal/tabs:after:bottom-0"
          >
            <Flame
              className="size-3.5 text-current opacity-65 transition-colors group-hover/tab:opacity-90 group-data-active/tab:text-ember-text group-data-active/tab:opacity-100"
              aria-hidden="true"
            />
            En curso
          </TabsTrigger>
          {!other && (
            <TabsTrigger
              value="goal"
              className="group/tab px-0.5 pb-1.5 pt-0.5 type-label text-muted-foreground hover:text-foreground data-active:text-foreground after:rounded-full after:bg-primary-text group-data-horizontal/tabs:after:bottom-0"
            >
              <Target
                className="size-3.5 text-current opacity-65 transition-colors group-hover/tab:opacity-90 group-data-active/tab:text-primary-text group-data-active/tab:opacity-100"
                aria-hidden="true"
              />
              Meta
            </TabsTrigger>
          )}
          <TabsTrigger
            value="reviews"
            className="group/tab px-0.5 pb-1.5 pt-0.5 type-label text-muted-foreground hover:text-foreground data-active:text-foreground after:rounded-full after:bg-ember group-data-horizontal/tabs:after:bottom-0"
          >
            <BookOpen
              className="size-3.5 text-current opacity-65 transition-colors group-hover/tab:opacity-90 group-data-active/tab:text-ember-text group-data-active/tab:opacity-100"
              aria-hidden="true"
            />
            Diario
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="group/tab px-0.5 pb-1.5 pt-0.5 type-label text-muted-foreground hover:text-foreground data-active:text-foreground after:rounded-full after:bg-primary-text group-data-horizontal/tabs:after:bottom-0"
          >
            <HistoryIcon
              className="size-3.5 text-current opacity-65 transition-colors group-hover/tab:opacity-90 group-data-active/tab:text-primary-text group-data-active/tab:opacity-100"
              aria-hidden="true"
            />
            Historial
          </TabsTrigger>
        </TabsList>

        <TabsContent value="playing" className="flex flex-col gap-5">
          <CampaignStage
            main={main}
            secondary={secondary}
            games={games}
            picks={picks}
            completedHours={completedHours}
            achievements={achievements}
            other={Boolean(other)}
            onOpenDiscover={onOpenDiscover}
            onSwap={onPicksChange && !other ? swapSlots : undefined}
            swapping={swapping}
            onSpotlightChange={handleSpotlightChange}
            onSpotlightReset={handleSpotlightReset}
          />

          <LibraryTrail
            games={games}
            picks={picks}
            completedHours={completedHours}
            excludeAppIds={excludeFromTrail}
            other={Boolean(other)}
            onOpenLibrary={onOpenLibrary}
            onInspect={onInspect}
            onSpotlightChange={handleSpotlightChange}
            onSpotlightReset={handleSpotlightReset}
          />
        </TabsContent>

        {!other && (
          <TabsContent value="goal">
            <GoalPanel
              games={games}
              picks={picks}
              completedHours={completedHours}
              onFinish={onFinish}
              // Sin unirse no se le pregunta al servidor.
              playtime={picks === null ? null : playtime}
              error={playtimeError}
              onChange={onPlaytimeChange}
              onOpenUsers={onOpenUsers}
            />
          </TabsContent>
        )}

        <TabsContent value="history">
          <VisualChronicle
            games={games}
            actions={other?.actions ?? actions}
            other={Boolean(other)}
            onOpenDiscover={onOpenDiscover}
            onOpenUsers={onOpenUsers}
            onSpotlightChange={handleSpotlightChange}
            onSpotlightReset={handleSpotlightReset}
          />
        </TabsContent>

        <TabsContent value="reviews">
          <GameReviews
            games={games}
            picks={picks}
            other={Boolean(other)}
            consoleRuns={other?.console ?? consoleRuns}
            onPicksChange={other ? undefined : onPicksChange}
            onConsoleChange={other ? undefined : setConsoleRuns}
            onSpotlightChange={handleSpotlightChange}
            onSpotlightReset={handleSpotlightReset}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, Flame, History as HistoryIcon } from "lucide-react";
import { cn } from "cn";
import { AchievementsPanel, type Achievement, type AchievementsByGame } from "@/components/profile/achievements-panel";
import { CampaignStage, type SpotlightTone } from "@/components/profile/campaign-stage";
import { GameReviews } from "@/components/profile/game-reviews";
import { LibraryTrail } from "@/components/profile/library-trail";
import { ProfileHero, type SteamProfile } from "@/components/profile/profile-hero";
import { type LoggedAction, VisualChronicle } from "@/components/profile/visual-chronicle";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { emitBrandPulse } from "@/lib/brand-pulse";
import type { Game } from "@/lib/games";
import { type Pick, resolveSlot } from "@/lib/picks";

// La coreografía de ignición de entrada se reproduce una sola vez por sesión al abrir la app.
let hasPlayedIgnition = false;

type ProfileProps = {
  games: Game[];
  picks: Pick[] | null | undefined;
  completedHours: number;
  /** El perfil de otro usuario, con lo que compartió. Sin esto es el tuyo y se lo pide a Steam y al servidor. */
  other?: { profile: SteamProfile; actions: LoggedAction[] };
  onAmbientAppChange?: (appid: number | null) => void;
  onOpenDiscover?: () => void;
  onOpenLibrary?: () => void;
  onOpenUsers?: () => void;
  /** Sin esto (perfil ajeno) no se pueden mover los juegos entre principal y secundario. */
  onPicksChange?: (next: Pick[] | null) => void;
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
  onOpenUsers,
  onPicksChange,
}: ProfileProps) {
  const [ignite] = useState(() => !other && !hasPlayedIgnition);
  const [profile, setProfile] = useState<SteamProfile>();
  const [error, setError] = useState<string>();
  const [actions, setActions] = useState<LoggedAction[] | null>();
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

  useEffect(() => {
    if (other) return;
    invoke<SteamProfile>("get_profile").then(setProfile, (e) => setError(String(e)));
    invoke<LoggedAction[] | null>("get_actions").then(setActions, (e) => {
      setActions([]);
      setError(String(e));
    });
  }, [other]);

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
    <div className={cn("relative mx-auto flex max-w-4xl flex-col gap-8", ignite && "profile-ignite")}>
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

      {/* Plano A: Monolito de Identidad + Editorial Metric Strip */}
      <ProfileHero
        profile={other?.profile ?? profile}
        error={error}
        games={games}
        picks={picks}
        main={main}
        completedHours={completedHours}
        other={Boolean(other)}
        ignite={ignite}
        spotlightTone={activeTone}
      />

      {/* Navegación interna en cápsula Liquid Glass */}
      <Tabs defaultValue="playing" className="gap-6">
        <div
          className="profile-stage-enter flex items-center justify-between gap-4"
          style={{ "--stage-delay": "180ms" } as CSSProperties}
        >
          <TabsList variant="glass">
            <TabsTrigger value="playing">
              <Flame className="size-3.5 text-ember-text" aria-hidden="true" />
              En curso
            </TabsTrigger>
            <TabsTrigger value="reviews">
              <BookOpen className="size-3.5 text-ember-text" aria-hidden="true" />
              Diario
            </TabsTrigger>
            <TabsTrigger value="history">
              <HistoryIcon className="size-3.5 text-primary-text" aria-hidden="true" />
              Historial
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="playing" className="flex flex-col gap-7">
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

          <AchievementsPanel main={main} secondary={secondary} achievements={achievements} />

          <LibraryTrail
            games={games}
            picks={picks}
            completedHours={completedHours}
            excludeAppIds={excludeFromTrail}
            other={Boolean(other)}
            onOpenLibrary={onOpenLibrary}
            onSpotlightChange={handleSpotlightChange}
            onSpotlightReset={handleSpotlightReset}
          />
        </TabsContent>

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
            onPicksChange={other ? undefined : onPicksChange}
            onSpotlightChange={handleSpotlightChange}
            onSpotlightReset={handleSpotlightReset}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

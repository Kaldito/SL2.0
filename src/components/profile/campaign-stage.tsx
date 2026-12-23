import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowDownUp, ArrowUpRight, Dices, Flame, Plus, Sparkles, Trophy, Users } from "lucide-react";
import { cn } from "cn";
import { HeroBannerArtwork, PosterArtwork } from "@/components/library/game-artwork";
import {
  AchievementVault,
  RelicRibbon,
  achievementRatio,
  type Achievement,
  type AchievementsByGame,
} from "@/components/profile/achievements-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type Game, hours, num } from "@/lib/games";
import { type Pick, progressOf } from "@/lib/picks";
import { steamPosterUrl } from "@/lib/steam-art";

export type SpotlightTone = "ember" | "teal" | "cobalt";

const GAUGE_RADIUS = 25;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;
const INNER_GAUGE_RADIUS = 19;
const INNER_GAUGE_CIRCUMFERENCE = 2 * Math.PI * INNER_GAUGE_RADIUS;

/** Posiciones y ritmos deterministas para las micro-brasas ambientales (cero jitter entre renders). */
const EMBER_MOTES: readonly {
  left: string;
  bottom: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  peak: number;
}[] = [
  { left: "14%", bottom: "16%", size: 4, dur: "5.8s", delay: "0s", drift: "14px", peak: 0.65 },
  { left: "27%", bottom: "8%", size: 3, dur: "7.2s", delay: "-1.9s", drift: "-12px", peak: 0.55 },
  { left: "44%", bottom: "14%", size: 4.5, dur: "6.4s", delay: "-3.4s", drift: "18px", peak: 0.7 },
  { left: "61%", bottom: "10%", size: 3, dur: "8.1s", delay: "-0.8s", drift: "-16px", peak: 0.52 },
  { left: "76%", bottom: "18%", size: 5, dur: "6.0s", delay: "-4.2s", drift: "12px", peak: 0.68 },
  { left: "86%", bottom: "12%", size: 3.5, dur: "7.5s", delay: "-2.5s", drift: "-10px", peak: 0.58 },
  { left: "52%", bottom: "22%", size: 2.5, dur: "5.4s", delay: "-1.1s", drift: "10px", peak: 0.5 },
  { left: "92%", bottom: "24%", size: 3, dur: "6.9s", delay: "-3.9s", drift: "-14px", peak: 0.54 },
];

function calcProgress(playtime: number, completedHours: number) {
  const targetMinutes = completedHours * 60;
  const progress = targetMinutes > 0 ? Math.min(100, Math.round((playtime / targetMinutes) * 100)) : 100;
  const remainingMinutes = Math.max(0, targetMinutes - playtime);
  return { progress, remainingMinutes };
}

/**
 * Protagonista — Cinema Stage del Juego Principal:
 * banner panorámico con paralaje al cursor, micro-brasas ambientales (Ember Motes),
 * reflejo especular Liquid Glass, portada 2:3 interactiva en 3D y anillo/barra de progreso hacia el trofeo.
 */
function MainCinemaCard({
  game,
  completedHours,
  achievements,
  compact,
  other,
  onOpenDiscover,
  onSwap,
  swapping,
  onOpenVault,
  onSpotlightChange,
}: {
  game: Game;
  completedHours: number;
  achievements?: Achievement[] | null;
  compact: boolean;
  other?: boolean;
  onOpenDiscover?: () => void;
  onSwap?: () => void;
  swapping?: boolean;
  onOpenVault: (initialId?: string) => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);
  const [trackingStage, setTrackingStage] = useState(false);
  const [tiltingPoster, setTiltingPoster] = useState(false);

  const { progress, remainingMinutes } = calcProgress(game.playtime, completedHours);
  const trophyReady = progress === 100;
  const gaugeOffset = GAUGE_CIRCUMFERENCE * (1 - progress / 100);
  const achPct = achievementRatio(achievements);
  const innerGaugeOffset = achPct !== null ? INNER_GAUGE_CIRCUMFERENCE * (1 - achPct / 100) : null;

  const handleStageMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    const bg = bgRef.current;
    if (!el || !bg) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    bg.style.setProperty("--bg-x", `${(-nx * 14).toFixed(1)}px`);
    bg.style.setProperty("--bg-y", `${(-ny * 10).toFixed(1)}px`);
  }, []);

  const handleStageLeave = useCallback(() => {
    setTrackingStage(false);
    const bg = bgRef.current;
    if (!bg) return;
    bg.style.setProperty("--bg-x", "0px");
    bg.style.setProperty("--bg-y", "0px");
  }, []);

  const handlePosterMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    const el = posterRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--tilt-x", `${(-ny * 12).toFixed(2)}deg`);
    el.style.setProperty("--tilt-y", `${(nx * 14).toFixed(2)}deg`);
    el.style.setProperty("--glare-x", `${((nx + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--glare-y", `${((ny + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--pill-x", `${(nx * 7).toFixed(2)}px`);
    el.style.setProperty("--pill-y", `${(ny * 5).toFixed(2)}px`);
  }, []);

  const resetPosterTilt = useCallback(() => {
    setTiltingPoster(false);
    const el = posterRef.current;
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--glare-x", "50%");
    el.style.setProperty("--glare-y", "25%");
    el.style.setProperty("--pill-x", "0px");
    el.style.setProperty("--pill-y", "0px");
  }, []);

  return (
    <Card
      ref={stageRef}
      role="group"
      aria-label="Principal"
      data-tracking={trackingStage ? "true" : "false"}
      onPointerEnter={() => {
        setTrackingStage(true);
        onSpotlightChange?.(game.appid, "ember");
      }}
      onPointerMove={handleStageMove}
      onPointerLeave={handleStageLeave}
      onFocus={() => onSpotlightChange?.(game.appid, "ember")}
      style={{ "--stage-delay": "200ms" } as CSSProperties}
      className="profile-stage-enter profile-cinema-stage group/main relative overflow-hidden rounded-3xl liquid-glass-ember py-0 transition-[transform,translate,border-color] duration-240 ease-[var(--ease-out-expo)] hover:-translate-y-0.5 hover:border-ember/55"
    >
      {/* Capa 1: Banner panorámico difuminado con paralaje al cursor */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden opacity-34 transition-opacity duration-300 group-hover/main:opacity-48"
        style={{
          maskImage: "linear-gradient(110deg, black 0%, rgb(0 0 0 / 0.55) 48%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(110deg, black 0%, rgb(0 0 0 / 0.55) 48%, transparent 100%)",
        }}
      >
        <div ref={bgRef} className="profile-cinema-parallax h-full w-full">
          <HeroBannerArtwork appid={game.appid} className="blur-[2px] saturate-130" />
        </div>
      </div>

      {/* Capa 2: Resplandor radial cálido superior en Ember */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: trophyReady
            ? "radial-gradient(75% 70% at 22% 0%, oklch(0.785 0.162 72 / 22%), transparent 74%)"
            : "radial-gradient(72% 65% at 20% 0%, var(--ambient-ember), transparent 72%)",
        }}
      />

      {/* Capa 3: Micro-brasas ambientales (Ember Motes) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {EMBER_MOTES.map((mote, idx) => (
          <span
            key={idx}
            className="profile-ember-mote"
            style={
              {
                left: mote.left,
                bottom: mote.bottom,
                width: `${mote.size}px`,
                height: `${mote.size}px`,
                "--mote-dur": mote.dur,
                "--mote-delay": mote.delay,
                "--mote-drift": mote.drift,
                "--mote-peak": trophyReady ? Math.min(0.92, mote.peak + 0.18) : mote.peak,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* Capa 4: Reflejo especular Liquid Glass diagonal */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0 w-1/2",
          trophyReady ? "profile-sheen-trophy" : "profile-sheen",
        )}
      />

      {/* Contenido editorial + Portada 3D + Progreso + Cinta de Reliquias */}
      <div className="relative flex h-full flex-col justify-between">
        <div
          className={cn(
            "flex flex-1 flex-col justify-between gap-5 sm:flex-row sm:items-center",
            compact ? "p-5" : "p-5 sm:p-6",
          )}
        >
          {/* Portada 2:3 real con física espacial 3D */}
          <div
            className={cn(
              "profile-poster-land relative mx-auto shrink-0 transition-[scale] duration-300 ease-[var(--ease-out-expo)] group-hover/main:scale-[1.02] sm:mx-0",
              compact ? "w-28 sm:w-30" : "w-32 sm:w-36",
            )}
          >
          {/* Bloom cromático detrás de la portada */}
          <div
            aria-hidden="true"
            className="poster-bloom pointer-events-none absolute -inset-2.5 -z-10 overflow-hidden rounded-2xl blur-xl saturate-150"
          >
            <img
              src={steamPosterUrl(game.appid)}
              alt=""
              decoding="async"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
              className="h-full w-full scale-105 object-cover"
            />
          </div>

          <div
            ref={posterRef}
            data-tilting={tiltingPoster ? "true" : "false"}
            onPointerEnter={() => setTiltingPoster(true)}
            onPointerMove={handlePosterMove}
            onPointerLeave={resetPosterTilt}
            className="poster-tilt-card relative aspect-[2/3] overflow-hidden rounded-2xl [box-shadow:0_0_0_1.5px_oklch(0.785_0.162_72/0.55),var(--elevation-ember)]"
          >
            <PosterArtwork appid={game.appid} name={game.name} />
            <div
              aria-hidden="true"
              className={cn(
                "poster-tilt-glare pointer-events-none absolute inset-0 mix-blend-soft-light transition-opacity duration-240 ease-out",
                tiltingPoster ? "opacity-100" : "opacity-0",
              )}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl [box-shadow:inset_0_1px_0_oklch(1_0_0/26%)]"
            />
            {!game.owned && (
              <div className="poster-parallax-layer pointer-events-none absolute top-2 right-2">
                <span className="poster-glass-pill inline-flex items-center gap-1 rounded-4xl px-2 py-0.5 text-[11px] font-medium">
                  <Users className="size-3" aria-hidden="true" />
                  Familia
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Columna derecha: campaña, doble anillo orbital SVG y barra de progreso */}
        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="ember">
                  <Flame data-icon="inline-start" />
                  Principal
                </Badge>
                {trophyReady && (
                  <Badge variant="completed">
                    <Trophy data-icon="inline-start" />
                    Listo para trofeo
                  </Badge>
                )}
              </div>

              <h2 className="truncate type-display text-foreground">{game.name}</h2>

              <p className="type-body text-muted-foreground tabular-nums">
                {trophyReady
                  ? `Meta alcanzada · listo para reclamar ${other ? "su" : "tu"} trofeo`
                  : game.playtime === 0
                    ? `Campaña intacta · ${num(completedHours)} h hasta la meta`
                    : `${other ? "Le" : "Te"} faltan ${hours(remainingMinutes)} para ${other ? "su" : "tu"} meta`}
              </p>
            </div>

            {/* Indicador orbital concéntrico SVG: exterior = horas, interior = % de logros */}
            <div
              aria-hidden="true"
              className="relative hidden size-15 shrink-0 items-center justify-center rounded-4xl border border-ember/25 bg-background/45 backdrop-blur-md sm:flex"
            >
              <svg viewBox="0 0 60 60" className="size-full -rotate-90">
                <circle cx="30" cy="30" r={GAUGE_RADIUS} fill="none" strokeWidth="3" className="stroke-muted" />
                <circle
                  cx="30"
                  cy="30"
                  r={GAUGE_RADIUS}
                  fill="none"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  className="profile-ring-arc stroke-ember"
                  style={
                    {
                      "--ring-circumference": GAUGE_CIRCUMFERENCE.toFixed(2),
                      "--ring-offset": gaugeOffset.toFixed(2),
                    } as CSSProperties
                  }
                />
                {innerGaugeOffset !== null && (
                  <>
                    <circle
                      cx="30"
                      cy="30"
                      r={INNER_GAUGE_RADIUS}
                      fill="none"
                      strokeWidth="2"
                      className="stroke-muted/70"
                    />
                    <circle
                      cx="30"
                      cy="30"
                      r={INNER_GAUGE_RADIUS}
                      fill="none"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      className="profile-ring-arc stroke-ember-text/75"
                      style={
                        {
                          "--ring-circumference": INNER_GAUGE_CIRCUMFERENCE.toFixed(2),
                          "--ring-offset": innerGaugeOffset.toFixed(2),
                        } as CSSProperties
                      }
                    />
                  </>
                )}
              </svg>
              <span className="absolute inset-0 flex items-center justify-center font-mono text-[11px] font-semibold text-ember-text tabular-nums">
                {trophyReady ? <Trophy className="size-4 text-ember-text" /> : `${progress}%`}
              </span>
            </div>
          </div>

          {/* Barra lineal con horas y porcentaje exacto */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 type-caption tabular-nums">
              <span className="text-muted-foreground">
                {hours(game.playtime)} / {num(completedHours)} h
              </span>
              <span className="font-medium text-ember-text">{progress} %</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-4xl bg-muted/90">
              <div
                className="profile-bar-fill h-full rounded-4xl bg-ember"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          {(onOpenDiscover || onSwap) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {onOpenDiscover && (
                <Button variant="outline" size="sm" onClick={onOpenDiscover}>
                  Gestionar en Descubrir
                  <ArrowUpRight data-icon="inline-end" />
                </Button>
              )}
              {onSwap && (
                <Button variant="ghost" size="sm" onClick={onSwap} disabled={swapping}>
                  <ArrowDownUp data-icon="inline-start" />
                  {compact ? "Intercambiar con el secundario" : "Pasar a secundario"}
                </Button>
              )}
            </div>
          )}
        </div>
        </div>

        <RelicRibbon
          game={game}
          achievements={achievements}
          tone="ember"
          variant="main"
          onOpenVault={onOpenVault}
        />
      </div>
    </Card>
  );
}

/**
 * Satélite Orbital Ice Teal — Juego Secundario:
 * al hacer hover o foco dispara Spotlight Shift en el AmbientBackdrop global.
 */
function SecondarySatelliteCard({
  game,
  completedHours,
  achievements,
  onOpenVault,
  onSpotlightChange,
  onSpotlightReset,
}: {
  game: Game;
  completedHours: number;
  achievements?: Achievement[] | null;
  onOpenVault: (initialId?: string) => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
}) {
  const { progress, remainingMinutes } = calcProgress(game.playtime, completedHours);
  const trophyReady = progress === 100;

  return (
    <Card
      role="group"
      aria-label="Secundario"
      onPointerEnter={() => onSpotlightChange?.(game.appid, "teal")}
      onPointerLeave={() => onSpotlightReset?.()}
      onFocus={() => onSpotlightChange?.(game.appid, "teal")}
      onBlur={() => onSpotlightReset?.()}
      style={{ "--stage-delay": "290ms" } as CSSProperties}
      className="profile-stage-enter group/sat relative overflow-hidden rounded-3xl liquid-glass-teal py-0 transition-[transform,translate,border-color] duration-240 ease-[var(--ease-out-expo)] hover:-translate-y-0.5 hover:border-teal/55"
    >
      {/* Bruma panorámica difuminada en Teal */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-36 overflow-hidden opacity-24 transition-opacity duration-300 group-hover/sat:opacity-38"
        style={{
          maskImage: "linear-gradient(to bottom, black 0%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 0%, transparent 100%)",
        }}
      >
        <HeroBannerArtwork appid={game.appid} className="scale-105 blur-[2px] saturate-125" />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: "radial-gradient(85% 65% at 80% 0%, var(--ambient-teal), transparent 72%)",
        }}
      />

      <div className="relative flex h-full flex-col justify-between">
        <div className="flex flex-1 flex-col justify-between gap-4 p-5">
          <div className="flex items-start gap-3.5">
            <div className="relative aspect-[2/3] w-18 shrink-0 overflow-hidden rounded-xl [box-shadow:0_0_0_1.5px_oklch(0.755_0.125_178/0.45),var(--poster-shadow)] transition-[transform,scale] duration-300 ease-[var(--ease-out-expo)] group-hover/sat:scale-[1.03]">
              <PosterArtwork appid={game.appid} name={game.name} />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-xl [box-shadow:inset_0_1px_0_oklch(1_0_0/22%)]"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="teal">
                  <span className="size-1.5 rounded-4xl bg-teal" aria-hidden="true" />
                  Secundario
                </Badge>
                {trophyReady && (
                  <Badge variant="completed">
                    <Trophy data-icon="inline-start" />
                    Listo para trofeo
                  </Badge>
                )}
              </div>

              <h2 className="line-clamp-2 type-title text-foreground">{game.name}</h2>

              <p className="type-caption text-muted-foreground tabular-nums">
                {trophyReady
                  ? "Listo para completar"
                  : game.playtime === 0
                    ? "Partida paralela sin empezar"
                    : `Faltan ${hours(remainingMinutes)}`}
              </p>
            </div>
          </div>

          {/* Progreso del secundario */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 type-caption tabular-nums">
              <span className="text-muted-foreground">
                {hours(game.playtime)} / {num(completedHours)} h
              </span>
              <span className="font-medium text-teal-text">{progress} %</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-4xl bg-muted/90">
              <div
                className="profile-bar-fill h-full rounded-4xl bg-teal"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        <RelicRibbon
          game={game}
          achievements={achievements}
          tone="teal"
          variant="secondary"
          onOpenVault={onOpenVault}
        />
      </div>
    </Card>
  );
}

/**
 * Portal en Cristal Líquido cuando todavía no hay Juego Principal:
 * abanico respirando de portadas reales de la biblioteca + CTA único en Ember hacia el Oráculo.
 */
function EmptyCampaignPortal({
  games,
  other,
  onOpenDiscover,
  onSpotlightChange,
  onSpotlightReset,
}: {
  games: Game[];
  other?: boolean;
  onOpenDiscover?: () => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
}) {
  const sample = useMemo(() => {
    const unplayed = games.filter((g) => g.playtime === 0);
    const source = unplayed.length >= 3 ? unplayed : games;
    if (source.length <= 3) return source;
    return [source[0], source[Math.floor(source.length / 2)], source[source.length - 1]];
  }, [games]);

  const fanLayouts = [
    { x: "-38px", y: "6px", rot: "-11deg", delay: "0s" },
    { x: "0px", y: "-4px", rot: "0deg", delay: "-1.4s" },
    { x: "38px", y: "6px", rot: "11deg", delay: "-2.8s" },
  ];

  return (
    <Card
      variant="glass"
      style={{ "--stage-delay": "200ms" } as CSSProperties}
      className="profile-stage-enter relative overflow-hidden rounded-3xl px-6 py-8 sm:px-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 80% at 18% 0%, var(--ambient-cobalt), transparent 72%), radial-gradient(50% 70% at 85% 15%, var(--ambient-ember), transparent 74%)",
        }}
      />

      <div className="relative flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
        {sample.length > 0 && (
          <div className="relative flex h-34 w-44 shrink-0 items-center justify-center">
            {sample.map((game, idx) => {
              const layout = fanLayouts[idx] ?? fanLayouts[1];
              return (
                <div
                  key={game.appid}
                  onPointerEnter={() => onSpotlightChange?.(game.appid, "cobalt")}
                  onPointerLeave={() => onSpotlightReset?.()}
                  style={
                    {
                      "--fan-x": layout.x,
                      "--fan-y": layout.y,
                      "--fan-rot": layout.rot,
                      "--fan-delay": layout.delay,
                      zIndex: idx === 1 ? 2 : 1,
                    } as CSSProperties
                  }
                  className="profile-portal-card absolute aspect-[2/3] w-20 overflow-hidden rounded-xl border border-glass-rim [box-shadow:var(--poster-shadow)]"
                >
                  <PosterArtwork appid={game.appid} name={game.name} />
                </div>
              );
            })}
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col items-center gap-3 sm:items-start">
          <Badge variant="ember">
            <Sparkles data-icon="inline-start" />
            Sin campaña activa
          </Badge>
          <div className="space-y-1">
            <h2 className="type-display text-foreground">{other ? "Su" : "Tu"} escenario espera protagonista</h2>
            <p className="type-body text-muted-foreground">
              {other
                ? "Todavía no tiene un juego principal."
                : "Todavía no tienes un juego principal. Elige uno en Descubrir."}
            </p>
          </div>
          {onOpenDiscover && (
            <Button variant="ember" size="lg" onClick={onOpenDiscover} className="mt-1">
              <Dices data-icon="inline-start" />
              Invocar al Oráculo
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

type CampaignStageProps = {
  main: Game | undefined;
  secondary: Game | undefined;
  games: Game[];
  /** Para el progreso de los que están en una vuelta con meta propia. */
  picks?: Pick[] | null;
  completedHours: number;
  /** Los del principal y el secundario; vacío en el perfil de otro usuario. */
  achievements: AchievementsByGame;
  /** Es el perfil de otro usuario: los textos van en tercera persona. */
  other?: boolean;
  onOpenDiscover?: () => void;
  /** Pasa el principal a secundario, o los intercambia si hay los dos. */
  onSwap?: () => void;
  swapping?: boolean;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
};

/**
 * Plano B — Escenario Dual de Campaña:
 * Díptico asimétrico cuando existen Principal y Secundario, Cinema Stage panorámico si sólo hay Principal,
 * o Portal en Cristal Líquido si aún no hay juego principal.
 */
export function CampaignStage({
  main,
  secondary,
  games,
  picks,
  completedHours,
  achievements,
  other,
  onOpenDiscover,
  onSwap,
  swapping,
  onSpotlightChange,
  onSpotlightReset,
}: CampaignStageProps) {
  const [vault, setVault] = useState<{ slot: "main" | "secondary"; initialId?: string } | null>(null);

  useEffect(() => {
    setVault(null);
  }, [main?.appid, secondary?.appid]);

  // En una vuelta, las tarjetas muestran las horas y la meta de la vuelta en lugar de las totales.
  const staged = (g: Game) => {
    const { minutes, goalHours } = progressOf(g, picks?.find((p) => p.appid === g.appid), completedHours);
    return { game: { ...g, playtime: minutes }, completedHours: goalHours, achievements: achievements[g.appid] };
  };

  const vaultGame = vault?.slot === "main" ? main : vault?.slot === "secondary" ? secondary : undefined;
  const vaultList = vaultGame ? achievements[vaultGame.appid] : undefined;
  if (vault && vaultGame && vaultList?.length) {
    return (
      <AchievementVault
        game={vaultGame}
        achievements={vaultList}
        tone={vault.slot === "main" ? "ember" : "teal"}
        slotLabel={vault.slot === "main" ? "Principal" : "Secundario"}
        initialId={vault.initialId}
        onClose={() => {
          setVault(null);
          onSpotlightReset?.();
        }}
      />
    );
  }

  if (!main) {
    return (
      <div className="flex flex-col gap-5">
        <EmptyCampaignPortal
          games={games}
          other={other}
          onOpenDiscover={onOpenDiscover}
          onSpotlightChange={onSpotlightChange}
          onSpotlightReset={onSpotlightReset}
        />
        {secondary && (
          <SecondarySatelliteCard
            {...staged(secondary)}
            onOpenVault={(initialId) => {
              onSpotlightChange?.(secondary.appid, "teal");
              setVault({ slot: "secondary", initialId });
            }}
            onSpotlightChange={onSpotlightChange}
            onSpotlightReset={onSpotlightReset}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div className={cn("grid grid-cols-1 gap-4", secondary && "lg:grid-cols-[1.65fr_1fr]")}>
        <MainCinemaCard
          {...staged(main)}
          compact={Boolean(secondary)}
          other={other}
          onOpenDiscover={onOpenDiscover}
          onSwap={onSwap}
          swapping={swapping}
          onOpenVault={(initialId) => {
            onSpotlightChange?.(main.appid, "ember");
            setVault({ slot: "main", initialId });
          }}
          onSpotlightChange={onSpotlightChange}
        />

        {secondary && (
          <SecondarySatelliteCard
            {...staged(secondary)}
            onOpenVault={(initialId) => {
              onSpotlightChange?.(secondary.appid, "teal");
              setVault({ slot: "secondary", initialId });
            }}
            onSpotlightChange={onSpotlightChange}
            onSpotlightReset={onSpotlightReset}
          />
        )}
      </div>

      {/* Invitación ligera para añadir Secundario cuando sólo hay Principal */}
      {!secondary && onOpenDiscover && (
        <div
          style={{ "--stage-delay": "310ms" } as CSSProperties}
          className="profile-stage-enter flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-teal/30 bg-teal-soft/35 px-5 py-2.5 backdrop-blur-md transition-colors duration-160 hover:border-teal/50"
        >
          <div className="flex items-center gap-2.5">
            <span className="size-2 shrink-0 rounded-4xl bg-teal" aria-hidden="true" />
            <p className="type-caption text-muted-foreground">
              ¿Te apetece alternar con una partida más ligera? Tienes el espacio secundario libre.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onOpenDiscover} className="text-teal-text hover:text-teal-text">
            <Plus data-icon="inline-start" />
            Añadir en Descubrir
          </Button>
        </div>
      )}
    </div>
  );
}

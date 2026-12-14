import type { MouseEvent } from "react";
import { ArrowUpRight, Flame, Plus, RefreshCw, Trophy, X } from "lucide-react";
import { cn } from "cn";
import { HeroBannerArtwork, PosterArtwork } from "@/components/library/game-artwork";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { type Game, hours, num } from "@/lib/games";
import { hasRun, type Pick, progressOf, type Slot } from "@/lib/picks";
import { TwinMiniDice } from "./oracle-die";

type ActiveCampaignCardProps = {
  label: string;
  slot: Slot;
  game: Game;
  /** Como está guardado: si está en una vuelta, el progreso es el de la vuelta. */
  pick?: Pick;
  completedHours: number;
  /** Atenúa el CTA Ember mientras la Cámara de Consagración está abierta encima. */
  eclipseActiveElsewhere?: boolean;
  /** En el juego secundario cuando el puesto principal quedó libre: ofrece subirlo a principal en un clic. */
  onPromoteToMain?: () => void;
  onComplete: (origin?: { x: number; y: number }) => void;
  onChange: (origin?: { x: number; y: number }) => void;
  onDrop: (origin?: { x: number; y: number }) => void;
};

function eventOrigin(e: MouseEvent<HTMLElement>): { x: number; y: number } | undefined {
  if (e.clientX || e.clientY) return { x: e.clientX, y: e.clientY };
  const rect = e.currentTarget.getBoundingClientRect();
  return rect.width || rect.height ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined;
}

/**
 * Acto III — Campaña Activa:
 * - Principal (`main`): Card Spotlight en Ember Gold con banner panorámico difuminado, portada 2:3
 *   y barra de progreso hacia el trofeo.
 * - Secundario (`secondary`): Módulo satélite cristalino en Ice Teal subordinado al Principal.
 */
export function ActiveCampaignCard({
  label,
  slot,
  game,
  pick,
  completedHours,
  eclipseActiveElsewhere = false,
  onPromoteToMain,
  onComplete,
  onChange,
  onDrop,
}: ActiveCampaignCardProps) {
  const isMain = slot === "main";
  const run = hasRun(pick);
  const { minutes, goalHours } = progressOf(game, pick, completedHours);
  const targetMinutes = goalHours * 60;
  const completed = minutes >= targetMinutes;
  // Lo volvía a jugar desde antes de que las vueltas tuvieran meta: no se vuelve a terminar, sólo se deja (y regresa a terminado).
  const legacyReplay = Boolean(pick?.replay) && !run;
  const replay = run || legacyReplay;
  const progressPct = targetMinutes > 0 ? Math.min(100, Math.round((minutes / targetMinutes) * 100)) : 100;

  return (
    <section aria-label={label} className="w-full text-left">
      <Card
        variant={isMain ? "spotlight" : "default"}
        className={cn(
          "relative overflow-hidden py-0",
          !isMain &&
            "rounded-2xl liquid-glass-teal bg-[radial-gradient(80%_65%_at_18%_0%,var(--ambient-teal),transparent_72%)]",
        )}
      >
        {/* Banner panorámico difuminado de fondo en la parte superior */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 overflow-hidden",
            isMain ? "h-40 opacity-30" : "h-28 opacity-20",
          )}
          style={{
            maskImage: "linear-gradient(to bottom, black 0%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, black 0%, transparent 100%)",
          }}
        >
          <HeroBannerArtwork appid={game.appid} className="scale-105 blur-[2px] saturate-125" />
        </div>

        <div
          className={cn(
            "relative flex flex-col gap-5 sm:flex-row sm:items-center",
            isMain ? "p-6 sm:p-7" : "p-5 sm:p-6",
          )}
        >
          {/* Portada 2:3 real de Steam */}
          <div
            className={cn(
              "relative shrink-0 overflow-hidden rounded-xl",
              isMain
                ? "aspect-[2/3] w-28 sm:w-32 [box-shadow:0_0_0_1.5px_oklch(0.785_0.162_72/0.55),var(--elevation-ember)]"
                : "aspect-[2/3] w-20 sm:w-24 [box-shadow:0_0_0_1.5px_oklch(0.755_0.125_178/0.45),var(--poster-shadow)]",
            )}
          >
            <PosterArtwork appid={game.appid} name={game.name} />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-xl [box-shadow:inset_0_1px_0_oklch(1_0_0/22%)]"
            />
          </div>

          {/* Contenido editorial + barra de progreso + acciones */}
          <div className="flex min-w-0 flex-1 flex-col gap-3.5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={isMain ? "ember" : "teal"}>
                  {isMain ? (
                    <Flame data-icon="inline-start" />
                  ) : (
                    <span className="size-1.5 rounded-4xl bg-teal" aria-hidden="true" />
                  )}
                  {label}
                </Badge>
                {replay && (
                  <Badge variant="completed">
                    <Trophy data-icon="inline-start" />
                    Rejugando
                  </Badge>
                )}
                {completed && !legacyReplay && (
                  <Badge variant="completed">
                    <Trophy data-icon="inline-start" />
                    Listo para trofeo
                  </Badge>
                )}
              </div>

              <h2 className={cn("truncate text-foreground", isMain ? "type-display" : "type-title")}>{game.name}</h2>

              <p className="type-body text-muted-foreground tabular-nums">
                {game.playtime ? `${hours(game.playtime)} jugadas` : "Sin jugar todavía"}
                {!game.owned && " · Familia"}
              </p>
            </div>

            {/* Progreso hacia completado */}
            <div className="max-w-md space-y-1.5">
              <div className="flex items-center justify-between gap-2 type-caption tabular-nums">
                <span className="text-muted-foreground">
                  {hours(minutes)} / {num(goalHours)} h{run && " en esta vuelta"}
                </span>
                <span className={cn("font-medium", isMain ? "text-ember-text" : "text-teal-text")}>
                  {progressPct} %
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-4xl bg-muted">
                <div
                  className={cn(
                    "h-full rounded-4xl transition-[width] duration-400 ease-[var(--ease-out-expo)]",
                    isMain ? "bg-ember" : "bg-teal",
                  )}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Acciones */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {/* Sin exigir la meta de horas: hay juegos cuya historia dura menos. Al alcanzarla sólo se resalta. */}
              {!legacyReplay && (
                <Button
                  variant={completed && !eclipseActiveElsewhere ? (isMain ? "ember" : "teal") : "secondary"}
                  size={isMain ? "default" : "sm"}
                  onClick={(e) => onComplete(eventOrigin(e))}
                >
                  <Trophy data-icon="inline-start" />
                  ¡Lo terminé!
                </Button>
              )}
              {!isMain && onPromoteToMain && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onPromoteToMain}
                  className="border-ember/35 bg-ember-soft/60 text-ember-text hover:border-ember/55 hover:bg-ember-soft"
                >
                  <ArrowUpRight data-icon="inline-start" />
                  Pasar a principal
                </Button>
              )}
              <Button variant="outline" size={isMain ? "default" : "sm"} onClick={(e) => onChange(eventOrigin(e))}>
                <RefreshCw data-icon="inline-start" />
                Cambiar de juego
              </Button>
              <Button variant="outline" size={isMain ? "default" : "sm"} onClick={(e) => onDrop(eventOrigin(e))}>
                <X data-icon="inline-start" />
                Dejar de jugarlo
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </section>
  );
}

/**
 * Slot fantasma cristalino en Ice Teal cuando ya existe un Principal pero aún no hay Secundario:
 * invita a despertar un segundo juego sin competir visualmente con el Principal.
 */
export function SecondarySlotPrompt({ onInvoke }: { onInvoke: () => void }) {
  return (
    <div className="flex w-full flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-teal/35 bg-teal-soft/45 px-6 py-4 text-left backdrop-blur-md transition-colors duration-160 hover:border-teal/55 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3.5">
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-teal/30 bg-teal-soft text-teal-text"
        >
          <TwinMiniDice className="size-5" />
        </span>
        <div>
          <p className="type-subhead text-foreground">Espacio secundario libre</p>
          <p className="type-caption text-muted-foreground">
            Alterna tu aventura principal con una partida ligera sin perder el ritmo.
          </p>
        </div>
      </div>

      <Button variant="outline" size="default" onClick={onInvoke} className="group/reroll shrink-0 border-teal/35 hover:border-teal/55">
        <Plus data-icon="inline-start" className="text-teal-text" />
        Elegir un juego secundario
      </Button>
    </div>
  );
}

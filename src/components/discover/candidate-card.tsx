import { useCallback, useRef, useState, type PointerEvent } from "react";
import { Ban, Flame, RotateCcw, Sparkles, Swords, Trophy, Users } from "lucide-react";
import { cn } from "cn";
import { PosterArtwork, RowThumbnail } from "@/components/library/game-artwork";
import { StarRating } from "@/components/rate-game-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type Game, hours, num } from "@/lib/games";
import { isFinished, type Pick, type Slot } from "@/lib/picks";
import { steamPosterUrl } from "@/lib/steam-art";
import { MiniOracleDie3D, TwinMiniDice } from "./oracle-die";

type CandidateStageProps = {
  candidate: Game;
  /** Lo que el usuario ya hizo con él: si lo terminó, sale con su calificación. */
  pick?: Pick;
  slot: Slot;
  completedHours: number;
  canSave: boolean;
  rollCount: number;
  dieFace: number;
  vetoFlash: boolean;
  skippedTrail: Game[];
  onAccept: () => void;
  onReroll: () => void;
  onBan: () => void;
  onRescue: (game: Game) => void;
};

/**
 * Acto II — La Carta del Destino:
 * revelación asimétrica con portada 2:3 interactiva (tilt 3D + glare + bloom),
 * tipografía editorial sobre el lienzo, progreso hacia la meta, re-tirada con mini-dados
 * cinéticos y rastro efímero «Descartados hoy» rescatable con un clic.
 */
export function CandidateStage({
  candidate,
  pick,
  slot,
  completedHours,
  canSave,
  rollCount,
  dieFace,
  vetoFlash,
  skippedTrail,
  onAccept,
  onReroll,
  onBan,
  onRescue,
}: CandidateStageProps) {
  const posterRef = useRef<HTMLDivElement | null>(null);
  const [tilting, setTilting] = useState(false);
  const [spinningDice, setSpinningDice] = useState(false);

  const isMain = slot === "main";
  const targetMinutes = completedHours * 60;
  const completed = candidate.playtime >= targetMinutes;
  const progressPct = targetMinutes > 0 ? Math.min(100, Math.round((candidate.playtime / targetMinutes) * 100)) : 100;
  const remainingMinutes = Math.max(0, targetMinutes - candidate.playtime);

  const handlePointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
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
    el.style.setProperty("--pill-x", `${(nx * 8).toFixed(2)}px`);
    el.style.setProperty("--pill-y", `${(ny * 6).toFixed(2)}px`);
  }, []);

  const resetTilt = useCallback(() => {
    setTilting(false);
    const el = posterRef.current;
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--glare-x", "50%");
    el.style.setProperty("--glare-y", "25%");
    el.style.setProperty("--pill-x", "0px");
    el.style.setProperty("--pill-y", "0px");
  }, []);

  const triggerReroll = () => {
    setSpinningDice(true);
    window.setTimeout(() => setSpinningDice(false), 420);
    onReroll();
  };

  return (
    <div aria-live="polite" className="relative w-full">
      {/* Destello sutil de veto cuando se acaba de desterrar el candidato previo */}
      {vetoFlash && (
        <div
          aria-hidden="true"
          className="animate-oracle-veto-flash pointer-events-none absolute -inset-3 rounded-3xl border border-destructive/35 bg-destructive-soft"
        />
      )}

      {/* Escenario de revelación en cristal líquido */}
      <div
        className={cn(
          "relative overflow-hidden rounded-3xl p-6 sm:p-8",
          isMain ? "liquid-glass-ember" : "liquid-glass-teal",
        )}
      >
        {/* Resplandor radial superior contextual */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44"
          style={{
            background: isMain
              ? "radial-gradient(75% 100% at 24% 0%, var(--ambient-ember), transparent 72%)"
              : "radial-gradient(75% 100% at 24% 0%, var(--ambient-teal), transparent 72%)",
          }}
        />

        <div className="relative grid grid-cols-1 items-center gap-7 md:grid-cols-[204px_1fr] md:gap-9">
          {/* Izquierda: Portada 2:3 real con física 3D */}
          <div className="mx-auto w-48 sm:w-52 md:w-full">
            <div key={`${candidate.appid}-${rollCount}`} className="animate-oracle-deal relative">
              {/* Bloom cromático detrás de la portada */}
              <div
                aria-hidden="true"
                className="poster-bloom pointer-events-none absolute -inset-3 -z-10 overflow-hidden rounded-2xl blur-2xl saturate-150"
              >
                <img
                  src={steamPosterUrl(candidate.appid)}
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
                data-tilting={tilting ? "true" : "false"}
                onPointerEnter={() => setTilting(true)}
                onPointerMove={handlePointerMove}
                onPointerLeave={resetTilt}
                className={cn(
                  "poster-tilt-card relative aspect-[2/3] overflow-hidden rounded-2xl",
                  isMain
                    ? "[box-shadow:0_0_0_1.5px_oklch(0.785_0.162_72/0.55),var(--elevation-ember)]"
                    : "[box-shadow:0_0_0_1.5px_oklch(0.755_0.125_178/0.55),0_14px_34px_oklch(0.755_0.125_178/0.22)]",
                )}
              >
                <PosterArtwork appid={candidate.appid} name={candidate.name} />
                <div
                  aria-hidden="true"
                  className={cn(
                    "poster-tilt-glare pointer-events-none absolute inset-0 mix-blend-soft-light transition-opacity duration-240 ease-out",
                    tilting ? "opacity-100" : "opacity-0",
                  )}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-2xl [box-shadow:inset_0_1px_0_oklch(1_0_0/26%)]"
                />

                {/* Píldora flotante del dado con paralaje */}
                <div className="poster-parallax-layer pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-1.5">
                  <span className="poster-glass-pill inline-flex items-center gap-1 rounded-4xl px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums">
                    <Sparkles className={cn("size-3", isMain ? "text-ember" : "text-teal")} aria-hidden="true" />
                    Dado · {dieFace}
                  </span>
                  {!candidate.owned && (
                    <span className="poster-glass-pill inline-flex items-center gap-1 rounded-4xl px-2 py-0.5 text-[11px] font-medium">
                      <Users className="size-3" aria-hidden="true" />
                      Familia
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Derecha: Composición editorial + dado 3D vivo + acciones */}
          <div className="flex min-w-0 flex-col items-center gap-5 text-center md:items-start md:text-left">
            <div className="flex w-full items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
                  <Badge variant={isMain ? "ember" : "teal"}>
                    {isMain ? (
                      <Flame data-icon="inline-start" />
                    ) : (
                      <span className="size-1.5 rounded-4xl bg-teal" aria-hidden="true" />
                    )}
                    {isMain ? "Destino Principal" : "Destino Secundario"}
                  </Badge>
                  {isFinished(pick) ? (
                    <Badge variant="completed">
                      <Trophy data-icon="inline-start" />
                      Ya lo terminaste
                      {pick?.rating != null && <StarRating value={pick.rating} starClassName="size-3" />}
                    </Badge>
                  ) : (
                    completed && (
                      <Badge variant="completed">
                        <Trophy data-icon="inline-start" />
                        Meta alcanzada
                      </Badge>
                    )
                  )}
                </div>

                <h3 className="type-display text-foreground">{candidate.name}</h3>

                <p className="type-body text-muted-foreground tabular-nums">
                  {candidate.playtime ? `${hours(candidate.playtime)} jugadas` : "Sin jugar todavía"}
                  {!candidate.owned && " · Familia"}
                </p>
              </div>

              {/* Dado 3D compacto vivo: gira en 3D en cada re-tirada */}
              <div className="hidden md:block">
                <MiniOracleDie3D face={dieFace} rollCount={rollCount} onRoll={triggerReroll} />
              </div>
            </div>

            {/* Camino hacia la meta de completado */}
            <div className="w-full max-w-md space-y-2">
              <div className="flex items-center justify-between gap-3 type-caption tabular-nums">
                <span className="text-muted-foreground">
                  {completed
                    ? `Supera tu meta de ${num(completedHours)} h`
                    : candidate.playtime === 0
                      ? `Aventura intacta · ${num(completedHours)} h hasta la meta`
                      : `Te faltan ${hours(remainingMinutes)} para tu meta de ${num(completedHours)} h`}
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

            {/* Acciones jerarquizadas (máximo 1 botón sólido ember) */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1 md:justify-start">
              {canSave && (
                <Button variant={isMain ? "ember" : "teal"} size="lg" onClick={onAccept}>
                  <Swords data-icon="inline-start" />
                  ¡Me lo juego hasta el final!
                </Button>
              )}

              <Button
                variant="outline"
                size="lg"
                data-spinning={spinningDice ? "true" : "false"}
                onClick={triggerReroll}
                className="group/reroll"
              >
                <TwinMiniDice data-icon="inline-start" />
                Hoy no, tira otra vez
              </Button>

              {canSave && (
                <Button variant="destructive" size="lg" onClick={onBan}>
                  <Ban data-icon="inline-start" />
                  No me lo vuelvas a sugerir
                </Button>
              )}
            </div>

            <p className="type-caption text-subtle-foreground">
              Pulsa <kbd className="rounded-sm border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">Espacio</kbd> para tirar otra vez al instante.
            </p>
          </div>
        </div>

        {/* Rastro efímero «Descartados hoy» (rescate en 1 clic sin tocar el servidor) */}
        {skippedTrail.length > 0 && (
          <div className="relative mt-6 flex flex-wrap items-center gap-2 border-t border-border/70 pt-4">
            <span className="inline-flex items-center gap-1.5 type-caption text-subtle-foreground">
              <RotateCcw className="size-3" aria-hidden="true" />
              Descartados hoy:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {skippedTrail.map((skipped) => (
                <button
                  key={skipped.appid}
                  type="button"
                  onClick={() => onRescue(skipped)}
                  title={`Rescatar ${skipped.name}`}
                  className="group inline-flex max-w-44 items-center gap-1.5 rounded-4xl border border-border bg-card/65 py-0.5 pr-2.5 pl-1 type-caption text-muted-foreground transition-colors duration-120 hover:border-border-strong hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                >
                  <RowThumbnail appid={skipped.appid} name={skipped.name} className="h-5 w-9 rounded-4xl border-0" />
                  <span className="truncate">{skipped.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

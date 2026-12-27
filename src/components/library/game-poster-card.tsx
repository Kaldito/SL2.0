import { memo, useCallback, useRef, useState, type MouseEvent } from "react";
import { Ban, Flame, Trophy, Unplug, Users } from "lucide-react";
import { cn } from "cn";
import { MonolithFoilLayers } from "@/components/rate-game-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSpatialTilt } from "@/hooks/use-spatial-tilt";
import { type Game, hours, num } from "@/lib/games";
import { isGameCompleted, type Pick, type Slot } from "@/lib/picks";
import { PosterArtwork, PosterBloomImage } from "./game-artwork";
import type { LaunchOrigin } from "./game-quick-look-dialog";
import { SLOT_LABELS } from "./library-types";

type GamePosterCardProps = {
  game: Game;
  pick?: Pick;
  completedHours: number;
  canPick: boolean;
  compact?: boolean;
  afterglowKey?: number;
  onInspect: (game: Game, origin?: LaunchOrigin) => void;
  onChoose: (game: Game, slot: Slot) => void;
  onAmbientFocus: (appid: number) => void;
  onAmbientBlur: (appid: number) => void;
};

/**
 * Tarjeta póster 2:3 espacial (Apple TV × Liquid Glass):
 * - Sin borde negro duro: definición por sombra suave y brillo especular.
 * - Inclinación 3D física amortiguada por `useSpatialTilt` con desaceleración continua al salir
 *   (cero cortes bruscos de luz o bloom).
 * - Obras maestras consagradas (≥ 4.5 ★) lucen un bisel especular superior dorado sutil en reposo y dispersión Foil al inclinarlas.
 */
export const GamePosterCard = memo(function GamePosterCard({
  game,
  pick,
  completedHours,
  canPick,
  compact = false,
  afterglowKey = 0,
  onInspect,
  onChoose,
  onAmbientFocus,
  onAmbientBlur,
}: GamePosterCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const hoveredRef = useRef(false);
  const [hovered, setHovered] = useState(false);
  const [visualsActive, setVisualsActive] = useState(false);

  const status = pick?.status;
  const completed = isGameCompleted(game, pick, completedHours);
  const isMain = status === "main";
  const isSecondary = status === "secondary";
  const isBanned = status === "banned";
  const isSidelined = Boolean(pick?.sidelined);
  const isFoilMasterpiece = completed && (pick?.rating ?? 0) >= 4.5;

  const { onPointerEnter, onPointerMove, onPointerLeave } = useSpatialTilt(cardRef, {
    maxTiltX: 12,
    maxTiltY: 13,
    onFrame: (el, { nx, ny, energy }) => {
      el.style.setProperty("--pill-x", `${(nx * 9).toFixed(2)}px`);
      el.style.setProperty("--pill-y", `${(ny * 7).toFixed(2)}px`);
      if (energy === 0 && !hoveredRef.current) {
        setVisualsActive(false);
      }
    },
  });

  const handleEnter = useCallback(() => {
    hoveredRef.current = true;
    setHovered(true);
    setVisualsActive(true);
    onPointerEnter();
    onAmbientFocus(game.appid);
  }, [game.appid, onAmbientFocus, onPointerEnter]);

  const handleLeave = useCallback(() => {
    hoveredRef.current = false;
    setHovered(false);
    onPointerLeave();
    onAmbientBlur(game.appid);
  }, [game.appid, onAmbientBlur, onPointerLeave]);

  const handleFocus = useCallback(() => onAmbientFocus(game.appid), [game.appid, onAmbientFocus]);
  const handleBlur = useCallback(() => onAmbientBlur(game.appid), [game.appid, onAmbientBlur]);
  const handleInspectEvent = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      if (e.clientX || e.clientY) {
        onInspect(game, { x: e.clientX, y: e.clientY });
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      onInspect(
        game,
        rect.width || rect.height ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined,
      );
    },
    [game, onInspect],
  );

  return (
    <li
      className="group relative [contain:layout_style] transition-[z-index] hover:z-10 focus-within:z-10"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {/* Halo cromático propio de la portada: se disuelve suavemente hasta que la inercia llega a 0 */}
      {visualsActive && (
        <div
          aria-hidden="true"
          className="poster-hover-bloom pointer-events-none absolute -inset-2 -z-10 overflow-hidden rounded-2xl blur-2xl saturate-150"
        >
          <PosterBloomImage appid={game.appid} />
        </div>
      )}

      {/* Escenario 3D sin borde negro duro */}
      <div
        ref={cardRef}
        key={afterglowKey > 0 ? `poster-glow-${afterglowKey}` : undefined}
        data-tilting={hovered ? "true" : "false"}
        data-foil={isFoilMasterpiece ? "true" : undefined}
        onPointerMove={visualsActive ? onPointerMove : undefined}
        className={cn(
          "poster-tilt-card relative aspect-[2/3] rounded-xl",
          afterglowKey > 0 && "library-afterglow",
          isMain &&
            "[box-shadow:0_0_0_2px_oklch(0.785_0.162_72/0.75),var(--elevation-ember)]",
          isSecondary &&
            "[box-shadow:0_0_0_2px_oklch(0.755_0.125_178/0.70),0_10px_28px_oklch(0.755_0.125_178/0.22)]",
          !isMain &&
            !isSecondary &&
            afterglowKey === 0 &&
            "[box-shadow:var(--poster-shadow)] group-hover:[box-shadow:var(--poster-shadow-hover)] group-focus-within:[box-shadow:var(--poster-shadow-hover)]",
          (isBanned || isSidelined) && "opacity-65 hover:opacity-100 focus-within:opacity-100",
        )}
      >
        {/* Capa recortada con el arte + reflejo especular amortiguado + Edición Foil en obras maestras */}
        <div className="absolute inset-0 overflow-hidden rounded-xl contain-strict">
          <PosterArtwork appid={game.appid} name={game.name} />
          {isFoilMasterpiece && visualsActive && (
            <MonolithFoilLayers active showIdleSilk={false} showBezel={false} roundedClass="rounded-xl" />
          )}
          {visualsActive && <div aria-hidden="true" className="monolith-specular-lens" />}
          {/* Bisel especular superior sutil (en oro cálido para obras maestras, sin marco perimetral) */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 rounded-xl",
              isFoilMasterpiece
                ? "[box-shadow:inset_0_1px_0_oklch(0.92_0.12_80/55%),inset_0_2px_6px_-2px_oklch(0.785_0.162_72/24%)]"
                : "[box-shadow:inset_0_1px_0_oklch(1_0_0/22%)]",
            )}
          />
        </div>

        {/* Nombre accesible para lectores de pantalla sin ensuciar el arte */}
        <span className="sr-only">{game.name}</span>

        {/* Botón principal estirado para abrir Quick Look con clic o teclado */}
        <button
          type="button"
          onClick={handleInspectEvent}
          onContextMenu={(e) => {
            e.preventDefault();
            handleInspectEvent(e);
          }}
          aria-label={`Ver detalles de ${game.name}`}
          className="absolute inset-0 z-[2] cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/85"
        />

        {/* Insignias superiores con paralaje sutil */}
        <div className="poster-parallax-layer pointer-events-none absolute inset-x-2 top-2 z-[3] flex items-start justify-between gap-1">
          <div className="flex flex-wrap items-center gap-1">
            {isMain && (
              <Badge variant="ember">
                <Flame data-icon="inline-start" />
                {!compact && "Principal"}
              </Badge>
            )}
            {isSecondary && <Badge variant="teal">{compact ? "Sec." : "Secundario"}</Badge>}
            {isBanned && (
              <Badge variant="destructive">
                <Ban data-icon="inline-start" />
                {!compact && "Vetado"}
              </Badge>
            )}
            {isSidelined && (
              <Badge variant="secondary">
                <Unplug data-icon="inline-start" />
                {!compact && "Fuera de juego"}
              </Badge>
            )}
          </div>

          {(completed && pick?.rating != null || !game.owned) && (
            <div className="flex shrink-0 flex-col items-end gap-1">
              {completed && pick?.rating != null && (
                <span
                  aria-label={`Calificación: ${num(pick.rating)} estrellas`}
                  className={cn(
                    "poster-pill-lite inline-flex h-5 items-center gap-0.5 rounded-4xl text-[11px] font-semibold tracking-tight whitespace-nowrap text-ember tabular-nums",
                    compact ? "px-1.5" : "px-2",
                    isFoilMasterpiece && "border-ember/40",
                  )}
                >
                  <span aria-hidden="true">★</span>
                  <span>{num(pick.rating)}</span>
                </span>
              )}
              {!game.owned && (
                <span className="poster-pill-lite inline-flex h-5 items-center gap-1 rounded-4xl px-2 text-[11px] font-medium">
                  <Users className="size-3 shrink-0" aria-hidden="true" />
                  {!compact && <span>Familia</span>}
                  {compact && <span className="sr-only">Familia</span>}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Píldora flotante de horas + acciones rápidas con paralaje en profundidad */}
        <div className="poster-parallax-layer pointer-events-none absolute inset-x-2 bottom-2.5 z-[3] flex flex-col items-center gap-1.5">
          {canPick && (
            <div className="pointer-events-auto flex w-full items-center justify-center gap-1 opacity-0 transition-opacity duration-160 ease-out group-hover:opacity-100 group-focus-within:opacity-100">
              {(["main", "secondary"] as const).map((slot) =>
                status === slot ? null : (
                  <Button
                    key={slot}
                    variant="outline"
                    size="xs"
                    aria-label={`Elegir ${game.name} como juego ${SLOT_LABELS[slot]}`}
                    onClick={() => onChoose(game, slot)}
                    className={cn(
                      "rounded-4xl border-poster-pill-border bg-poster-pill text-poster-fg hover:border-poster-fg-muted/40 hover:bg-poster-surface hover:text-poster-fg",
                      compact && "px-1.5 text-[11px]",
                    )}
                  >
                    {slot === "main" ? (
                      <Flame className="size-3 text-ember" data-icon="inline-start" />
                    ) : (
                      <span className="size-1.5 shrink-0 rounded-4xl bg-teal" aria-hidden="true" />
                    )}
                    <span className="truncate capitalize">
                      {compact ? (slot === "main" ? "Princ." : "Sec.") : SLOT_LABELS[slot]}
                    </span>
                  </Button>
                ),
              )}
            </div>
          )}

          <span
            className={cn(
              "poster-pill-lite inline-flex items-center rounded-4xl py-0.5 type-caption font-medium whitespace-nowrap tabular-nums",
              compact ? "gap-1 px-2" : "gap-1.5 px-2.5",
            )}
          >
            {completed && <Trophy className="size-3 shrink-0 text-ember" aria-hidden="true" />}
            <span>{hours(game.playtime)}</span>
          </span>
        </div>
      </div>
    </li>
  );
});

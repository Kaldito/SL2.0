import { memo, useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { Ban, Flame, Trophy, Unplug, Users } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type Game, hours } from "@/lib/games";
import type { Pick, Slot } from "@/lib/picks";
import { steamPosterUrl } from "@/lib/steam-art";
import { PosterArtwork } from "./game-artwork";
import type { LaunchOrigin } from "./game-quick-look-dialog";
import { isGameCompleted, SLOT_LABELS } from "./library-types";

type GamePosterCardProps = {
  game: Game;
  pick?: Pick;
  completedHours: number;
  canPick: boolean;
  compact?: boolean;
  onInspect: (game: Game, origin?: LaunchOrigin) => void;
  onChoose: (game: Game, slot: Slot) => void;
  onAmbientFocus: (appid: number) => void;
  onAmbientBlur: (appid: number) => void;
};

/**
 * Tarjeta póster 2:3 espacial (Apple TV × Liquid Glass):
 * - Sin borde negro duro: definición por sombra suave y brillo especular.
 * - Inclinación 3D física siguiendo el cursor (coalescida en rAF) + reflejo especular + paralaje.
 * - Halo cromático montado bajo demanda sólo durante el hover para mantener 60fps al hacer scroll.
 */
export const GamePosterCard = memo(function GamePosterCard({
  game,
  pick,
  completedHours,
  canPick,
  compact = false,
  onInspect,
  onChoose,
  onAmbientFocus,
  onAmbientBlur,
}: GamePosterCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef(0);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);

  const status = pick?.status;
  const completed = isGameCompleted(game, completedHours, pick);
  const isMain = status === "main";
  const isSecondary = status === "secondary";
  const isBanned = status === "banned";
  const isSidelined = Boolean(pick?.sidelined);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const handlePointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    pointerPosRef.current.x = e.clientX;
    pointerPosRef.current.y = e.clientY;
    if (rafRef.current !== 0) return;

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const el = cardRef.current;
      if (!el) return;
      const rect = rectRef.current ?? el.getBoundingClientRect();
      rectRef.current = rect;
      if (!rect.width || !rect.height) return;

      // Coordenadas normalizadas [-0.5, 0.5] respecto al centro de la portada
      const nx = (pointerPosRef.current.x - rect.left) / rect.width - 0.5;
      const ny = (pointerPosRef.current.y - rect.top) / rect.height - 0.5;

      const rotateY = nx * 13; // ±6.5°
      const rotateX = -ny * 12; // ±6°
      const glareX = (nx + 0.5) * 100;
      const glareY = (ny + 0.5) * 100;
      const pillX = nx * 9;
      const pillY = ny * 7;

      el.style.setProperty("--tilt-x", `${rotateX.toFixed(2)}deg`);
      el.style.setProperty("--tilt-y", `${rotateY.toFixed(2)}deg`);
      el.style.setProperty("--glare-x", `${glareX.toFixed(1)}%`);
      el.style.setProperty("--glare-y", `${glareY.toFixed(1)}%`);
      el.style.setProperty("--pill-x", `${pillX.toFixed(2)}px`);
      el.style.setProperty("--pill-y", `${pillY.toFixed(2)}px`);
    });
  }, []);

  const resetTilt = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    rectRef.current = null;
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--glare-x", "50%");
    el.style.setProperty("--glare-y", "25%");
    el.style.setProperty("--pill-x", "0px");
    el.style.setProperty("--pill-y", "0px");
  }, []);

  const handleEnter = useCallback(() => {
    rectRef.current = cardRef.current?.getBoundingClientRect() ?? null;
    setHovered(true);
    onAmbientFocus(game.appid);
  }, [game.appid, onAmbientFocus]);

  const handleLeave = useCallback(() => {
    setHovered(false);
    resetTilt();
    onAmbientBlur(game.appid);
  }, [game.appid, onAmbientBlur, resetTilt]);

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
      {/* Halo cromático propio de la portada que florece detrás al hacer hover (montado bajo demanda) */}
      {hovered && (
        <div
          aria-hidden="true"
          className="poster-bloom pointer-events-none absolute -inset-2 -z-10 overflow-hidden rounded-2xl blur-2xl saturate-150"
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
      )}

      {/* Escenario 3D sin borde negro duro */}
      <div
        ref={cardRef}
        data-tilting={hovered ? "true" : "false"}
        onPointerMove={hovered ? handlePointerMove : undefined}
        className={cn(
          "poster-tilt-card relative aspect-[2/3] rounded-xl",
          isMain &&
            "[box-shadow:0_0_0_2px_oklch(0.785_0.162_72/0.75),var(--elevation-ember)]",
          isSecondary &&
            "[box-shadow:0_0_0_2px_oklch(0.755_0.125_178/0.70),0_10px_28px_oklch(0.755_0.125_178/0.22)]",
          !isMain &&
            !isSecondary &&
            "[box-shadow:var(--poster-shadow)] group-hover:[box-shadow:var(--poster-shadow-hover)] group-focus-within:[box-shadow:var(--poster-shadow-hover)]",
          (isBanned || isSidelined) && "opacity-65 hover:opacity-100 focus-within:opacity-100",
        )}
      >
        {/* Capa recortada con el arte + reflejo especular bajo demanda al hacer hover */}
        <div className="absolute inset-0 overflow-hidden rounded-xl contain-strict">
          <PosterArtwork appid={game.appid} name={game.name} />
          {hovered && (
            <div
              aria-hidden="true"
              className="poster-tilt-glare pointer-events-none absolute inset-0 rounded-xl mix-blend-soft-light"
            />
          )}
          {/* Bisel especular superior sutil */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl [box-shadow:inset_0_1px_0_oklch(1_0_0/22%)]"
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
            {isSecondary && (
              <Badge variant="teal">{compact ? "Sec." : "Secundario"}</Badge>
            )}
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

          {!game.owned && (
            <span className="poster-pill-lite inline-flex h-5 items-center gap-1 rounded-4xl px-2 text-[11px] font-medium">
              <Users className="size-3 shrink-0" aria-hidden="true" />
              {!compact && <span>Familia</span>}
              {compact && <span className="sr-only">Familia</span>}
            </span>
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

          <span className="poster-pill-lite inline-flex items-center gap-1.5 rounded-4xl px-2.5 py-0.5 type-caption font-medium tabular-nums">
            {completed && <Trophy className="size-3 shrink-0 text-ember" aria-hidden="true" />}
            <span>{hours(game.playtime)}</span>
          </span>
        </div>
      </div>
    </li>
  );
});

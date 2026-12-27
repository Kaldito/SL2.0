import { memo, useCallback, type MouseEvent } from "react";
import { Ban, Flame, Trophy, Unplug, Users } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type Game, hours, num } from "@/lib/games";
import { goalProgress, isGameCompleted, type Pick, type Slot } from "@/lib/picks";
import { RowThumbnail } from "./game-artwork";
import type { LaunchOrigin } from "./game-quick-look-dialog";
import { SLOT_LABELS } from "./library-types";

type GameRowProps = {
  game: Game;
  pick?: Pick;
  completedHours: number;
  canPick: boolean;
  afterglowKey?: number;
  onInspect: (game: Game, origin?: LaunchOrigin) => void;
  onChoose: (game: Game, slot: Slot) => void;
  onAmbientFocus: (appid: number) => void;
  onAmbientBlur: (appid: number) => void;
};

/** Fila editorial compacta de altura uniforme (56px) para la lista virtualizada de Biblioteca. */
export const GameRow = memo(function GameRow({
  game,
  pick,
  completedHours,
  canPick,
  afterglowKey = 0,
  onInspect,
  onChoose,
  onAmbientFocus,
  onAmbientBlur,
}: GameRowProps) {
  const status = pick?.status;
  const completed = isGameCompleted(game, pick, completedHours);
  const progress = goalProgress(game.playtime, completedHours).fill;
  const isMain = status === "main";
  const isSecondary = status === "secondary";
  const isBanned = status === "banned";
  const isSidelined = Boolean(pick?.sidelined);

  const handleEnter = useCallback(() => onAmbientFocus(game.appid), [game.appid, onAmbientFocus]);
  const handleLeave = useCallback(() => onAmbientBlur(game.appid), [game.appid, onAmbientBlur]);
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
      key={afterglowKey > 0 ? `row-glow-${afterglowKey}` : undefined}
      className={cn(
        "group relative flex h-14 items-center justify-between gap-3 px-3.5 [contain:layout_style] transition-colors duration-120 hover:bg-accent/45 focus-within:bg-accent/45",
        afterglowKey > 0 && "library-afterglow bg-ember-soft/45",
        (isBanned || isSidelined) && "opacity-70 hover:opacity-100 focus-within:opacity-100",
      )}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={handleEnter}
      onBlur={handleLeave}
    >
      {/* Acento lateral para juego activo */}
      {(isMain || isSecondary) && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-2 bottom-2 left-0 w-0.5 rounded-r-4xl",
            isMain ? "bg-ember" : "bg-teal",
          )}
        />
      )}

      {/* Botón estirado para abrir Quick Look */}
      <button
        type="button"
        onClick={handleInspectEvent}
        onContextMenu={(e) => {
          e.preventDefault();
          handleInspectEvent(e);
        }}
        aria-label={`Ver detalles de ${game.name}`}
        className="absolute inset-0 z-[1] outline-none focus-visible:ring-2 focus-visible:ring-ring/75 focus-visible:ring-inset"
      />

      <div className="pointer-events-none flex min-w-0 flex-1 items-center gap-3">
        <RowThumbnail appid={game.appid} name={game.name} />
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <span className="truncate type-subhead text-foreground">{game.name}</span>
          {isMain && (
            <Badge variant="ember" className="shrink-0">
              <Flame data-icon="inline-start" />
              Principal
            </Badge>
          )}
          {isSecondary && (
            <Badge variant="teal" className="shrink-0">
              Secundario
            </Badge>
          )}
          {isBanned && (
            <Badge variant="destructive" className="shrink-0">
              <Ban data-icon="inline-start" />
              Vetado
            </Badge>
          )}
          {isSidelined && (
            <Badge variant="secondary" className="shrink-0">
              <Unplug data-icon="inline-start" />
              Fuera de juego
            </Badge>
          )}
          {!game.owned && (
            <Badge variant="family" className="shrink-0">
              <Users data-icon="inline-start" />
              Familia
            </Badge>
          )}
        </div>
      </div>

      <div className="relative z-[2] flex shrink-0 items-center gap-2.5">
        {canPick && (
          <div className="flex items-center gap-1.5 opacity-0 transition-opacity duration-120 group-hover:opacity-100 group-focus-within:opacity-100">
            {(["main", "secondary"] as const).map((slot) =>
              status === slot ? null : (
                <Button
                  key={slot}
                  variant="outline"
                  size="xs"
                  aria-label={`Elegir ${game.name} como juego ${SLOT_LABELS[slot]}`}
                  className="capitalize"
                  onClick={() => onChoose(game, slot)}
                >
                  {SLOT_LABELS[slot]}
                </Button>
              ),
            )}
          </div>
        )}

        {/* Micro-barra de progreso */}
        <div
          aria-hidden="true"
          className="hidden h-1.5 w-16 overflow-hidden rounded-4xl bg-muted md:block"
        >
          <div
            className={cn(
              "h-full rounded-4xl transition-[width] duration-200",
              completed || isMain ? "bg-ember" : isSecondary ? "bg-teal" : "bg-primary/80",
            )}
            style={{ width: `${progress}%` }}
          />
        </div>

        <span className="inline-flex min-w-18 items-center justify-end gap-1.5 type-label text-muted-foreground tabular-nums">
          {completed && <Trophy className="size-3.5 shrink-0 text-ember-text" aria-hidden="true" />}
          {completed && pick?.rating != null && (
            <span className="type-caption font-medium text-ember-text">★ {num(pick.rating)}</span>
          )}
          <span>{hours(game.playtime)}</span>
        </span>
      </div>
    </li>
  );
});

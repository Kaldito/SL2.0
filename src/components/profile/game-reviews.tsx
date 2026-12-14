import { Star } from "lucide-react";
import { RowThumbnail } from "@/components/library/game-artwork";
import { PlaythroughList, StarRating } from "@/components/rate-game-dialog";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { type Game, num } from "@/lib/games";
import type { Pick } from "@/lib/picks";
import type { SpotlightTone } from "./campaign-stage";

/** Los juegos que calificó al terminarlos, del mejor calificado al peor (por la última vez), con su reseña o todas sus vueltas. */
export function GameReviews({
  games,
  picks,
  other,
  onSpotlightChange,
  onSpotlightReset,
}: {
  games: Game[];
  picks: Pick[] | null | undefined;
  /** Es el perfil de otro usuario: los textos van en tercera persona. */
  other?: boolean;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
}) {
  const rated = (picks ?? [])
    .filter((p): p is Pick & { rating: number } => p.rating != null)
    .sort((a, b) => b.rating - a.rating);

  if (!rated.length) {
    return (
      <Card variant="glass" className="flex-row items-center gap-3.5 px-6 py-7">
        <div
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-ember/25 bg-ember-soft text-ember-text"
        >
          <Star className="size-4.5" />
        </div>
        <p className="type-body text-muted-foreground">
          {picks === null
            ? "Únete en Usuarios para calificar los juegos que termines."
            : other
              ? "Todavía no ha calificado ningún juego."
              : "Todavía no has calificado ningún juego. Te lo pediremos al terminar uno."}
        </p>
      </Card>
    );
  }

  const gameMap = new Map(games.map((g) => [g.appid, g]));

  return (
    <Card className="relative gap-0 overflow-hidden rounded-3xl liquid-glass p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2 px-2">
        <p className="type-eyebrow text-muted-foreground">Calificaciones</p>
        <p className="type-caption text-subtle-foreground tabular-nums">
          {num(rated.length)} {rated.length === 1 ? "juego" : "juegos"}
        </p>
      </div>

      <ul aria-label="Reseñas" className="flex flex-col gap-1">
        {rated.map((p) => {
          const name = gameMap.get(p.appid)?.name ?? `App ${p.appid}`;
          return (
            <li
              key={p.appid}
              onPointerEnter={() => onSpotlightChange?.(p.appid, "ember")}
              onPointerLeave={() => onSpotlightReset?.()}
              className="flex items-start gap-3.5 rounded-2xl px-1.5 py-2.5 transition-colors duration-140 hover:bg-accent/65"
            >
              <RowThumbnail appid={p.appid} name={name} className="h-10 w-21 shrink-0 rounded-lg border-glass-rim" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="min-w-0 truncate type-subhead text-foreground">{name}</span>
                  <span className="inline-flex items-center gap-2">
                    {p.steam && <Badge variant="outline">En Steam</Badge>}
                    <StarRating value={p.rating} />
                  </span>
                </div>
                {(p.history?.length ?? 0) > 1 ? (
                  <PlaythroughList history={p.history!} />
                ) : (
                  p.review && <p className="type-body break-words whitespace-pre-line text-muted-foreground">{p.review}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

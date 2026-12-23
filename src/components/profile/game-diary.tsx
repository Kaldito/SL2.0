import { Pencil } from "lucide-react";
import { RowThumbnail } from "@/components/library/game-artwork";
import { formatRunRoman, StarRating } from "@/components/rate-game-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type Game, hours } from "@/lib/games";
import type { Pick, Playthrough } from "@/lib/picks";
import type { SpotlightTone } from "./campaign-stage";
import type { PlaythroughTarget } from "./playthrough-dialog";

const UNDATED = "Sin fecha";
const monthOf = (t: Playthrough) =>
  t.undated ? UNDATED : new Date(t.finished_at * 1000).toLocaleDateString("es", { month: "long", year: "numeric" });

/** Cada vez que terminó un juego, por mes y de la más nueva a la más vieja; al final, las que no tienen fecha. */
export function GameDiary({
  rated,
  gameOf,
  onEdit,
  onSpotlightChange,
  onSpotlightReset,
}: {
  rated: Pick[];
  gameOf: (appid: number) => Game;
  /** Sin esto (perfil ajeno) no se pueden editar. */
  onEdit?: (target: PlaythroughTarget) => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
}) {
  const entries = rated
    .flatMap((pick) => (pick.history ?? []).map((entry, i) => ({ pick, entry, run: i + 1 })))
    .sort(
      (a, b) =>
        Number(a.entry.undated ?? false) - Number(b.entry.undated ?? false) ||
        b.entry.finished_at - a.entry.finished_at ||
        b.entry.id - a.entry.id,
    );
  const months = new Map<string, typeof entries>();
  for (const e of entries) {
    const month = monthOf(e.entry);
    months.set(month, [...(months.get(month) ?? []), e]);
  }

  return (
    <div className="flex flex-col gap-5">
      {[...months].map(([month, items]) => (
        <section key={month} aria-label={month} className="flex flex-col gap-1">
          <h3 className="px-1.5 type-eyebrow text-subtle-foreground">{month}</h3>
          <ul className="flex flex-col gap-1">
            {items.map(({ pick, entry, run }) => {
              const game = gameOf(pick.appid);
              return (
                <li
                  key={entry.id}
                  onPointerEnter={() => onSpotlightChange?.(pick.appid, "ember")}
                  onPointerLeave={() => onSpotlightReset?.()}
                  className="flex items-start gap-3.5 rounded-2xl px-1.5 py-2.5 transition-colors duration-140 hover:bg-accent/65"
                >
                  {!entry.undated && (
                    <time
                      dateTime={new Date(entry.finished_at * 1000).toISOString()}
                      className="w-7 shrink-0 pt-2 text-center type-title text-foreground tabular-nums"
                    >
                      {new Date(entry.finished_at * 1000).getDate()}
                    </time>
                  )}
                  <RowThumbnail appid={pick.appid} name={game.name} className="h-10 w-21 shrink-0 rounded-lg border-glass-rim" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <span className="inline-flex max-w-full min-w-0 items-center gap-2">
                        <span className="truncate type-subhead text-foreground">{game.name}</span>
                        {run > 1 && <Badge variant="outline">Vuelta {formatRunRoman(run)}</Badge>}
                      </span>
                      <StarRating value={entry.rating} />
                    </div>
                    {Boolean(entry.played) && (
                      <p className="type-caption text-subtle-foreground tabular-nums">{hours(entry.played!)}</p>
                    )}
                    {entry.review && (
                      <p className="type-body break-words whitespace-pre-line text-muted-foreground">{entry.review}</p>
                    )}
                  </div>
                  {onEdit && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Editar ${game.name}`}
                      title="Editar"
                      onClick={() => onEdit({ game, pick, entry })}
                    >
                      <Pencil />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

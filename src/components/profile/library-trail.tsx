import { useMemo, type CSSProperties } from "react";
import { ArrowUpRight, Flame, Trophy } from "lucide-react";
import { cn } from "cn";
import { PosterArtwork } from "@/components/library/game-artwork";
import { Button } from "@/components/ui/button";
import { type Game, hours, num } from "@/lib/games";
import { isFinished, type Pick } from "@/lib/picks";
import type { SpotlightTone } from "./campaign-stage";

type LibraryTrailProps = {
  games: Game[];
  picks: Pick[] | null | undefined;
  completedHours: number;
  excludeAppIds: number[];
  /** Es el perfil de otro usuario: los textos van en tercera persona. */
  other?: boolean;
  onOpenLibrary?: () => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
};

/**
 * Vitrina de Estela:
 * muestra hasta 6 juegos completados (Vitrina de Trofeos) o, si aún no hay completados,
 * tus títulos más jugados. Al pasar el cursor sobre cada portada, proyecta su `library_hero.jpg`
 * en el fondo ambiental de toda la ventana (memoria cromática).
 */
export function LibraryTrail({
  games,
  picks,
  completedHours,
  excludeAppIds,
  other,
  onOpenLibrary,
  onSpotlightChange,
  onSpotlightReset,
}: LibraryTrailProps) {
  const showcase = useMemo(() => {
    if (games.length === 0) return null;

    const targetMinutes = completedHours * 60;
    const pickedCompleted = new Set(
      (picks ?? []).filter(isFinished).map((p) => p.appid),
    );
    const unfinished = new Set((picks ?? []).filter((p) => p.unfinished).map((p) => p.appid));
    const sidelined = new Set((picks ?? []).filter((p) => p.sidelined).map((p) => p.appid));
    const excluded = new Set(excludeAppIds);

    const trophies = games
      .filter(
        (g) =>
          !sidelined.has(g.appid) &&
          (pickedCompleted.has(g.appid) ||
            (targetMinutes > 0 && g.playtime >= targetMinutes && !unfinished.has(g.appid))),
      )
      .sort((a, b) => {
        const aPicked = pickedCompleted.has(a.appid) ? 1 : 0;
        const bPicked = pickedCompleted.has(b.appid) ? 1 : 0;
        if (aPicked !== bPicked) return bPicked - aPicked;
        return b.playtime - a.playtime;
      });

    if (trophies.length > 0) {
      return {
        mode: "trophies" as const,
        eyebrow: "Vitrina de trofeos",
        total: trophies.length,
        items: trophies.slice(0, 6),
        tone: "ember" as SpotlightTone,
      };
    }

    const played = games
      .filter((g) => g.playtime > 0 && !excluded.has(g.appid))
      .sort((a, b) => b.playtime - a.playtime);
    const pool = played.length > 0 ? played : games.filter((g) => !excluded.has(g.appid));
    const items = (pool.length > 0 ? pool : games).slice(0, 6);

    return {
      mode: "trail" as const,
      eyebrow: played.length > 0 ? `${other ? "Su" : "Tu"} estela · Más jugados` : `En ${other ? "su" : "tu"} biblioteca`,
      total: games.length,
      items,
      tone: "cobalt" as SpotlightTone,
    };
  }, [completedHours, excludeAppIds, games, other, picks]);

  if (!showcase || showcase.items.length === 0) return null;

  const isTrophies = showcase.mode === "trophies";

  return (
    <section aria-label={showcase.eyebrow} className="flex flex-col gap-3.5 pt-1">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {isTrophies ? (
            <Trophy className="size-3.5 text-ember-text" aria-hidden="true" />
          ) : (
            <Flame className="size-3.5 text-primary-text" aria-hidden="true" />
          )}
          <h3 className="type-eyebrow text-muted-foreground">{showcase.eyebrow}</h3>
          <span className="type-caption text-subtle-foreground tabular-nums">
            · {num(showcase.total)}
          </span>
        </div>

        {onOpenLibrary && (
          <Button variant="ghost" size="xs" onClick={onOpenLibrary}>
            Ver biblioteca
            <ArrowUpRight data-icon="inline-end" />
          </Button>
        )}
      </div>

      <div className="group/trail grid grid-cols-3 gap-3 sm:grid-cols-6">
        {showcase.items.map((game, idx) => {
          const cardContent = (
            <>
              <PosterArtwork appid={game.appid} name={game.name} />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-18 opacity-92 transition-opacity duration-200 group-hover/card:opacity-100"
                style={{
                  background:
                    "linear-gradient(to top, color-mix(in oklch, var(--poster-scrim) 94%, transparent) 0%, color-mix(in oklch, var(--poster-scrim) 52%, transparent) 55%, transparent 100%)",
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-xl [box-shadow:inset_0_1px_0_oklch(1_0_0/18%)]"
              />
              <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-col gap-0.5 text-left">
                <span className="truncate text-[11px] font-medium text-poster-fg drop-shadow-xs">
                  {game.name}
                </span>
                <span className="font-mono text-[10px] text-poster-fg-muted tabular-nums">
                  {game.playtime > 0 ? hours(game.playtime) : "Sin jugar"}
                </span>
              </div>
              {isTrophies && (
                <span
                  aria-hidden="true"
                  className="poster-glass-pill pointer-events-none absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-4xl text-ember-text"
                >
                  <Trophy className="size-2.5" />
                </span>
              )}
            </>
          );

          const sharedClass = cn(
            "profile-trail-item group/card relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-glass-rim [box-shadow:var(--poster-shadow)] transition-[transform,opacity,border-color,box-shadow] duration-260 ease-[var(--ease-out-expo)]",
            "group-hover/trail:opacity-65 hover:!opacity-100 hover:-translate-y-1.5 hover:scale-[1.03] hover:[box-shadow:var(--poster-shadow-hover)]",
            isTrophies ? "hover:border-ember/45" : "hover:border-border-strong",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
          );

          const style = { "--stagger-delay": `${380 + idx * 45}ms` } as CSSProperties;

          if (onOpenLibrary) {
            return (
              <button
                key={game.appid}
                type="button"
                aria-label={`${game.name} (${hours(game.playtime)})`}
                onClick={onOpenLibrary}
                onPointerEnter={() => onSpotlightChange?.(game.appid, showcase.tone)}
                onPointerLeave={() => onSpotlightReset?.()}
                onFocus={() => onSpotlightChange?.(game.appid, showcase.tone)}
                onBlur={() => onSpotlightReset?.()}
                style={style}
                className={cn(sharedClass, "cursor-pointer")}
              >
                {cardContent}
              </button>
            );
          }

          return (
            <div
              key={game.appid}
              onPointerEnter={() => onSpotlightChange?.(game.appid, showcase.tone)}
              onPointerLeave={() => onSpotlightReset?.()}
              style={style}
              className={sharedClass}
            >
              {cardContent}
            </div>
          );
        })}
      </div>
    </section>
  );
}

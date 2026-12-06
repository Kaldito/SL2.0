import { useId, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Send, Star, ThumbsDown, ThumbsUp, Trophy } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { track } from "@/Discover";
import { type Game, num } from "@/lib/games";
import type { Pick } from "@/lib/picks";

/** Lo más largo que acepta el servidor (`MAX_REVIEW` en server/src/index.ts). */
const MAX_REVIEW = 2000;

const stars = (v: number) => `${num(v)} ${v === 1 ? "estrella" : "estrellas"}`;

/**
 * Cinco estrellas Ember con medias. Con `onChange` se elige de 1 a 5: cada mitad es un radio nativo, así que también se
 * califica con Tab y las flechas.
 */
export function StarRating({
  value,
  onChange,
  starClassName = "size-3.5",
}: {
  value: number;
  onChange?: (value: number) => void;
  starClassName?: string;
}) {
  const name = useId();
  const [hover, setHover] = useState<number>();
  const shown = hover ?? value;
  return (
    <span
      role={onChange ? "radiogroup" : "img"}
      aria-label={onChange ? "Calificación" : `${stars(value)} de 5`}
      onPointerLeave={() => setHover(undefined)}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-lg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/65"
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={cn("relative", starClassName)}>
          <Star aria-hidden="true" className="size-full text-muted-foreground/45" />
          {shown >= i - 0.5 && (
            <Star
              aria-hidden="true"
              className="absolute inset-0 size-full fill-current text-ember-text"
              style={shown < i ? { clipPath: "inset(0 50% 0 0)" } : undefined}
            />
          )}
          {/* La mínima es 1: la primera estrella no tiene media. */}
          {onChange &&
            (i === 1 ? [1] : [i - 0.5, i]).map((v, _, halves) => (
              <label
                key={v}
                onPointerEnter={() => setHover(v)}
                className={cn(
                  "absolute inset-y-0 cursor-pointer",
                  halves.length === 1 ? "inset-x-0" : v === i ? "right-0 w-1/2" : "left-0 w-1/2",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  value={v}
                  checked={value === v}
                  onChange={() => onChange(v)}
                  aria-label={stars(v)}
                  className="sr-only"
                />
              </label>
            ))}
        </span>
      ))}
    </span>
  );
}

/** El contenido del diálogo: se monta al abrirlo, así que cada vez empieza sin calificación. */
function RateGameForm({
  game,
  onOpenChange,
  onRated,
}: {
  game: Game;
  onOpenChange: (open: boolean) => void;
  onRated: (picks: Pick[] | null) => void;
}) {
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  // El pulgar de la reseña en Steam, que no tiene estrellas.
  const [recommended, setRecommended] = useState<boolean>();
  // Ya quedó en Steam: si falla guardarla aquí, reintentar no la vuelve a publicar.
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const thumbs = useId();
  const text = review.trim();

  async function save(steam: boolean) {
    setError(undefined);
    setBusy(true);
    try {
      if (steam && !published) {
        await invoke("publish_steam_review", { appid: game.appid, review: text, rating, recommended });
        setPublished(true);
      }
      onRated(await invoke<Pick[] | null>("rate_game", { appid: game.appid, rating, review: text || null, steam }));
      track("complete", game.appid);
      onOpenChange(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8 break-words">¿Qué te pareció {game.name}?</DialogTitle>
        <DialogDescription>Califícalo para marcarlo como terminado.</DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-3">
        <StarRating value={rating} onChange={setRating} starClassName="size-8" />
        <span className="type-label text-muted-foreground tabular-nums">
          {rating ? `${num(rating)} / 5` : "Elige de 1 a 5"}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="game-review" className="type-label text-foreground">
          Reseña <span className="text-muted-foreground">(opcional)</span>
        </label>
        <textarea
          id="game-review"
          value={review}
          maxLength={MAX_REVIEW}
          rows={4}
          onChange={(e) => setReview(e.target.value)}
          placeholder="¿Qué te gustó? ¿Qué no?"
          className="w-full resize-none rounded-lg border border-input bg-background/70 px-3 py-2 type-body text-foreground outline-none placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
        />
      </div>

      {/* Steam sólo deja reseñar los juegos de la cuenta, no los de la familia. */}
      {game.owned ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span id={thumbs} className="type-label text-foreground">
              En Steam
            </span>
            <div role="radiogroup" aria-labelledby={thumbs} className="flex gap-1.5">
              {(
                [
                  [true, "Lo recomiendo", ThumbsUp],
                  [false, "No lo recomiendo", ThumbsDown],
                ] as const
              ).map(([value, label, Icon]) => (
                <label
                  key={label}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[0.8125rem] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/65",
                    recommended === value
                      ? "border-border-strong bg-accent text-foreground"
                      : "border-border bg-card/60 text-muted-foreground hover:bg-accent",
                  )}
                >
                  <input
                    type="radio"
                    name={thumbs}
                    checked={recommended === value}
                    onChange={() => setRecommended(value)}
                    className="sr-only"
                  />
                  <Icon className="size-3.5" aria-hidden="true" />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <p className="type-caption text-muted-foreground">
            Para publicarla en Steam escribe la reseña y elige si lo recomiendas. Será pública en tu perfil, con tu
            calificación al final.
          </p>
        </div>
      ) : (
        <p className="type-caption text-muted-foreground">
          Es de tu familia: Steam sólo deja reseñar los juegos de tu cuenta.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
          {error}
        </p>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" disabled={busy} />}>Cancelar</DialogClose>
        {game.owned && (
          <Button
            variant="secondary"
            disabled={!rating || !text || recommended === undefined || busy}
            onClick={() => save(true)}
          >
            <Send data-icon="inline-start" />
            Publicar en Steam
          </Button>
        )}
        <Button variant="ember" disabled={!rating || busy} onClick={() => save(false)}>
          <Trophy data-icon="inline-start" />
          Guardar y terminar
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Al terminar un juego: obliga a calificarlo (de 1 a 5, con medias) y deja escribir una reseña opcional, que también se
 * puede publicar en Steam. Cerrarlo sin guardar no lo marca como terminado. `onRated` recibe todos los juegos elegidos.
 */
export function RateGameDialog({
  game,
  onOpenChange,
  onRated,
}: {
  game: Game | null;
  onOpenChange: (open: boolean) => void;
  onRated: (picks: Pick[] | null) => void;
}) {
  // Mientras se anima el cierre `game` ya es `null`: sigue mostrando el último para no dejar el cristal vacío.
  const [last, setLast] = useState(game);
  if (game && game !== last) setLast(game);
  const shown = game ?? last;
  return (
    <Dialog open={Boolean(game)} onOpenChange={onOpenChange}>
      {/* Más ancho que el de siempre: caben los tres botones. */}
      <DialogContent className="sm:max-w-lg">
        {shown && <RateGameForm game={shown} onOpenChange={onOpenChange} onRated={onRated} />}
      </DialogContent>
    </Dialog>
  );
}

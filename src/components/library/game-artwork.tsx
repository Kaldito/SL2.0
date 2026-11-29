import { useEffect, useState } from "react";
import { cn } from "cn";
import { gameMonogram, heroCandidates, posterCandidates, thumbnailCandidates } from "@/lib/steam-art";

function useFallbackSrc(candidates: string[]) {
  const key = candidates.join("|");
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setIndex(0);
    setLoaded(false);
  }, [key]);

  const src = index < candidates.length ? candidates[index] : null;
  const onError = () => {
    setLoaded(false);
    setIndex((i) => i + 1);
  };
  const onLoad = () => setLoaded(true);

  return { src, loaded, isFallbackFormat: index > 0, onError, onLoad };
}

/**
 * Portada vertical 2:3 de Steam (`library_600x900.jpg` -> `header.jpg` -> portada editorial tipográfica).
 * Mientras carga o si el juego no tiene póster vertical, muestra una composición coherente con el design system.
 */
export function PosterArtwork({
  appid,
  name,
  className,
}: {
  appid: number;
  name: string;
  className?: string;
}) {
  const candidates = posterCandidates(appid);
  const { src, loaded, isFallbackFormat, onError, onLoad } = useFallbackSrc(candidates);
  const monogram = gameMonogram(name);

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-poster-surface select-none", className)}>
      {/* Portada editorial de respaldo (monograma mientras carga; título completo si Steam no tiene arte) */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center transition-opacity duration-240",
          loaded && !isFallbackFormat ? "opacity-0" : "opacity-100",
        )}
        style={{
          background:
            "radial-gradient(90% 65% at 50% 18%, var(--ambient-cobalt), transparent 72%), linear-gradient(160deg, var(--poster-surface) 0%, var(--poster-scrim) 100%)",
        }}
      >
        <span className="inline-flex size-11 items-center justify-center rounded-xl border border-poster-pill-border bg-poster-pill type-heading tracking-tight text-poster-fg">
          {monogram}
        </span>
        {!src && <span className="line-clamp-3 type-label text-poster-fg/90">{name}</span>}
      </div>

      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={onLoad}
          onError={onError}
          className={cn(
            "relative h-full w-full transition-opacity duration-240 ease-out",
            isFallbackFormat ? "object-contain p-2" : "object-cover",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}

/** Miniatura horizontal compacta para la vista de Lista editorial (`capsule_231x87.jpg` -> `header.jpg` -> monograma). */
export function RowThumbnail({ appid, name, className }: { appid: number; name: string; className?: string }) {
  const candidates = thumbnailCandidates(appid);
  const { src, loaded, onError, onLoad } = useFallbackSrc(candidates);

  return (
    <div
      className={cn(
        "relative h-9 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-poster-surface select-none",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 flex items-center justify-center type-caption font-semibold text-poster-fg-muted transition-opacity duration-180",
          loaded ? "opacity-0" : "opacity-100",
        )}
        style={{
          background:
            "radial-gradient(100% 100% at 30% 20%, var(--ambient-cobalt), transparent 75%), var(--poster-surface)",
        }}
      >
        {gameMonogram(name)}
      </div>
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={onLoad}
          onError={onError}
          className={cn(
            "relative h-full w-full object-cover transition-opacity duration-180",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}

/** Banner panorámico (`library_hero.jpg` -> `header.jpg` -> atmósfera Cobalt) para el modal Quick Look. */
export function HeroBannerArtwork({ appid, className }: { appid: number; className?: string }) {
  const candidates = heroCandidates(appid);
  const { src, loaded, onError, onLoad } = useFallbackSrc(candidates);

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-poster-surface", className)}>
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(80% 90% at 35% 15%, var(--ambient-cobalt), transparent 72%), radial-gradient(60% 80% at 85% 25%, var(--ambient-ember), transparent 75%), var(--poster-surface)",
        }}
      />
      {src && (
        <img
          src={src}
          alt=""
          decoding="async"
          onLoad={onLoad}
          onError={onError}
          className={cn(
            "relative h-full w-full object-cover object-center transition-opacity duration-280 ease-out",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}

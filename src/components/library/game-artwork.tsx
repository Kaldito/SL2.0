import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cn } from "cn";
import {
  gameMonogram,
  heroCandidates,
  logoCandidates,
  posterCandidates,
  requestArt,
  thumbnailCandidates,
} from "@/lib/steam-art";

// Caché ligera en memoria por sesión: evita re-intentar 404s y elimina el parpadeo de opacidad
// al reciclar tarjetas virtualizadas o volver a la pestaña de Biblioteca.
const loadedUrls = new Set<string>();
const failedUrls = new Set<string>();

function firstAvailableIndex(candidates: string[]) {
  for (let i = 0; i < candidates.length; i += 1) {
    if (!failedUrls.has(candidates[i])) return i;
  }
  return candidates.length;
}

function useFallbackSrc(appid: number, candidatesOf: (appid: number) => string[]) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const candidates = candidatesOf(appid);
  const key = candidates.join("|");
  const initialIndex = firstAvailableIndex(candidates);
  const initialSrc = initialIndex < candidates.length ? candidates[initialIndex] : null;

  const [state, setState] = useState(() => ({
    key,
    index: initialIndex,
    loaded: Boolean(initialSrc && loadedUrls.has(initialSrc)),
  }));

  // Sincroniza inmediatamente cuando cambia el `appid` sin esperar un ciclo extra de efecto.
  const effectiveIndex = state.key === key ? state.index : initialIndex;
  const effectiveSrc = effectiveIndex < candidates.length ? candidates[effectiveIndex] : null;
  const effectiveLoaded =
    state.key === key ? state.loaded : Boolean(effectiveSrc && loadedUrls.has(effectiveSrc));

  const imgRef = useRef<HTMLImageElement | null>(null);

  // Falló la URL fija: se piden las de la tienda y, al llegar, se repinta con ellas entre los candidatos.
  const fixedFailed = effectiveIndex > 0;
  useEffect(() => {
    if (!fixedFailed) return;
    let live = true;
    void requestArt(appid).then(() => {
      if (live) refresh();
    });
    return () => {
      live = false;
    };
  }, [appid, fixedFailed]);

  useEffect(() => {
    if (state.key !== key) {
      setState({
        key,
        index: initialIndex,
        loaded: Boolean(initialSrc && loadedUrls.has(initialSrc)),
      });
    }
  }, [key, initialIndex, initialSrc, state.key]);

  useEffect(() => {
    const img = imgRef.current;
    if (!effectiveSrc || effectiveLoaded || !img) return;
    if (img.complete && img.naturalWidth > 0) {
      loadedUrls.add(effectiveSrc);
      setState({ key, index: effectiveIndex, loaded: true });
    }
  }, [key, effectiveIndex, effectiveSrc, effectiveLoaded]);

  const onError = useCallback(() => {
    if (effectiveSrc) failedUrls.add(effectiveSrc);
    let nextIndex = effectiveIndex + 1;
    while (nextIndex < candidates.length && failedUrls.has(candidates[nextIndex])) {
      nextIndex += 1;
    }
    const nextSrc = nextIndex < candidates.length ? candidates[nextIndex] : null;
    setState({
      key,
      index: nextIndex,
      loaded: Boolean(nextSrc && loadedUrls.has(nextSrc)),
    });
  }, [candidates, effectiveIndex, effectiveSrc, key]);

  const onLoad = useCallback(() => {
    if (effectiveSrc) loadedUrls.add(effectiveSrc);
    setState((prev) =>
      prev.key === key && prev.index === effectiveIndex && prev.loaded
        ? prev
        : { key, index: effectiveIndex, loaded: true },
    );
  }, [effectiveIndex, effectiveSrc, key]);

  return {
    imgRef,
    src: effectiveSrc,
    loaded: effectiveLoaded,
    isFallbackFormat: !effectiveSrc || /\/header[^/]*$/.test(effectiveSrc),
    onError,
    onLoad,
  };
}

/**
 * Portada vertical 2:3 de Steam (`library_600x900.jpg` -> la de la tienda -> `header.jpg` -> portada editorial tipográfica).
 * Mientras carga o si el juego no tiene póster vertical, muestra una composición coherente con el design system.
 */
export const PosterArtwork = memo(function PosterArtwork({
  appid,
  name,
  className,
}: {
  appid: number;
  name: string;
  className?: string;
}) {
  const { imgRef, src, loaded, isFallbackFormat, onError, onLoad } = useFallbackSrc(appid, posterCandidates);
  const showFallback = !loaded || isFallbackFormat;
  const monogram = useMemo(() => (showFallback ? gameMonogram(name) : ""), [showFallback, name]);

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-poster-surface select-none", className)}>
      {/* Portada editorial de respaldo (se desmonta al cargar el póster completo para ahorrar capas DOM) */}
      {showFallback && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center"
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
      )}

      {src && (
        <img
          ref={imgRef}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={onLoad}
          onError={onError}
          className={cn(
            "relative h-full w-full transition-opacity duration-200 ease-out",
            isFallbackFormat ? "object-contain p-2" : "object-cover",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
});

/** La portada sin marco, para el resplandor difuminado que va detrás de `PosterArtwork`. */
export function PosterBloomImage({ appid }: { appid: number }) {
  const { imgRef, src, onError, onLoad } = useFallbackSrc(appid, posterCandidates);
  if (!src) return null;
  return (
    <img
      ref={imgRef}
      src={src}
      alt=""
      decoding="async"
      onLoad={onLoad}
      onError={onError}
      className="h-full w-full scale-105 object-cover"
    />
  );
}

/** Miniatura horizontal compacta para la vista de Lista editorial (`capsule_231x87.jpg` -> `header.jpg` -> monograma). */
export const RowThumbnail = memo(function RowThumbnail({
  appid,
  name,
  className,
}: {
  appid: number;
  name: string;
  className?: string;
}) {
  const { imgRef, src, loaded, onError, onLoad } = useFallbackSrc(appid, thumbnailCandidates);
  const monogram = useMemo(() => (!loaded ? gameMonogram(name) : ""), [loaded, name]);

  return (
    <div
      className={cn(
        "relative h-9 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-poster-surface select-none",
        className,
      )}
    >
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center type-caption font-semibold text-poster-fg-muted"
          style={{
            background:
              "radial-gradient(100% 100% at 30% 20%, var(--ambient-cobalt), transparent 75%), var(--poster-surface)",
          }}
        >
          {monogram}
        </div>
      )}
      {src && (
        <img
          ref={imgRef}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={onLoad}
          onError={onError}
          className={cn(
            "relative h-full w-full object-cover transition-opacity duration-160",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
});

/** Banner panorámico (`library_hero.jpg` -> `header.jpg` -> atmósfera Cobalt) para el modal Quick Look. */
export const HeroBannerArtwork = memo(function HeroBannerArtwork({
  appid,
  className,
}: {
  appid: number;
  className?: string;
}) {
  const { imgRef, src, loaded, onError, onLoad } = useFallbackSrc(appid, heroCandidates);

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
          ref={imgRef}
          src={src}
          alt=""
          decoding="async"
          onLoad={onLoad}
          onError={onError}
          className={cn(
            "relative h-full w-full object-cover object-center transition-opacity duration-240 ease-out",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
});

/**
 * Logotipo transparente oficial del juego (`logo.png` del CDN de Steam).
 * Notifica `onReadyChange(true)` únicamente cuando la imagen existe y terminó de decodificarse,
 * permitiendo conservar el título editorial `type-display` sin saltos si el título carece de logo.
 */
export const GameLogoArtwork = memo(function GameLogoArtwork({
  appid,
  className,
  onReadyChange,
}: {
  appid: number;
  className?: string;
  onReadyChange?: (ready: boolean) => void;
}) {
  const { imgRef, src, loaded, onError, onLoad } = useFallbackSrc(appid, logoCandidates);
  const ready = Boolean(src && loaded);

  useEffect(() => {
    onReadyChange?.(ready);
  }, [ready, onReadyChange]);

  if (!src) return null;

  return (
    <img
      ref={imgRef}
      src={src}
      alt=""
      decoding="async"
      onLoad={onLoad}
      onError={onError}
      className={cn(
        "max-h-14 w-auto max-w-[82%] object-contain object-left select-none sm:max-h-16",
        "[filter:drop-shadow(0_4px_14px_rgb(2_6_12/0.55))]",
        ready ? "block opacity-100 transition-opacity duration-200 ease-out" : "pointer-events-none absolute size-0 opacity-0",
        className,
      )}
    />
  );
});

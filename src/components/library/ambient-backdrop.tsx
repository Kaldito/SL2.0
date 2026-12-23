import { memo, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { useAmbientApp } from "@/lib/ambient-store";
import { heroCandidates, requestArt } from "@/lib/steam-art";

type Layer = { id: number; src: string; active: boolean };

/**
 * Capa atmosférica reactiva detrás del lienzo de Biblioteca (ADN Apple TV × SteamOS):
 * realiza un verdadero crossfade de doble capa (700ms) entre `library_hero.jpg` anterior y nueva,
 * precargando cada imagen antes de revelarla para evitar saltos bruscos de color.
 */
export const AmbientBackdrop = memo(function AmbientBackdrop({
  appid: externalAppId,
  visible,
}: {
  appid?: number | null;
  visible: boolean;
}) {
  const storeAppId = useAmbientApp();
  const appid = externalAppId !== undefined ? externalAppId : storeAppId;
  const [layers, setLayers] = useState<Layer[]>([]);
  const nextIdRef = useRef(0);
  const currentSrcRef = useRef<string | null>(null);

  useEffect(() => {
    if (!appid || !visible) return;
    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let cleanupTimer = 0;
    let candidates = heroCandidates(appid);

    const tryLoad = (index: number) => {
      if (cancelled || index >= candidates.length) return;
      const src = candidates[index];
      if (src === currentSrcRef.current) return;

      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (cancelled) return;
        currentSrcRef.current = src;
        const id = ++nextIdRef.current;

        // Añadimos la nueva capa en opacidad 0 sobre la anterior y la fundimos suavemente.
        setLayers((prev) => [...prev.slice(-1), { id, src, active: false }]);

        raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(() => {
            if (cancelled) return;
            setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, active: true } : l)));
          });
        });

        cleanupTimer = window.setTimeout(() => {
          if (cancelled) return;
          setLayers((prev) => prev.filter((l) => l.id === id));
        }, 760);
      };
      img.onerror = async () => {
        if (index === 0) {
          await requestArt(appid);
          candidates = heroCandidates(appid);
        }
        tryLoad(index + 1);
      };
      img.src = src;
    };

    tryLoad(0);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(cleanupTimer);
    };
  }, [appid, visible]);

  return (
    <div
      aria-hidden="true"
      className={cn(
        "ambient-art-mask pointer-events-none absolute inset-x-0 top-0 h-[500px] overflow-hidden contain-strict transition-opacity duration-700 ease-out",
        visible && layers.length > 0 ? "opacity-[var(--ambient-art-opacity)]" : "opacity-0",
      )}
    >
      {layers.map((layer) => (
        <img
          key={layer.id}
          src={layer.src}
          alt=""
          decoding="async"
          className={cn(
            "absolute inset-0 h-full w-full scale-115 object-cover object-center blur-3xl saturate-125 transition-opacity duration-700 ease-out motion-reduce:duration-150",
            layer.active ? "opacity-100" : "opacity-0",
          )}
        />
      ))}
    </div>
  );
});

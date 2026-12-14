import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

type SpatialTiltOptions = {
  /** Grados máximos de rotación en X (inclinación vertical). */
  maxTiltX?: number;
  /** Grados máximos de rotación en Y (inclinación horizontal). */
  maxTiltY?: number;
  /** Factor de suavizado mientras el puntero se mueve dentro (0..1). */
  trackFactor?: number;
  /** Factor de amortiguación viscosa cuando el puntero sale del recuadro (0..1). */
  releaseFactor?: number;
  /** Si es `false`, sólo ejecuta `onFrame` sin escribir variables `--tilt-*` / `--glare-*` / `--foil-*`. */
  writeTiltVars?: boolean;
  /** Callback opcional en cada frame para escribir variables extra (p. ej. paralaje hero/logo o píldoras). */
  onFrame?: (el: HTMLElement, state: { nx: number; ny: number; energy: number }) => void;
};

/**
 * Motor físico amortiguado en `requestAnimationFrame` para monolitos y portadas 3D:
 * - Evita saltos bruscos (`0ms`) al salir del recuadro: tanto la rotación 3D como el desplazamiento
 *   del prisma Foil (`--foil-tx`, `--foil-ty`), el foco especular (`--glare-tx`, `--glare-ty`) y la
 *   energía lumínica (`--glare-energy`) desaceleran con inercia continua hasta reposar en `(0, 0)`
 *   y luego apagan el bucle (`0 %` CPU en reposo).
 */
export function useSpatialTilt<T extends HTMLElement>(
  ref: RefObject<T | null>,
  {
    maxTiltX = 12,
    maxTiltY = 14,
    trackFactor = 0.2,
    releaseFactor = 0.075,
    writeTiltVars = true,
    onFrame,
  }: SpatialTiltOptions = {},
) {
  const rafRef = useRef(0);
  const insideRef = useRef(false);
  const rectRef = useRef<DOMRect | null>(null);

  // Coordenadas normalizadas [-0.5, 0.5] objetivo y actuales + energía óptica [0, 1]
  const targetRef = useRef({ nx: 0, ny: 0, energy: 0 });
  const currentRef = useRef({ nx: 0, ny: 0, energy: 0 });
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const applyFrame = useCallback(
    (el: HTMLElement, nx: number, ny: number, energy: number) => {
      if (writeTiltVars) {
        const tiltX = -ny * maxTiltX;
        const tiltY = nx * maxTiltY;
        // Desplazamiento GPU en px/% para planos sobredimensionados (cero repaint de gradientes)
        const glareTx = nx * 92;
        const glareTy = ny * 92;
        const foilTx = -nx * 36;
        const foilTy = -ny * 30;

        el.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
        el.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
        el.style.setProperty("--glare-tx", `${glareTx.toFixed(2)}%`);
        el.style.setProperty("--glare-ty", `${glareTy.toFixed(2)}%`);
        el.style.setProperty("--foil-tx", `${foilTx.toFixed(2)}%`);
        el.style.setProperty("--foil-ty", `${foilTy.toFixed(2)}%`);
        el.style.setProperty("--glare-energy", energy.toFixed(3));
      }

      onFrameRef.current?.(el, { nx, ny, energy });
    },
    [maxTiltX, maxTiltY, writeTiltVars],
  );

  const startLoop = useCallback(() => {
    if (rafRef.current !== 0) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      const el = ref.current;
      if (el) {
        currentRef.current = { ...targetRef.current, nx: 0, ny: 0 };
        applyFrame(el, 0, 0, targetRef.current.energy);
      }
      return;
    }

    const step = () => {
      const el = ref.current;
      if (!el) {
        rafRef.current = 0;
        return;
      }

      const factor = insideRef.current ? trackFactor : releaseFactor;
      const energyFactor = insideRef.current ? 0.16 : 0.068;

      const cur = currentRef.current;
      const tgt = targetRef.current;

      cur.nx += (tgt.nx - cur.nx) * factor;
      cur.ny += (tgt.ny - cur.ny) * factor;
      cur.energy += (tgt.energy - cur.energy) * energyFactor;

      const settled =
        !insideRef.current &&
        Math.abs(cur.nx - tgt.nx) < 0.0012 &&
        Math.abs(cur.ny - tgt.ny) < 0.0012 &&
        Math.abs(cur.energy - tgt.energy) < 0.004;

      if (settled) {
        cur.nx = 0;
        cur.ny = 0;
        cur.energy = 0;
        applyFrame(el, 0, 0, 0);
        rafRef.current = 0;
        return;
      }

      applyFrame(el, cur.nx, cur.ny, cur.energy);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [applyFrame, ref, releaseFactor, trackFactor]);

  const onPointerEnter = useCallback(() => {
    insideRef.current = true;
    rectRef.current = ref.current?.getBoundingClientRect() ?? null;
    targetRef.current.energy = 1;
    startLoop();
  }, [ref, startLoop]);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<T>) => {
      const el = ref.current;
      if (!el) return;
      insideRef.current = true;
      const rect = rectRef.current ?? el.getBoundingClientRect();
      rectRef.current = rect;
      if (!rect.width || !rect.height) return;

      const nx = Math.max(-0.55, Math.min(0.55, (e.clientX - rect.left) / rect.width - 0.5));
      const ny = Math.max(-0.55, Math.min(0.55, (e.clientY - rect.top) / rect.height - 0.5));

      targetRef.current.nx = nx;
      targetRef.current.ny = ny;
      targetRef.current.energy = 1;
      startLoop();
    },
    [ref, startLoop],
  );

  const onPointerLeave = useCallback(() => {
    insideRef.current = false;
    rectRef.current = null;
    targetRef.current.nx = 0;
    targetRef.current.ny = 0;
    targetRef.current.energy = 0;
    startLoop();
  }, [startLoop]);

  const resetImmediate = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    insideRef.current = false;
    rectRef.current = null;
    targetRef.current = { nx: 0, ny: 0, energy: 0 };
    currentRef.current = { nx: 0, ny: 0, energy: 0 };
    const el = ref.current;
    if (el) applyFrame(el, 0, 0, 0);
  }, [applyFrame, ref]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  return {
    onPointerEnter,
    onPointerMove,
    onPointerLeave,
    resetImmediate,
  };
}

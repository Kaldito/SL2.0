import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { cn } from "cn";
import { PosterArtwork } from "@/components/library/game-artwork";
import { Button } from "@/components/ui/button";
import type { Game } from "@/lib/games";
import type { Slot } from "@/lib/picks";

const RING_CIRCUMFERENCE = 2 * Math.PI * 68;
const AUTO_LAUNCH_MS = 580;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

/** Posiciones de puntos (3×3) para cada una de las 6 caras del dado. */
const FACE_PIPS: readonly (readonly number[])[] = [
  [4], // 1
  [0, 8], // 2
  [0, 4, 8], // 3
  [0, 2, 6, 8], // 4
  [0, 2, 4, 6, 8], // 5
  [0, 2, 3, 5, 6, 8], // 6
];

/** Ángulos 3D que orientan cada cara (1..6) hacia el usuario con leve inclinación escultórica. */
const FACE_ANGLES: Record<number, { x: number; y: number }> = {
  1: { x: -16, y: 18 },
  2: { x: -16, y: -72 },
  3: { x: -16, y: 198 },
  4: { x: -16, y: 108 },
  5: { x: -106, y: 18 },
  6: { x: 74, y: 18 },
};

/**
 * Dado 3D compacto en Liquid Glass que permanece vivo en la Carta del Destino:
 * en hover tiembla suavemente; en cada re-tirada (clic, botón o Espacio) da un giro 3D
 * multi-eje aterrizando exactamente en la cara `face` (1..6).
 */
export function MiniOracleDie3D({
  face,
  rollCount,
  onRoll,
}: {
  face: number;
  rollCount: number;
  onRoll: () => void;
}) {
  const target = FACE_ANGLES[face] ?? FACE_ANGLES[1];
  const turns = Math.max(1, rollCount);
  const rx = turns * 360 + target.x;
  const ry = turns * 360 + target.y;

  return (
    <button
      type="button"
      onClick={onRoll}
      aria-label="Lanzar dado 3D"
      title="Volver a tirar (Espacio)"
      className="oracle-mini-die-btn group relative inline-flex size-13 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-glass-rim bg-glass-surface/70 backdrop-blur-md transition-[border-color,box-shadow] duration-160 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
    >
      <div className="oracle-mini-die-scene">
        <div className="oracle-mini-die-float">
          <div
            className="oracle-mini-die-cube"
            style={{ transform: `rotateX(${rx}deg) rotateY(${ry}deg)` }}
          >
            {FACE_PIPS.map((pips, idx) => (
              <div key={idx} className={cn("oracle-mini-die-face", `oracle-mini-die-face-${idx + 1}`)}>
                {Array.from({ length: 9 }, (_, cell) =>
                  pips.includes(cell) ? <span key={cell} className="oracle-mini-die-pip" /> : <span key={cell} />,
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </button>
  );
}

/**
 * Mini-dados gemelos SVG cinéticos para «Hoy no, tira otra vez» y el slot secundario:
 * en hover chocan y se inclinan en sentidos opuestos; al hacer clic giran 360° sincronizados.
 */
export function TwinMiniDice({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("size-4 shrink-0 overflow-visible", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
    >
      <g className="mini-dice-a">
        <rect x="2.5" y="3.5" width="9" height="9" rx="2.2" className="fill-background/30" />
        <circle cx="7" cy="8" r="1.05" className="fill-current stroke-none" />
      </g>
      <g className="mini-dice-b">
        <rect x="12.5" y="11.5" width="9" height="9" rx="2.2" className="fill-background/30" />
        <circle cx="15.3" cy="14.3" r="0.95" className="fill-current stroke-none" />
        <circle cx="18.7" cy="17.7" r="0.95" className="fill-current stroke-none" />
      </g>
    </svg>
  );
}

/** Toma hasta 5 portadas distribuidas uniformemente del mazo para el abanico espacial. */
function sampleDeck(pool: Game[]): Game[] {
  if (pool.length <= 5) return pool;
  const out: Game[] = [];
  const step = (pool.length - 1) / 4;
  for (let i = 0; i < 5; i++) {
    out.push(pool[Math.round(i * step)]);
  }
  return out;
}

type OracleAltarProps = {
  slot: Slot;
  pool: Game[];
  rollTrigger?: number;
  onRoll: () => void;
};

/**
 * Acto I — El Altar del Azar:
 * - Cubo 3D real en Liquid Glass con puntos luminosos Ember (Principal) o Ice Teal (Secundario).
 * - Abanico espacial de 5 portadas reales del mazo que se despliega en hover y al lanzar.
 * - Tanto un clic rápido (o Espacio) como mantener pulsado ejecutan el giro acelerado + arco luminoso
 *   antes de revelar la carta ganadora (sin espera si el usuario activa `prefers-reduced-motion`).
 */
export function OracleAltar({ slot, pool, rollTrigger = 0, onRoll }: OracleAltarProps) {
  const dieHostRef = useRef<HTMLButtonElement | null>(null);
  const cubeRef = useRef<HTMLDivElement | null>(null);

  const [hovered, setHovered] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [charging, setCharging] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [chargePct, setChargePct] = useState(0);

  const holdTimerRef = useRef<number | undefined>(undefined);
  const rafRef = useRef(0);
  const chargeStartRef = useRef(0);
  const lastFrameRef = useRef(0);
  const spinRef = useRef({ x: -24, y: 32 });
  const chargingRef = useRef(false);
  const launchingRef = useRef(false);
  const rolledFromChargeRef = useRef(false);
  const lastTriggerRef = useRef(rollTrigger);
  const onRollRef = useRef(onRoll);
  onRollRef.current = onRoll;

  const deck = useMemo(() => sampleDeck(pool), [pool]);
  const disabled = pool.length === 0;
  const busy = launching;

  const stopAnimLoop = useCallback(() => {
    window.clearTimeout(holdTimerRef.current);
    cancelAnimationFrame(rafRef.current);
    chargingRef.current = false;
    launchingRef.current = false;
    setCharging(false);
    setLaunching(false);
    setChargePct(0);
  }, []);

  useEffect(() => stopAnimLoop, [stopAnimLoop]);

  const applyCubeTransform = useCallback((rx: number, ry: number) => {
    const cube = cubeRef.current;
    if (!cube) return;
    cube.style.transform = `rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg)`;
  }, []);

  /** Ejecuta la coreografía completa de giro + arco luminoso (~580 ms) para clic rápido o Espacio. */
  const startAutoLaunch = useCallback(() => {
    if (disabled || launchingRef.current || chargingRef.current) return;
    if (prefersReducedMotion()) {
      onRollRef.current();
      return;
    }

    launchingRef.current = true;
    setLaunching(true);
    setCharging(true);
    setTracking(false);
    const start = performance.now();
    lastFrameRef.current = start;

    const tick = () => {
      if (!launchingRef.current) return;
      const now = performance.now();
      const elapsed = Math.max(0, now - start);
      const t = Math.min(1, elapsed / AUTO_LAUNCH_MS);
      // Curva suave con aceleración inicial y remate enérgico
      const eased = 1 - Math.pow(1 - t, 2.4);
      const dt = Math.max(0, Math.min(32, now - lastFrameRef.current)) / 16.67;
      lastFrameRef.current = now;

      setChargePct(eased);
      spinRef.current.x += (13 + eased * 22) * dt;
      spinRef.current.y += (17 + eased * 26) * dt;
      applyCubeTransform(spinRef.current.x, spinRef.current.y);

      if (t >= 1) {
        launchingRef.current = false;
        setLaunching(false);
        setCharging(false);
        setChargePct(0);
        onRollRef.current();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [applyCubeTransform, disabled]);

  // Permite disparar la misma animación cuando se pulsa Espacio desde Discover.
  useEffect(() => {
    if (rollTrigger === lastTriggerRef.current) return;
    lastTriggerRef.current = rollTrigger;
    startAutoLaunch();
  }, [rollTrigger, startAutoLaunch]);

  const handleDiePointerMove = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      if (disabled || chargingRef.current || launchingRef.current) return;
      const el = dieHostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      setTracking(true);
      applyCubeTransform(spinRef.current.x - ny * 18, spinRef.current.y + nx * 24);
    },
    [applyCubeTransform, disabled],
  );

  const handleLeave = useCallback(() => {
    setHovered(false);
    setTracking(false);
    if (!chargingRef.current && !launchingRef.current) {
      applyCubeTransform(spinRef.current.x, spinRef.current.y);
    }
  }, [applyCubeTransform]);

  const startHoldWatch = useCallback(() => {
    if (disabled || launchingRef.current) return;
    rolledFromChargeRef.current = false;
    window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      if (launchingRef.current) return;
      chargingRef.current = true;
      setCharging(true);
      setTracking(false);
      chargeStartRef.current = performance.now();
      lastFrameRef.current = chargeStartRef.current;

      const tick = () => {
        if (!chargingRef.current) return;
        const now = performance.now();
        const pct = Math.max(0, Math.min(1, (now - chargeStartRef.current) / 850));
        const dt = Math.max(0, Math.min(32, now - lastFrameRef.current)) / 16.67;
        lastFrameRef.current = now;

        setChargePct(pct);
        spinRef.current.x += (12 + pct * 22) * dt;
        spinRef.current.y += (16 + pct * 26) * dt;
        applyCubeTransform(spinRef.current.x, spinRef.current.y);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    }, 160);
  }, [applyCubeTransform, disabled]);

  const releaseHold = useCallback(() => {
    window.clearTimeout(holdTimerRef.current);
    if (!chargingRef.current) return;
    stopAnimLoop();
    rolledFromChargeRef.current = true;
    onRollRef.current();
  }, [stopAnimLoop]);

  useEffect(() => {
    const onWindowUp = () => releaseHold();
    window.addEventListener("pointerup", onWindowUp);
    window.addEventListener("pointercancel", stopAnimLoop);
    return () => {
      window.removeEventListener("pointerup", onWindowUp);
      window.removeEventListener("pointercancel", stopAnimLoop);
    };
  }, [releaseHold, stopAnimLoop]);

  const handleClick = useCallback(() => {
    if (disabled || launchingRef.current) return;
    if (rolledFromChargeRef.current) {
      rolledFromChargeRef.current = false;
      return;
    }
    startAutoLaunch();
  }, [disabled, startAutoLaunch]);

  const isMain = slot === "main";
  const ringOffset = RING_CIRCUMFERENCE * (1 - chargePct);

  return (
    <div className="flex w-full flex-col items-center gap-6">
      {/* Escenario del abanico de portadas + Dado 3D Escultórico */}
      <div className="relative flex h-48 w-full max-w-lg items-center justify-center">
        {/* Abanico espacial de portadas reales del mazo */}
        {deck.length > 0 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {deck.map((game, i) => {
              const mid = (deck.length - 1) / 2;
              const offset = i - mid;
              const expanded = hovered || charging;
              const spreadX = expanded ? offset * (68 + chargePct * 18) : offset * 42;
              const spreadY = Math.abs(offset) * (expanded ? 10 : 8) - (expanded ? 6 : 0);
              const rotate = offset * (expanded ? 13 : 8.5);
              const scale = 1 - Math.abs(offset) * 0.08 + (expanded ? 0.04 : 0);
              const opacity = expanded
                ? Math.max(0.28, 0.78 - Math.abs(offset) * 0.14)
                : Math.max(0.18, 0.42 - Math.abs(offset) * 0.08);
              const blurPx = expanded ? Math.abs(offset) * 0.7 : 1.4 + Math.abs(offset) * 0.8;

              return (
                <div
                  key={game.appid}
                  className="oracle-fan-card absolute h-32 w-22 overflow-hidden rounded-xl border border-glass-rim [box-shadow:var(--poster-shadow)]"
                  style={{
                    transform: `translate3d(${spreadX.toFixed(1)}px, ${spreadY.toFixed(1)}px, 0) rotate(${rotate.toFixed(1)}deg) scale(${scale.toFixed(3)})`,
                    opacity,
                    filter: `blur(${blurPx.toFixed(1)}px)`,
                  }}
                >
                  <PosterArtwork appid={game.appid} name={game.name} />
                </div>
              );
            })}
          </div>
        )}

        {/* Dado 3D interactivo en Liquid Glass */}
        <button
          ref={dieHostRef}
          type="button"
          disabled={disabled}
          aria-label="Agitar y lanzar el dado"
          data-active={hovered && !disabled ? "true" : "false"}
          data-tracking={tracking ? "true" : "false"}
          data-charging={charging ? "true" : "false"}
          onPointerEnter={() => !disabled && setHovered(true)}
          onPointerMove={handleDiePointerMove}
          onPointerLeave={handleLeave}
          onPointerDown={startHoldWatch}
          onClick={handleClick}
          className={cn(
            "oracle-die-host group relative z-10 flex size-36 items-center justify-center rounded-4xl outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/75",
            disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer",
          )}
        >
          {/* Halo luminoso contextual (Ember para Principal, Ice Teal para Secundario) */}
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-3 rounded-4xl blur-2xl transition-all duration-300 ease-out",
              isMain ? "bg-ember/30" : "bg-teal/30",
              hovered || charging ? "scale-115 opacity-95" : "scale-100 opacity-50",
            )}
          />

          {/* Arco luminoso de carga: invisible en reposo/hover, sólo aparece al mantener pulsado */}
          <svg
            aria-hidden="true"
            viewBox="0 0 144 144"
            className={cn(
              "pointer-events-none absolute -inset-2 size-[calc(100%+1rem)] -rotate-90 transition-[opacity,transform] duration-200 ease-out",
              charging ? "scale-100 opacity-100" : "scale-95 opacity-0",
            )}
          >
            <circle
              cx="72"
              cy="72"
              r="68"
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={ringOffset}
              className={cn(
                "transition-[stroke-dashoffset] duration-75 ease-linear",
                isMain ? "stroke-ember" : "stroke-teal",
              )}
            />
          </svg>

          {/* Cubo 3D real de 6 caras */}
          <div className="oracle-die-scene">
            <div className="oracle-die-float">
              <div
                ref={cubeRef}
                className="oracle-die-cube"
                style={{ transform: "rotateX(-24deg) rotateY(32deg)" }}
              >
                {FACE_PIPS.map((pips, idx) => (
                  <div key={idx} className={cn("oracle-die-face", `oracle-die-face-${idx + 1}`)}>
                    {Array.from({ length: 9 }, (_, cell) =>
                      pips.includes(cell) ? <span key={cell} className="oracle-die-pip" /> : <span key={cell} />,
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* CTA táctil sincronizado con el dado */}
      <div className="flex flex-col items-center gap-2.5">
        <Button
          variant={isMain ? "ember" : "teal"}
          size="hero"
          disabled={disabled || busy}
          onMouseEnter={() => !disabled && setHovered(true)}
          onMouseLeave={handleLeave}
          onPointerDown={startHoldWatch}
          onClick={handleClick}
          className="group/reroll px-8"
        >
          <TwinMiniDice data-icon="inline-start" className="size-5" />
          Elige por mí
        </Button>

        <p className="type-caption text-subtle-foreground">
          {disabled
            ? "No quedan juegos elegibles con este filtro."
            : launching
              ? "Lanzando el destino…"
              : charging
                ? "Suelta para lanzar el destino…"
                : "Haz clic, mantén para cargar o pulsa Espacio"}
        </p>
      </div>
    </div>
  );
}

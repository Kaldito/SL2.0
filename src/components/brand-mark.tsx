import { useCallback, useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { cn } from "cn";
import { type BrandPulseKind, emitBrandPulse, useBrandPulse } from "@/lib/brand-pulse";

export type BrandViewMode = "profile" | "library" | "discover" | "users";

export type BrandMarkProps = {
  className?: string;
  /** Escala óptica: `shell` (header 36px libre), `badge` (Ajustes 36px) o `hero` (Login 72px). */
  variant?: "shell" | "badge" | "hero";
  /** Vista activa: pliega las facetas poligonales en otra figura geométrica con física spring. */
  view?: BrandViewMode;
  /** Si existe Juego Principal activo: enciende el núcleo Ember (si es `false`, queda en latencia fría). */
  hasMain?: boolean;
  /** Si existe Juego Secundario activo: materializa el cristal satélite en Ice Teal. */
  hasSecondary?: boolean;
  /** Baliza sonar poligonal durante espera de autenticación o carga inicial. */
  beacon?: boolean;
  /** Ensamblaje de pliegue origami en frío al montar (`AuthScreen` y `SettingsDialog`). */
  boot?: boolean;
  /** Escucha pulsos globales (`supernova`, `lock-ember`, `lock-teal`, `oracle`, `veto`). */
  reactive?: boolean;
};

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

/**
 * Emblema vivo de SL2.0 — «La Reliquia Origami»:
 * Tres facetas poligonales translúcidas (Cobalt + Ice Teal + arista prismática) flotando
 * completamente desnudas sobre el lienzo (sin burbuja ni caja contenedora), que se pliegan en
 * distintas figuras geométricas según la pestaña activa alrededor de un rombo Ember en gravedad cero.
 */
export function BrandMark({
  className,
  variant = "shell",
  view,
  hasMain = true,
  hasSecondary = false,
  beacon = false,
  boot = false,
  reactive = true,
}: BrandMarkProps) {
  const uid = useId().replace(/:/g, "");
  const stageRef = useRef<HTMLDivElement>(null);
  const globalPulse = useBrandPulse();
  const lastPulseIdRef = useRef<number>(globalPulse?.id ?? 0);
  const prevViewRef = useRef<BrandViewMode | undefined>(view);

  const [activePulse, setActivePulse] = useState<BrandPulseKind | undefined>(undefined);
  const [pulseNonce, setPulseNonce] = useState(0);
  const [sheen, setSheen] = useState(false);

  useEffect(() => {
    if (!reactive || !globalPulse) return;
    if (globalPulse.id <= lastPulseIdRef.current) return;
    lastPulseIdRef.current = globalPulse.id;

    setActivePulse(globalPulse.kind);
    setPulseNonce((n) => n + 1);
    setSheen(true);
    const timer = window.setTimeout(() => {
      setActivePulse(undefined);
      setSheen(false);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [globalPulse, reactive]);

  useEffect(() => {
    if (prevViewRef.current === undefined || prevViewRef.current === view) {
      prevViewRef.current = view;
      return;
    }
    prevViewRef.current = view;
    setSheen(true);
    const timer = window.setTimeout(() => setSheen(false), 540);
    return () => window.clearTimeout(timer);
  }, [view]);

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const el = stageRef.current;
      if (!el || prefersReducedMotion()) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      const tiltMax = variant === "hero" ? 16 : 14;
      const shiftMax = variant === "hero" ? 3.2 : 2.2;

      el.setAttribute("data-tracking", "true");
      el.style.setProperty("--brand-rx", `${(-ny * tiltMax).toFixed(2)}deg`);
      el.style.setProperty("--brand-ry", `${(nx * (tiltMax + 2)).toFixed(2)}deg`);
      el.style.setProperty("--brand-px", `${(nx * shiftMax).toFixed(2)}px`);
      el.style.setProperty("--brand-py", `${(ny * shiftMax).toFixed(2)}px`);
    },
    [variant],
  );

  const handlePointerLeave = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    el.removeAttribute("data-tracking");
    el.style.setProperty("--brand-rx", "0deg");
    el.style.setProperty("--brand-ry", "0deg");
    el.style.setProperty("--brand-px", "0px");
    el.style.setProperty("--brand-py", "0px");
  }, []);

  const wingCobaltGrad = `ori-cobalt-${uid}`;
  const wingTealGrad = `ori-teal-${uid}`;
  const coreHaloGrad = `ori-halo-${uid}`;

  return (
    <div
      ref={stageRef}
      aria-hidden="true"
      data-variant={variant}
      data-view={view}
      data-has-main={String(hasMain)}
      data-has-secondary={String(hasSecondary)}
      data-beacon={beacon ? "true" : undefined}
      data-boot={boot ? "true" : undefined}
      data-sheen={sheen ? "true" : undefined}
      data-pulse={activePulse}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn(
        "brand-stage relative inline-flex size-9 shrink-0 items-center justify-center overflow-visible select-none",
        className,
      )}
    >
      <svg viewBox="0 0 40 40" fill="none" className="brand-glyph size-full overflow-visible">
        <defs>
          <linearGradient id={wingCobaltGrad} x1="4" y1="5" x2="29" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--origami-cobalt-top)" />
            <stop offset="100%" stopColor="var(--origami-cobalt-bot)" />
          </linearGradient>
          <linearGradient id={wingTealGrad} x1="36" y1="10" x2="12" y2="35" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--origami-teal-top)" />
            <stop offset="100%" stopColor="var(--origami-teal-bot)" />
          </linearGradient>
          <radialGradient id={coreHaloGrad} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--origami-core-center)" stopOpacity="0.95" />
            <stop
              offset="48%"
              stopColor={hasMain ? "var(--ember)" : "var(--primary-text)"}
              stopOpacity={hasMain ? "0.52" : "0.35"}
            />
            <stop offset="100%" stopColor="var(--ember)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ondas poligonales de baliza sonar durante Login (sin bordes cuadrados) */}
        <polygon
          points="20,3 37,20 20,37 3,20"
          stroke="var(--primary-text)"
          strokeOpacity="0.55"
          strokeWidth="1.2"
          className="origami-sonar-poly origami-sonar-a"
        />
        <polygon
          points="20,3 37,20 20,37 3,20"
          stroke="var(--ember)"
          strokeOpacity="0.5"
          strokeWidth="1.2"
          className="origami-sonar-poly origami-sonar-b"
        />

        {/* Ondas de choque romboidales libres al completar juego o fijar slot */}
        <polygon
          key={`poly-a-${pulseNonce}`}
          points="20,4 36,20 20,36 4,20"
          stroke="var(--brand-pulse-color)"
          strokeWidth="1.6"
          className="origami-shockwave-poly origami-shock-a"
        />
        <polygon
          key={`poly-b-${pulseNonce}`}
          points="20,4 36,20 20,36 4,20"
          stroke="var(--brand-pulse-color)"
          strokeWidth="1.2"
          className="origami-shockwave-poly origami-shock-b"
        />

        {/* Faceta Origami A — Ala Cobalt superior-izquierda */}
        <g className="origami-wing-a">
          <path
            d="M20 3.5L31.5 14.8L14.8 24.2L5.2 14.8Z"
            fill={`url(#${wingCobaltGrad})`}
            stroke="var(--origami-cobalt-stroke)"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path
            d="M20 5.6L9.2 14.8L15.4 21.2"
            stroke="var(--glass-highlight)"
            strokeWidth="0.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.7"
          />
        </g>

        {/* Faceta Origami B — Ala Ice Teal / Cobalt inferior-derecha */}
        <g className="origami-wing-b">
          <path
            d="M25.2 15.8L34.8 25.2L20 36.5L8.5 25.2Z"
            fill={`url(#${wingTealGrad})`}
            stroke="var(--origami-teal-stroke)"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path
            d="M30.8 25.2L20 34.2L13.2 25.2"
            stroke="var(--glass-highlight)"
            strokeWidth="0.85"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.55"
          />
        </g>

        {/* Arista prismática cruzada (geometría sagrada interna) */}
        <g className="origami-crown">
          <path
            d="M20 6.8L29.4 20L20 33.2L10.6 20Z"
            stroke="var(--origami-crown-stroke)"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
        </g>

        {/* Cristal satélite Ice Teal (Juego Secundario activo o resonancia en Usuarios) */}
        <g className="origami-mote">
          <g className="origami-mote-float">
            <path
              d="M33.2 4.4L35.6 7L33.2 9.6L30.8 7Z"
              fill="var(--teal-text)"
              stroke="var(--origami-core-center)"
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
          </g>
        </g>

        {/* Corazón adiamantado Ember flotando en gravedad cero */}
        <g className="origami-core">
          <g className="origami-core-float">
            <circle cx="20" cy="20" r="8.8" fill={`url(#${coreHaloGrad})`} className="origami-core-halo" />
            <path
              d="M20 14.3L24.5 20L20 25.7L15.5 20Z"
              fill="var(--origami-core-center)"
              stroke={hasMain ? "var(--ember)" : "var(--primary-text)"}
              strokeWidth="1.55"
              strokeLinejoin="round"
            />
            <path d="M20 16.5L22.4 20L20 23.5L17.6 20Z" fill="#FFFFFF" fillOpacity="0.9" />
          </g>
        </g>
      </svg>
    </div>
  );
}

/**
 * Wordmark limpio `SL2.0` flotando directo sobre el lienzo (`SL` en `foreground` + `2.0` sutil `tabular-nums`),
 * exactamente como en el simulador de Reliquia Origami.
 */
export function BrandWordmark({
  size = "shell",
  className,
}: {
  view?: BrandViewMode;
  hasMain?: boolean;
  hasSecondary?: boolean;
  size?: "shell" | "hero";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "brand-lockup inline-flex items-baseline select-none",
        size === "hero" ? "type-display" : "type-heading",
        className,
      )}
    >
      <span className="sr-only">SL2.0</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        <span className="font-semibold tracking-[-0.025em] text-foreground">SL</span>
        <span
          className={cn(
            "brand-lockup-version font-normal tabular-nums tracking-[-0.015em]",
            size === "hero" ? "text-foreground/85" : "text-muted-foreground",
          )}
        >
          2.0
        </span>
      </span>
    </span>
  );
}

/**
 * Marca flotando 100 % desnuda sobre el lienzo (sin burbuja ni caja), clavada en la altura
 * exacta de `40px` (`h-10`) de la fila superior para convivir en equilibrio con la isla central.
 */
export function BrandLockup({
  view,
  hasMain = false,
  hasSecondary = false,
  onActivate,
  className,
}: {
  view: BrandViewMode;
  hasMain?: boolean;
  hasSecondary?: boolean;
  onActivate?: () => void;
  className?: string;
}) {
  const handleClick = () => {
    emitBrandPulse(view === "discover" ? "oracle" : hasMain ? "supernova" : "lock-ember");
    onActivate?.();
  };

  return (
    <div
      onClick={handleClick}
      title="SL2.0 · Ir a Perfil (Ctrl+1)"
      className={cn(
        "brand-lockup group/brand inline-flex h-10 cursor-pointer items-center gap-2.5 select-none transition-transform duration-160 ease-out active:scale-[0.97]",
        className,
      )}
    >
      <BrandMark
        variant="shell"
        view={view}
        hasMain={hasMain}
        hasSecondary={hasSecondary}
        className="size-9"
      />
      <BrandWordmark
        view={view}
        hasMain={hasMain}
        hasSecondary={hasSecondary}
        size="shell"
        className="hidden sm:inline-flex"
      />
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { invoke } from "@tauri-apps/api/core";
import { Award, Send, Sparkles, Star, ThumbsDown, ThumbsUp, Trophy, Users, XIcon } from "lucide-react";
import { cn } from "cn";
import { FinishedDateField, PillRadio } from "@/components/finished-date-field";
import { HeroBannerArtwork, PosterArtwork } from "@/components/library/game-artwork";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { track } from "@/Discover";
import { useSpatialTilt } from "@/hooks/use-spatial-tilt";
import { type ForgeHumHandle, playSealImpact, playStarChime, startForgeHum } from "@/lib/ceremony-audio";
import { type Game, hours, num } from "@/lib/games";
import { type FinishedWhen, hasRun, type Pick, type Playthrough, progressOf, resolveFinished, shortDay } from "@/lib/picks";
import { steamPosterUrl } from "@/lib/steam-art";

/** Lo más largo que acepta el servidor (`MAX_REVIEW` en server/src/index.ts). */
export const MAX_REVIEW = 2000;

/** El formulario no cabe en ventanas chicas: ahí hace scroll. En las demás no, porque recortaría el halo del Monolito. */
export const RATE_SCROLL =
  "[@media(max-height:760px),(max-width:767px)]:max-h-dvh [@media(max-height:760px),(max-width:767px)]:overflow-x-hidden [@media(max-height:760px),(max-width:767px)]:overflow-y-auto";

/** Duración manteniendo pulsado para cargar el filamento perimetral completo alrededor del Monolito. */
export const HOLD_CONSECRATE_MS = 520;
/** Umbral que distingue un clic/toque directo (< 210ms) de una carga mantenida que el usuario decidió soltar a medias. */
const QUICK_TAP_THRESHOLD_MS = 210;

export type ResonanceTier = "cold" | "warm" | "masterpiece";

export type ConsecratedSnapshot = {
  game: Game;
  rating: number;
  review: string | null;
  steam: boolean;
  replayable: boolean;
  playedMinutes: number;
  goalHours: number;
  runNumber: number;
};

const CONSECRATION_MOTES: readonly {
  left: string;
  bottom: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  peak: number;
}[] = [
  { left: "14%", bottom: "12%", size: 3.5, dur: "5.2s", delay: "0s", drift: "14px", peak: 0.72 },
  { left: "32%", bottom: "8%", size: 2.5, dur: "6.4s", delay: "-1.6s", drift: "-12px", peak: 0.56 },
  { left: "54%", bottom: "16%", size: 4, dur: "5.6s", delay: "-2.9s", drift: "16px", peak: 0.76 },
  { left: "74%", bottom: "10%", size: 3, dur: "6.8s", delay: "-0.8s", drift: "-14px", peak: 0.6 },
  { left: "88%", bottom: "18%", size: 3.5, dur: "5.0s", delay: "-2.2s", drift: "10px", peak: 0.64 },
];

const ROMAN_RUNS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"] as const;

export function formatRunRoman(n: number) {
  return ROMAN_RUNS[n - 1] ?? `#${n}`;
}

export function resonanceOf(rating: number): ResonanceTier {
  if (rating >= 4.5) return "masterpiece";
  if (rating >= 3) return "warm";
  return "cold";
}

const RATING_EPITHETS: Record<number, string> = {
  0.5: "Olvidable",
  1: "Áspero",
  1.5: "Desigual",
  2: "Pasable",
  2.5: "Cumplió",
  3: "Buen viaje",
  3.5: "Sólido",
  4: "Gran juego",
  4.5: "Memorable",
  5: "Obra maestra",
};

export function ratingEpithet(rating: number): string {
  return RATING_EPITHETS[rating] ?? "";
}

const stars = (v: number) => `${num(v)} ${v === 1 ? "estrella" : "estrellas"}`;

/**
 * Cinco estrellas con medias:
 * - Con `onChange` se elige de 1 a 5 (cada mitad es un radio nativo accesible con Tab y flechas).
 * - Con `thermodynamic`, la temperatura cromática evoluciona en vivo de Cobalt sobrio (1–2.5★) a Ember Gold (3–4★)
 *   y resplandor de Obra Maestra (4.5–5★), emitiendo micro-armónicos cristalinos y notificando `onPreviewChange`.
 */
export function StarRating({
  value,
  onChange,
  onPreviewChange,
  thermodynamic = false,
  interactiveSound = false,
  starClassName = "size-3.5",
}: {
  value: number;
  onChange?: (value: number) => void;
  onPreviewChange?: (preview: number | undefined) => void;
  thermodynamic?: boolean;
  interactiveSound?: boolean;
  starClassName?: string;
}) {
  const name = useId();
  const [hover, setHover] = useState<number>();
  const [poppedStar, setPoppedStar] = useState<number>(0);
  const shown = hover ?? value;
  const tier = resonanceOf(shown);

  const activeFillClass = !thermodynamic
    ? "text-ember-text"
    : shown === 0
      ? "text-muted-foreground/45"
      : tier === "cold"
        ? "text-primary-text"
        : tier === "masterpiece"
          ? "text-ember-text drop-shadow-[0_0_8px_oklch(0.785_0.162_72/0.55)]"
          : "text-ember-text";

  return (
    <span
      role={onChange ? "radiogroup" : "img"}
      aria-label={onChange ? "Calificación" : `${stars(value)} de 5`}
      onPointerLeave={() => {
        setHover(undefined);
        onPreviewChange?.(undefined);
      }}
      className="inline-flex shrink-0 items-center gap-1 rounded-lg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/65"
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={cn(
            "relative transition-transform duration-160 ease-[var(--ease-spring)]",
            onChange && hover != null && hover >= i - 0.5 && "scale-108",
            poppedStar === i && "star-node-pop",
            starClassName,
          )}
        >
          <Star aria-hidden="true" className="size-full text-muted-foreground/38" />
          {shown >= i - 0.5 && (
            <Star
              aria-hidden="true"
              className={cn("absolute inset-0 size-full fill-current transition-colors duration-200", activeFillClass)}
              style={shown < i ? { clipPath: "inset(0 50% 0 0)" } : undefined}
            />
          )}
          {onChange &&
            [i - 0.5, i].map((v) => (
              <label
                key={v}
                onPointerEnter={() => {
                  setHover(v);
                  onPreviewChange?.(v);
                  if (interactiveSound) playStarChime(v, false);
                }}
                className={cn("absolute inset-y-0 w-1/2 cursor-pointer", v === i ? "right-0" : "left-0")}
              >
                <input
                  type="radio"
                  name={name}
                  value={v}
                  checked={value === v}
                  onChange={() => {
                    onChange(v);
                    setPoppedStar(Math.ceil(v));
                    if (interactiveSound) playStarChime(v, true);
                  }}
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

/** Cada vez que terminó el juego, de la más nueva a la más vieja: cuándo, cuánto jugó, si cumplió su meta y qué le pareció. */
export function PlaythroughList({ history }: { history: Playthrough[] }) {
  return (
    <ol aria-label="Veces terminado" className="flex flex-col gap-2">
      {history
        .map((t, i) => ({ t, n: i + 1 }))
        .reverse()
        .map(({ t, n }) => (
          <li key={n} className="flex flex-col gap-0.5 border-l-2 border-ember/40 pl-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 type-caption text-muted-foreground tabular-nums">
              <span>
                {n === 1 ? "Primera vez" : `Vuelta ${n}`} · {t.undated ? "Sin fecha" : shortDay(t.finished_at)}
                {t.played != null && ` · ${hours(t.played)}`}
                {t.goal_hours != null && ` de ${num(t.goal_hours)} h`}
                {t.played != null &&
                  t.goal_hours != null &&
                  (t.played >= t.goal_hours * 60 ? " · Meta cumplida" : " · Meta sin cumplir")}
              </span>
              <StarRating value={t.rating} />
            </div>
            {t.review && (
              <p className="type-caption break-words whitespace-pre-line text-muted-foreground">{t.review}</p>
            )}
          </li>
        ))}
    </ol>
  );
}

/** «Volvería a jugarlo» al terminar un juego: si está encendido, puede volver a salir en Descubrir. */
export function ReplayableSwitch({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-card/55 px-3.5 py-2.5 transition-colors duration-140 hover:border-border-strong">
      <div>
        <p className="type-label text-foreground">Volvería a jugarlo</p>
        <p className="type-caption text-muted-foreground">Puede volver a salir en Descubrir aunque ya lo terminaste.</p>
      </div>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-4xl border border-border bg-muted transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-ring/65",
          checked && "border-ember/40 bg-ember",
        )}
      >
        <span
          className={cn(
            "pointer-events-none block size-3.5 rounded-4xl bg-background shadow-xs transition-transform duration-220 ease-[var(--ease-spring)]",
            checked ? "translate-x-4.5" : "translate-x-0.5",
          )}
        />
      </span>
    </label>
  );
}

/**
 * Lo califica (cierra su vuelta, si está en una) y, si cambió respecto a `pick`, guarda «volvería a jugarlo». Devuelve los elegidos.
 * shortcut: son dos escrituras y no una transacción; si falla la segunda, queda terminado sin la marca y el error se ve.
 */
export async function rateGame(
  game: Game,
  pick: Pick | undefined,
  rating: number,
  review: string | null,
  finished: NonNullable<ReturnType<typeof resolveFinished>>,
  steam: boolean,
  replayable: boolean,
) {
  const { appid, playtime } = game;
  const picks = await invoke<Pick[] | null>("rate_game", { appid, verdict: { rating, review, ...finished }, steam, playtime });
  if (!picks || replayable === Boolean(pick?.replayable)) return picks;
  return invoke<Pick[] | null>("set_replayable", { appid, replayable });
}

/** El título y la explicación al calificar: los de cerrar la vuelta, si está en una. */
export function rateCopy(game: Game, pick: Pick | undefined) {
  if (!hasRun(pick)) {
    return {
      title: `¿Qué te pareció ${game.name}?`,
      description: "Califícalo para marcarlo como terminado.",
    };
  }
  const { minutes, goalHours } = progressOf(game, pick, 0);
  return {
    title: `¿Qué tal esta vuelta de ${game.name}?`,
    description: `Jugaste ${hours(minutes)} de tu meta de ${num(goalHours)} h. Califícala para cerrar la vuelta; tus reseñas anteriores se conservan.`,
  };
}

/** Steam sólo guarda una reseña por juego. */
export const STEAM_REPLACES = "Ya publicaste una reseña de este juego en Steam: si publicas ésta, la reemplazará allá.";

/**
 * Filamento SVG de oro líquido que recorre el perímetro del Monolito 2:3 en vivo durante «Hold-to-Seal».
 */
export function MonolithPerimeterFilament({
  chargePct,
  roundedClass = "rounded-2xl",
}: {
  chargePct: number;
  roundedClass?: string;
}) {
  if (chargePct <= 0) return null;
  const clamped = Math.max(0, Math.min(100, chargePct));
  return (
    <svg
      aria-hidden="true"
      className={cn("pointer-events-none absolute -inset-1.5 z-30 h-[calc(100%+12px)] w-[calc(100%+12px)]", roundedClass)}
      fill="none"
    >
      <rect
        x="2"
        y="2"
        width="calc(100% - 4px)"
        height="calc(100% - 4px)"
        rx="17"
        pathLength={100}
        stroke="var(--ember)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="100"
        strokeDashoffset={100 - clamped}
        style={{
          filter: "drop-shadow(0 0 8px var(--ember))",
        }}
      />
    </svg>
  );
}

/**
 * Ondas de choque prismáticas + barrido doble de luz dorada al estampar el sello sobre el Monolito.
 */
export function MonolithSealBurst({
  burstKey,
  roundedClass = "rounded-2xl",
}: {
  burstKey: number;
  roundedClass?: string;
}) {
  if (burstKey <= 0) return null;
  return (
    <>
      <div
        key={`shock-a-${burstKey}`}
        aria-hidden="true"
        className={cn("consecration-shockwave pointer-events-none absolute inset-0 z-30", roundedClass)}
      />
      <div
        key={`shock-b-${burstKey}`}
        aria-hidden="true"
        className={cn("consecration-shockwave-delayed pointer-events-none absolute inset-0 z-30", roundedClass)}
      />
      <div
        key={`foil- wrapper-${burstKey}`}
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-0 z-20 overflow-hidden", roundedClass)}
      >
        <div className="consecration-foil-burst absolute inset-y-0 -left-12 w-24" />
      </div>
    </>
  );
}

/**
 * Sistema óptico Edición Foil de 3 capas (Obras Maestras ≥ 4.5 ★):
 * Renderiza como Fragment directo sobre el contenedor de `PosterArtwork` (sin div intermedio con `opacity < 1`,
 * para que `mix-blend-mode: color-dodge` y `plus-lighter` se mezclen siempre directo contra la portada).
 */
export function MonolithFoilLayers({
  active,
  showIdleSilk = true,
  showBezel = true,
  roundedClass = "rounded-2xl",
}: {
  active: boolean;
  showIdleSilk?: boolean;
  showBezel?: boolean;
  roundedClass?: string;
}) {
  const foilStyle = { "--foil-active": active ? 1 : 0 } as CSSProperties;
  return (
    <>
      <div aria-hidden="true" style={foilStyle} className="monolith-foil-caustics" />
      <div aria-hidden="true" style={foilStyle} className="monolith-foil-etch" />
      {showIdleSilk && active && <div aria-hidden="true" className="monolith-foil-idle-silk" />}
      {showBezel && (
        <div
          aria-hidden="true"
          className={cn(
            "monolith-foil-bezel transition-opacity duration-400 ease-out",
            roundedClass,
            active ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </>
  );
}

/**
 * Cartucho / Lacre Geométrico Ember que queda estampado sobre la portada tras consagrar el juego.
 */
export function MonolithCartoucheStamp({
  rating,
  playedMinutes,
  runNumber = 1,
  compact = false,
}: {
  rating: number;
  playedMinutes: number;
  runNumber?: number;
  compact?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "consecration-cartouche-stamp pointer-events-none absolute inset-x-2.5 bottom-2.5 z-20 flex items-center justify-between gap-1.5 rounded-xl border border-ember/55 px-2.5 py-1.5 whitespace-nowrap backdrop-blur-md",
        "bg-[linear-gradient(135deg,oklch(0.16_0.024_65/0.90),oklch(0.12_0.018_250/0.92))] text-poster-fg [box-shadow:inset_0_1px_0_oklch(0.96_0.08_75/0.35),0_8px_22px_rgb(2_6_12/0.52)]",
        compact && "inset-x-2 bottom-2 px-2 py-1",
      )}
    >
      <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-ember tabular-nums">
        <Trophy className="size-3.5 shrink-0" />
        <span className="type-caption text-poster-fg">★ {num(rating)}</span>
      </span>
      <span className="truncate font-mono text-[10px] tracking-wider text-poster-fg-muted uppercase tabular-nums">
        {playedMinutes > 0 ? hours(playedMinutes) : "Terminado"}
        {runNumber > 1 ? ` · ${formatRunRoman(runNumber)}` : ""}
      </span>
    </div>
  );
}

/**
 * Botón táctil dual «Consagrar y terminar»:
 * - Mantener pulsado (520ms): carga en vivo el filamento de oro líquido alrededor del Monolito 2:3 con resonancia acústica
 *   y sella en el pico exacto. Si el usuario suelta a mitad de forja (210–519ms), se enfría sin guardar por accidente.
 * - Clic rápido (< 210ms) o teclado (`Enter` / `Espacio` / `Ctrl+Enter`): dispara el impacto del sello al instante.
 */
export function HoldToConsecrateButton({
  disabled,
  rating,
  size = "default",
  onChargeChange,
  onCommit,
}: {
  disabled?: boolean;
  rating: number;
  size?: "sm" | "default" | "lg";
  onChargeChange?: (chargePct: number, charging: boolean) => void;
  onCommit: () => void;
}) {
  const [holding, setHolding] = useState(false);
  const [fillPct, setFillPct] = useState(0);
  const [abortedHint, setAbortedHint] = useState(false);

  const rafRef = useRef(0);
  const startRef = useRef(0);
  const activeHoldRef = useRef(false);
  const handledPointerRef = useRef(false);
  const humRef = useRef<ForgeHumHandle | null>(null);
  const hintTimerRef = useRef<number | undefined>(undefined);

  const resetVisuals = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    activeHoldRef.current = false;
    setHolding(false);
    setFillPct(0);
    onChargeChange?.(0, false);
  }, [onChargeChange]);

  const cancelHold = useCallback(
    (showHint: boolean) => {
      if (!activeHoldRef.current) return;
      humRef.current?.stop(false);
      humRef.current = null;
      resetVisuals();
      if (showHint) {
        setAbortedHint(true);
        window.clearTimeout(hintTimerRef.current);
        hintTimerRef.current = window.setTimeout(() => setAbortedHint(false), 1800);
      }
    },
    [resetVisuals],
  );

  const completeHold = useCallback(() => {
    humRef.current?.stop(true, rating || 4);
    humRef.current = null;
    resetVisuals();
    onCommit();
  }, [onCommit, rating, resetVisuals]);

  const startHold = useCallback(() => {
    if (disabled || activeHoldRef.current) return;
    window.clearTimeout(hintTimerRef.current);
    setAbortedHint(false);
    activeHoldRef.current = true;
    startRef.current = performance.now();
    setHolding(true);
    humRef.current = startForgeHum();
    onChargeChange?.(4, true);

    const tick = (now: number) => {
      if (!activeHoldRef.current) return;
      const p = Math.min(1, (now - startRef.current) / HOLD_CONSECRATE_MS);
      const pct = p * 100;
      setFillPct(pct);
      humRef.current?.update(p);
      onChargeChange?.(pct, true);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        handledPointerRef.current = true;
        completeHold();
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [completeHold, disabled, onChargeChange]);

  const finishPointer = useCallback(() => {
    if (!activeHoldRef.current) return;
    const elapsed = performance.now() - startRef.current;
    handledPointerRef.current = true;
    if (elapsed < QUICK_TAP_THRESHOLD_MS || elapsed >= HOLD_CONSECRATE_MS) {
      completeHold();
    } else {
      cancelHold(true);
    }
  }, [cancelHold, completeHold]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(hintTimerRef.current);
      humRef.current?.stop(false);
    },
    [],
  );

  return (
    <Button
      type="button"
      variant="ember"
      size={size}
      disabled={disabled}
      aria-label="Consagrar y terminar"
      onPointerDown={(e: ReactPointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0 || disabled) return;
        handledPointerRef.current = false;
        startHold();
      }}
      onPointerUp={() => finishPointer()}
      onPointerLeave={() => {
        if (activeHoldRef.current) cancelHold(false);
      }}
      onPointerCancel={() => cancelHold(false)}
      onClick={() => {
        if (disabled) return;
        if (handledPointerRef.current) {
          handledPointerRef.current = false;
          return;
        }
        playSealImpact(rating || 4);
        onCommit();
      }}
      className="relative overflow-hidden"
    >
      {fillPct > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 bg-glass-highlight/35"
          style={{ width: `${fillPct.toFixed(1)}%` }}
        />
      )}
      <Trophy data-icon="inline-start" className="relative z-[1]" />
      <span className="relative z-[1]">
        {holding ? "Forjando sello…" : abortedHint ? "Mantén 0.5s o pulsa" : "Consagrar y terminar"}
      </span>
    </Button>
  );
}

function contextualReviewPlaceholder(game: Game, pick: Pick | undefined, completedHours: number) {
  const { minutes, goalHours } = progressOf(game, pick, completedHours);
  const targetMinutes = goalHours * 60;
  if (hasRun(pick)) {
    return "¿Qué descubriste en esta vuelta? ¿Qué cambió respecto a la anterior?";
  }
  if (targetMinutes > 0 && minutes >= targetMinutes * 1.5) {
    return "Superaste tu meta con creces. ¿Qué te atrapó durante tantas horas?";
  }
  return "¿Qué momento, atmósfera o sensación recordarás de este viaje?";
}

/**
 * Núcleo compartido del Veredicto Vivo:
 * Constelación Termodinámica de Estrellas + Pliego Editorial en Cristal + Despacho a Steam + Hold-to-Seal.
 */
export function ConsecrationVerdictDeck({
  game,
  pick: current,
  completedHours = 10,
  compact = false,
  asDialog = false,
  onCancel,
  onRated,
  onConsecrated,
  onResonanceChange,
  onChargeChange,
}: {
  game: Game;
  pick?: Pick;
  completedHours?: number;
  compact?: boolean;
  asDialog?: boolean;
  onCancel: () => void;
  onRated: (picks: Pick[] | null) => void;
  onConsecrated?: (snapshot: ConsecratedSnapshot) => void;
  onResonanceChange?: (tier: ResonanceTier, effectiveRating: number) => void;
  onChargeChange?: (chargePct: number, charging: boolean) => void;
}) {
  // Conserva `pick` tal como estaba al iniciar el ritual para que la copia no mute durante el cierre.
  const [pick] = useState(current);
  const [rating, setRating] = useState(0);
  const [previewRating, setPreviewRating] = useState<number>();
  const [replayable, setReplayable] = useState(Boolean(pick?.replayable));
  const [review, setReview] = useState("");
  // Fuera de los espacios casi siempre es un ajuste de la biblioteca: no se inventa la fecha.
  const [when, setWhen] = useState<FinishedWhen>({
    when: pick?.status === "main" || pick?.status === "secondary" ? "today" : "unknown",
    day: "",
  });
  const [recommended, setRecommended] = useState<boolean>();
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const reviewId = useId();
  const thumbsId = useId();
  const copy = rateCopy(game, pick);
  const text = review.trim();
  const dated = resolveFinished(when) !== null;
  const shownRating = previewRating ?? rating;
  const epithet = ratingEpithet(shownRating);
  const tier = resonanceOf(shownRating);
  const { minutes: playedMinutes, goalHours } = progressOf(game, pick, completedHours);
  const runNumber = (pick?.history?.length ?? 0) + 1;

  useEffect(() => {
    onResonanceChange?.(tier, shownRating);
  }, [onResonanceChange, shownRating, tier]);

  async function save(steam: boolean) {
    const finished = resolveFinished(when);
    if (!rating || !finished || busy) return;
    setError(undefined);
    setBusy(true);
    try {
      if (steam && !published) {
        await invoke("publish_steam_review", { appid: game.appid, review: text, rating, recommended });
        setPublished(true);
      }
      const nextPicks = await rateGame(game, pick, rating, text || null, finished, steam, replayable);
      track("complete", game.appid);
      onRated(nextPicks);
      onConsecrated?.({
        game,
        rating,
        review: text || null,
        steam,
        replayable,
        playedMinutes,
        goalHours,
        runNumber,
      });
    } catch (e) {
      setError(String(e));
      // Sólo al fallar: tras guardar sigue ocupado mientras se cierra, para no sumar otra vuelta con un segundo clic.
      setBusy(false);
    }
  }

  function handleFormKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && rating > 0 && dated && !busy) {
      e.preventDefault();
      playSealImpact(rating);
      void save(false);
    }
  }

  return (
    <div onKeyDown={handleFormKeyDown} className="flex flex-col gap-3.5">
      {/* Cabecera de la Cámara + Constelación Termodinámica */}
      <div className="flex flex-col gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "type-eyebrow transition-colors duration-200",
                shownRating > 0 && tier === "cold" ? "text-primary-text" : "text-ember-text",
              )}
            >
              {runNumber > 1 ? `Juego terminado · Vuelta ${formatRunRoman(runNumber)}` : "Juego terminado"}
            </span>
            {shownRating >= 4.5 && (
              <Badge variant="ember">
                <Sparkles data-icon="inline-start" />
                Edición Foil
              </Badge>
            )}
          </div>
          {asDialog ? (
            <>
              <DialogTitle className={cn("pr-6 break-words text-foreground", compact ? "type-heading" : "type-title")}>
                {copy.title}
              </DialogTitle>
              <DialogDescription className="type-caption text-muted-foreground tabular-nums">
                {copy.description}
              </DialogDescription>
            </>
          ) : (
            <>
              <h3 className={cn("pr-6 break-words text-foreground", compact ? "type-heading" : "type-title")}>
                {copy.title}
              </h3>
              <p className="type-caption text-muted-foreground tabular-nums">{copy.description}</p>
            </>
          )}
        </div>

        {/* Barra de Resonancia Crítica */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors duration-220",
            shownRating === 0
              ? "border-border bg-card/65"
              : tier === "cold"
                ? "border-primary/30 bg-primary/8"
                : tier === "masterpiece"
                  ? "border-ember/45 bg-ember-soft"
                  : "border-ember/30 bg-ember-soft/65",
          )}
        >
          <StarRating
            value={rating}
            onChange={setRating}
            onPreviewChange={setPreviewRating}
            thermodynamic
            interactiveSound
            starClassName={compact ? "size-6" : "size-7"}
          />

          <div className="flex items-center gap-2 tabular-nums">
            {epithet && (
              <span
                className={cn(
                  "rounded-4xl px-2.5 py-0.5 type-caption font-medium transition-colors duration-200",
                  tier === "cold"
                    ? "bg-secondary text-primary-text"
                    : "border border-ember/30 bg-background/65 text-ember-text",
                )}
              >
                {epithet}
              </span>
            )}
            <span className="type-label text-muted-foreground">
              {shownRating ? `${num(shownRating)} / 5` : "Elige de 0.5 a 5"}
            </span>
          </div>
        </div>
      </div>

      <FinishedDateField value={when} onChange={setWhen} lastPlayed={game.last_played} />

      {/* Pliego Editorial en Cristal */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={reviewId} className="type-label text-foreground">
            Reseña <span className="text-muted-foreground">(opcional)</span>
          </label>
          {review.length > 0 && (
            <span className="type-caption text-subtle-foreground tabular-nums">
              {num(review.length)} / {num(MAX_REVIEW)}
            </span>
          )}
        </div>
        <div className="relative">
          <textarea
            id={reviewId}
            value={review}
            maxLength={MAX_REVIEW}
            rows={compact ? 2 : 3}
            onChange={(e) => setReview(e.target.value)}
            placeholder={contextualReviewPlaceholder(game, pick, completedHours)}
            className="w-full resize-none rounded-xl border border-input bg-background/65 px-3.5 py-2.5 type-body text-foreground outline-none transition-colors placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
          />
        </div>
      </div>

      {/* Despacho a Steam (sólo juegos propios) o aviso discreto de préstamo familiar */}
      {game.owned ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card/55 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id={thumbsId} className="type-label text-foreground">
              Despacho a Steam
            </span>
            <div role="radiogroup" aria-labelledby={thumbsId} className="flex flex-wrap gap-1.5">
              {(
                [
                  [true, "Lo recomiendo", ThumbsUp],
                  [false, "No lo recomiendo", ThumbsDown],
                ] as const
              ).map(([value, label, Icon]) => (
                <PillRadio key={label} name={thumbsId} checked={recommended === value} onSelect={() => setRecommended(value)}>
                  <Icon className="size-3.5" aria-hidden="true" />
                  {label}
                </PillRadio>
              ))}
            </div>
          </div>
          <p className="type-caption text-muted-foreground">
            Para publicarla también en Steam escribe tu reseña y elige un veredicto.{pick?.steam && ` ${STEAM_REPLACES}`}
          </p>
        </div>
      ) : (
        <p className="inline-flex items-center gap-1.5 type-caption text-muted-foreground">
          <Users className="size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
          <span>Es de tu familia: se consagrará en SL2.0 (Steam sólo admite reseñas de tu cuenta).</span>
        </p>
      )}

      <ReplayableSwitch checked={replayable} onChange={setReplayable} />

      {error && (
        <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
          {error}
        </p>
      )}

      {/* Acciones del Ritual — Un único CTA sólido Ember */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        <Button variant="outline" size={compact ? "sm" : "default"} disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        {game.owned && (
          <Button
            variant="secondary"
            size={compact ? "sm" : "default"}
            disabled={!rating || !dated || !text || recommended === undefined || busy}
            onClick={() => {
              playSealImpact(rating);
              void save(true);
            }}
          >
            <Send data-icon="inline-start" />
            Publicar en Steam
          </Button>
        )}
        <HoldToConsecrateButton
          size={compact ? "sm" : "default"}
          disabled={!rating || !dated || busy}
          rating={rating}
          onChargeChange={onChargeChange}
          onCommit={() => void save(false)}
        />
      </div>
    </div>
  );
}

/**
 * Escenario compartido de dos cuerpos (Monolito 2:3 3D con refracción Foil + Prisma Liquid Glass)
 * reutilizable tanto en modo in-situ (Eclipse en Descubrir) como dentro del diálogo de cierre por relevo.
 */
export function ConsecrationChamber({
  game,
  pick,
  completedHours = 10,
  asDialog = false,
  onCancel,
  onRated,
  onConsecrated,
}: {
  game: Game;
  pick?: Pick;
  completedHours?: number;
  asDialog?: boolean;
  onCancel: () => void;
  onRated: (picks: Pick[] | null) => void;
  onConsecrated?: (snapshot: ConsecratedSnapshot) => void;
}) {
  const monolithRef = useRef<HTMLDivElement | null>(null);
  const [resonance, setResonance] = useState<ResonanceTier>("cold");
  const [shownRating, setShownRating] = useState(0);
  const [chargePct, setChargePct] = useState(0);
  const [charging, setCharging] = useState(false);
  const [stamped, setStamped] = useState<ConsecratedSnapshot | null>(null);
  const [burstKey, setBurstKey] = useState(0);
  const closeTimerRef = useRef<number | undefined>(undefined);

  const { minutes: playedMinutes, goalHours } = progressOf(game, pick, completedHours);
  const { onPointerEnter, onPointerMove, onPointerLeave } = useSpatialTilt(monolithRef);

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  const showMotes = shownRating >= 3 || charging || Boolean(stamped);
  const effectiveResonance =
    charging && (shownRating === 0 || resonance === "cold")
      ? "warm"
      : shownRating === 0
        ? "neutral"
        : resonance;

  return (
    <div
      data-resonance={effectiveResonance}
      data-charging={charging ? "true" : "false"}
      className="consecration-stage consecration-eclipse-enter relative flex w-full flex-col items-center md:flex-row md:items-stretch"
    >
      {/* Aura teatral reactiva detrás de ambos cuerpos */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 -z-10 rounded-3xl opacity-85 blur-3xl"
        style={{
          background: "radial-gradient(62% 68% at 26% 50%, var(--consecration-aura), transparent 74%)",
        }}
      />

      {/* CUERPO 1: El Monolito 2:3 en Forja (sin z-index propio para que su bloom quede en z-0 detrás del Prisma z-10 y la portada en z-20 delante) */}
      <div className="relative -mb-8 shrink-0 md:my-5 md:-mr-6 md:self-center">
        <div
          aria-hidden="true"
          className="poster-bloom pointer-events-none absolute -inset-1.5 z-0 overflow-hidden rounded-2xl blur-xl saturate-125"
        >
          <img
            src={steamPosterUrl(game.appid)}
            alt=""
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            className="h-full w-full scale-105 object-cover"
          />
        </div>

        <div
          ref={monolithRef}
          onPointerEnter={onPointerEnter}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          className="relative z-20"
        >
          <MonolithPerimeterFilament chargePct={chargePct} />
          <MonolithSealBurst burstKey={burstKey} />

          <div
            key={`chamber-monolith-${game.appid}-${burstKey}`}
            className={cn(
              "consecration-monolith relative aspect-[2/3] w-32 overflow-hidden rounded-2xl bg-poster-surface sm:w-40 md:w-44",
              burstKey > 0 && "consecration-seal-impact",
            )}
          >
            <PosterArtwork appid={game.appid} name={game.name} />

            {/* Sistema óptico Edición Foil de 3 capas para Obras Maestras (≥ 4.5 ★) */}
            <MonolithFoilLayers active={resonance === "masterpiece"} />

            {/* Lente especular física amortiguada en GPU */}
            <div aria-hidden="true" className="monolith-specular-lens" />

            {/* Bisel especular superior 1px */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl [box-shadow:inset_0_1px_0_oklch(1_0_0/26%)]"
            />

            {/* Al sellar estampa el Cartucho Ember sobre la portada antes de auto-cerrarse */}
            {stamped ? (
              <MonolithCartoucheStamp
                rating={stamped.rating}
                playedMinutes={stamped.playedMinutes}
                runNumber={stamped.runNumber}
              />
            ) : (
              <div className="poster-glass-pill pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-1.5 rounded-4xl px-2.5 py-1 type-caption tabular-nums">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Award className={cn("size-3.5 shrink-0", shownRating >= 3 ? "text-ember" : "text-primary-text")} />
                  <span>{shownRating ? `★ ${num(shownRating)}` : "Calificar"}</span>
                </span>
                <span className="text-poster-fg-muted">
                  {playedMinutes > 0 ? hours(playedMinutes) : `${num(goalHours)} h meta`}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CUERPO 2: Prisma Liquid Glass de Consagración */}
      <div className="consecration-prism relative z-10 flex w-full min-w-0 flex-1 flex-col overflow-hidden rounded-3xl p-5 pt-11 sm:p-6 sm:pt-12 md:py-5 md:pr-6 md:pl-11">
        {asDialog && (
          <DialogClose
            render={
              <button
                type="button"
                aria-label="Cerrar"
                className="poster-glass-pill absolute top-3.5 right-3.5 z-30 inline-flex size-8 cursor-pointer items-center justify-center rounded-4xl transition-colors duration-120 hover:bg-poster-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/75"
              />
            }
          >
            <XIcon className="size-4" />
          </DialogClose>
        )}
        {/* Banner panorámico library_hero desenfocado y concentrado en el cuadrante superior derecho */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 overflow-hidden opacity-22"
          style={{
            maskImage:
              "radial-gradient(92% 100% at 74% 0%, black 0%, rgb(0 0 0 / 0.5) 54%, transparent 96%)",
            WebkitMaskImage:
              "radial-gradient(92% 100% at 74% 0%, black 0%, rgb(0 0 0 / 0.5) 54%, transparent 96%)",
          }}
        >
          <HeroBannerArtwork appid={game.appid} className="scale-110 blur-[6px] saturate-120" />
        </div>

        {/* Luz interna reactiva a la nota */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: "radial-gradient(75% 60% at 78% 0%, var(--consecration-aura), transparent 72%)",
          }}
        />

        {/* Filo especular superior 1px por encima del arte para conservar el corte de cristal líquido */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 rounded-3xl [box-shadow:inset_0_1px_0_var(--glass-highlight)]"
        />

        {/* Micro-brasas con disolución orgánica (nunca se desmontan de golpe) */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700 ease-out",
            showMotes ? "opacity-100" : "opacity-0",
          )}
        >
          {CONSECRATION_MOTES.map((mote, idx) => (
            <span
              key={idx}
              className="profile-ember-mote"
              style={
                {
                  left: mote.left,
                  bottom: mote.bottom,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  "--mote-dur": mote.dur,
                  "--mote-delay": mote.delay,
                  "--mote-drift": mote.drift,
                  "--mote-peak": resonance === "masterpiece" ? Math.min(0.92, mote.peak + 0.16) : mote.peak,
                } as CSSProperties
              }
            />
          ))}
        </div>

        <div className="relative z-10">
          <ConsecrationVerdictDeck
            game={game}
            pick={pick}
            completedHours={completedHours}
            compact
            asDialog={asDialog}
            onCancel={onCancel}
            onRated={onRated}
            onConsecrated={(snapshot) => {
              setChargePct(0);
              setCharging(false);
              setStamped(snapshot);
              setBurstKey((k) => k + 1);
              window.clearTimeout(closeTimerRef.current);
              closeTimerRef.current = window.setTimeout(() => {
                onConsecrated?.(snapshot);
              }, 420);
            }}
            onResonanceChange={(nextTier, nextRating) => {
              setResonance(nextTier);
              setShownRating(nextRating);
            }}
            onChargeChange={(pct, isCharging) => {
              setChargePct(pct);
              setCharging(isCharging);
            }}
          />
        </div>
      </div>
    </div>
  );
}

function clampLaunchOffset(value: number, limit: number) {
  return Math.max(-limit, Math.min(limit, Math.round(value)));
}

/**
 * Cámara modal de Consagración centrada en la ventana visible (con desprendimiento magnético desde la tarjeta origen):
 * sustituye el antiguo formulario plano por el Monolito 2:3 desacoplado + Prisma Liquid Glass.
 */
export function RateGameDialog({
  game,
  pick,
  completedHours = 10,
  launchOrigin,
  onOpenChange,
  onRated,
  onConsecrated,
}: {
  game: Game | null;
  pick?: Pick;
  completedHours?: number;
  launchOrigin?: { x: number; y: number } | null;
  onOpenChange: (open: boolean) => void;
  onRated: (picks: Pick[] | null) => void;
  onConsecrated?: (snapshot: ConsecratedSnapshot) => void;
}) {
  // Mientras se anima el cierre `game` ya es `null`: sigue mostrando el último para no dejar el cristal vacío.
  const [last, setLast] = useState(game);
  if (game && game !== last) setLast(game);
  const shown = game ?? last;

  const dx =
    launchOrigin && typeof window !== "undefined" && window.innerWidth
      ? clampLaunchOffset(launchOrigin.x - window.innerWidth / 2, 260)
      : 0;
  const dy =
    launchOrigin && typeof window !== "undefined" && window.innerHeight
      ? clampLaunchOffset(launchOrigin.y - window.innerHeight / 2, 200)
      : 22;

  return (
    <Dialog open={Boolean(game)} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="bg-background/72 supports-backdrop-filter:backdrop-blur-lg" />
        <DialogPrimitive.Popup
          data-slot="dialog-content"
          className={cn(
            "fixed top-1/2 left-1/2 w-full max-w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 bg-transparent outline-none sm:max-w-3xl md:max-w-[50rem] data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            RATE_SCROLL,
          )}
        >
          {shown && (
            <div
              style={
                {
                  "--launch-dx": `${dx}px`,
                  "--launch-dy": `${dy}px`,
                } as CSSProperties
              }
              className="relicario-launch relative"
            >
              <ConsecrationChamber
                game={shown}
                pick={pick}
                completedHours={completedHours}
                asDialog
                onCancel={() => onOpenChange(false)}
                onRated={onRated}
                onConsecrated={(snapshot) => {
                  onConsecrated?.(snapshot);
                  onOpenChange(false);
                }}
              />
            </div>
          )}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

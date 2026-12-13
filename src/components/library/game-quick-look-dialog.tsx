import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowRight,
  Ban,
  Flame,
  Globe,
  Hourglass,
  MessageSquareText,
  Repeat,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Unplug,
  Users,
  X,
  XIcon,
} from "lucide-react";
import { cn } from "cn";
import {
  PlaythroughList,
  rateCopy,
  rateGame,
  ReplayableSwitch,
  STEAM_REPLACES,
  StarRating,
} from "@/components/rate-game-dialog";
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
import { type Game, hours, num } from "@/lib/games";
import { hasRun, isFinished, type Pick, progressOf, type Slot } from "@/lib/picks";
import { steamPosterUrl } from "@/lib/steam-art";
import { GameLogoArtwork, HeroBannerArtwork, PosterArtwork, RowThumbnail } from "./game-artwork";
import { isGameCompleted, progressPercent, SLOT_LABELS } from "./library-types";

/** Límite del servidor (`MAX_REVIEW` en `server/src/index.ts`). */
const MAX_REVIEW = 2000;
/** Duración necesaria manteniendo pulsado para sellar el veto sin clics accidentales. */
const HOLD_VETO_MS = 650;

export type LaunchOrigin = {
  x: number;
  y: number;
};

type ChromaticIntent = "cobalt" | "ember" | "teal" | "veto";
type PrismDeck = "altar" | "relay" | "rate" | "unmark";

const RELICARIO_MOTES: readonly {
  left: string;
  bottom: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  peak: number;
}[] = [
  { left: "16%", bottom: "14%", size: 3.5, dur: "5.4s", delay: "0s", drift: "14px", peak: 0.68 },
  { left: "34%", bottom: "8%", size: 2.5, dur: "6.6s", delay: "-1.8s", drift: "-12px", peak: 0.54 },
  { left: "58%", bottom: "16%", size: 4, dur: "5.8s", delay: "-3.1s", drift: "16px", peak: 0.72 },
  { left: "78%", bottom: "10%", size: 3, dur: "6.9s", delay: "-0.9s", drift: "-14px", peak: 0.58 },
  { left: "90%", bottom: "20%", size: 2.5, dur: "5.2s", delay: "-2.4s", drift: "10px", peak: 0.5 },
];

export type GameQuickLookDialogProps = {
  game: Game | null;
  /** Su fila en el servidor: con la calificación y la reseña que le dio al terminarlo, si las tiene. */
  pick?: Pick;
  /** Juegos que ocupan actualmente las ranuras Principal y Secundario (para el Duelo de Relevo in-glass). */
  activeSlots?: {
    main?: Game;
    secondary?: Game;
  };
  /** Coordenadas de pantalla desde donde nació el clic o clic derecho para el desprendimiento magnético. */
  launchOrigin?: LaunchOrigin | null;
  completedHours: number;
  picksLoaded: boolean;
  joinedServer: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (game: Game, slot: Slot) => Promise<void> | void;
  onDrop: (game: Game) => void;
  /** Lo terminó y lo calificó: todos los juegos elegidos. */
  onRated: (picks: Pick[] | null) => void;
  onBan: (game: Game) => void;
  /** Quita el estado del juego (veto o terminado). */
  onClear: (game: Game) => void;
  /** Marca o desmarca «aún no lo termino» en uno que pasó la meta de horas. */
  onUnfinished: (game: Game, unfinished: boolean) => void;
  /** Marca o desmarca «fuera de juego»: no se puede terminar y no cuenta en sin jugar, en curso ni completados. */
  onSidelined: (game: Game, sidelined: boolean) => void;
  /** Marca o desmarca «volvería a jugarlo»: puede volver a salir en Descubrir aunque esté completado. */
  onReplayable: (game: Game, replayable: boolean) => void;
};

function clampOffset(value: number, limit: number) {
  return Math.max(-limit, Math.min(limit, Math.round(value)));
}

/** Cara in-glass de calificación y reseña: muta dentro del mismo prisma sin abrir un segundo modal encima. */
function InGlassRateDeck({
  game,
  pick: current,
  onCancel,
  onRated,
  onCelebrate,
}: {
  game: Game;
  /** Como está ahora: si está en una vuelta, calificarlo la cierra. */
  pick?: Pick;
  onCancel: () => void;
  onRated: (picks: Pick[] | null) => void;
  onCelebrate: () => void;
}) {
  const [rating, setRating] = useState(0);
  const [pick] = useState(current);
  const [replayable, setReplayable] = useState(Boolean(pick?.replayable));
  const copy = rateCopy(game, pick);
  const [review, setReview] = useState("");
  const [recommended, setRecommended] = useState<boolean>();
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const reviewId = useId();
  const thumbsId = useId();
  const text = review.trim();

  async function save(steam: boolean) {
    setError(undefined);
    setBusy(true);
    try {
      if (steam && !published) {
        await invoke("publish_steam_review", { appid: game.appid, review: text, rating, recommended });
        setPublished(true);
      }
      onRated(await rateGame(game, pick, rating, text || null, steam, replayable));
      track("complete", game.appid);
      onCelebrate();
      onCancel();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relicario-deck-morph flex flex-col gap-3 rounded-2xl border border-glass-rim bg-card/75 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="type-eyebrow text-ember-text">Veredicto en la Crónica</p>
          <p className="truncate type-subhead text-foreground">{copy.title}</p>
          {hasRun(pick) && <p className="type-caption text-muted-foreground">{copy.description}</p>}
        </div>
        <div className="flex items-center gap-2.5">
          <StarRating value={rating} onChange={setRating} starClassName="size-6" />
          <span className="type-label text-muted-foreground tabular-nums">
            {rating ? `${num(rating)} / 5` : "Elige de 1 a 5"}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={reviewId} className="type-label text-foreground">
          Reseña <span className="text-muted-foreground">(opcional)</span>
        </label>
        <textarea
          id={reviewId}
          value={review}
          maxLength={MAX_REVIEW}
          rows={2}
          onChange={(e) => setReview(e.target.value)}
          placeholder="¿Qué te gustó? ¿Qué recordarás?"
          className="w-full resize-none rounded-lg border border-input bg-background/70 px-3 py-2 type-body text-foreground outline-none placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
        />
      </div>

      {game.owned ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span id={thumbsId} className="type-label text-foreground">
              En Steam
            </span>
            <div role="radiogroup" aria-labelledby={thumbsId} className="flex flex-wrap gap-1.5">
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
                    name={thumbsId}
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
            Para publicarla en Steam escribe la reseña y elige si lo recomiendas.{pick?.steam && ` ${STEAM_REPLACES}`}
          </p>
        </div>
      ) : (
        <p className="type-caption text-muted-foreground">
          Es de tu familia: Steam sólo deja reseñar los juegos de tu cuenta.
        </p>
      )}

      <ReplayableSwitch checked={replayable} onChange={setReplayable} />

      {error && (
        <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        {game.owned && (
          <Button
            variant="secondary"
            size="sm"
            disabled={!rating || !text || recommended === undefined || busy}
            onClick={() => save(true)}
          >
            <Send data-icon="inline-start" />
            Publicar en Steam
          </Button>
        )}
        <Button variant="ember" size="sm" disabled={!rating || busy} onClick={() => save(false)}>
          <Trophy data-icon="inline-start" />
          Guardar y terminar
        </Button>
      </div>
    </div>
  );
}

/** Cara in-glass de confirmación antes de desmarcar un juego terminado y borrar su reseña. */
function InGlassUnmarkDeck({
  game,
  pick,
  onCancel,
  onConfirm,
}: {
  game: Game;
  pick?: Pick;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function confirmUnmark() {
    setError(undefined);
    setBusy(true);
    try {
      if (pick?.steam) await invoke("delete_steam_review", { appid: game.appid });
      onCancel();
      onConfirm();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relicario-deck-morph flex flex-col gap-3 rounded-2xl border border-destructive/25 bg-card/80 p-4">
      <div>
        <p className="type-subhead text-foreground">¿Desmarcar {game.name} como terminado?</p>
        <p className="type-caption text-muted-foreground">Se borrará de forma permanente:</p>
      </div>

      <ul aria-label="Lo que se borrará" className="flex flex-col gap-2 type-body text-foreground">
        <li className="flex items-center gap-2">
          <Trophy className="size-4 shrink-0 text-ember-text" aria-hidden="true" />
          La marca de terminado.
        </li>
        {(pick?.history?.length ?? 0) > 1 && (
          <li className="flex items-center gap-2">
            <Repeat className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            Las {pick!.history!.length} veces que lo terminaste, con sus calificaciones y reseñas.
          </li>
        )}
        {pick?.rating != null && (
          <li className="flex flex-wrap items-center gap-2">
            <Star className="size-4 shrink-0 text-ember-text" aria-hidden="true" />
            Tu calificación:
            <StarRating value={pick.rating} />
          </li>
        )}
        {pick?.review && (
          <li className="flex items-start gap-2">
            <MessageSquareText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span>Tu reseña:</span>
              <q className="line-clamp-2 break-words whitespace-pre-line type-caption text-muted-foreground">
                {pick.review}
              </q>
            </div>
          </li>
        )}
        {pick?.steam && (
          <li className="flex items-start gap-2 text-destructive-text">
            <Globe className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Tu reseña pública en Steam, con sus votos y comentarios.
          </li>
        )}
      </ul>

      {error && (
        <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="destructive" size="sm" disabled={busy} onClick={confirmUnmark}>
          <RotateCcw data-icon="inline-start" />
          Desmarcar y borrar
        </Button>
      </div>
    </div>
  );
}

/**
 * Botón táctil Hold-to-Veto (650ms): drena en vivo el color del Monolito 3D mientras se mantiene pulsado
 * (con ratón o teclado `Espacio`/`Enter`) y rebota limpio si se suelta antes, evitando vetos accidentales.
 */
function HoldToVetoButton({
  disabled,
  onIntentChange,
  onProgressChange,
  onCommit,
}: {
  disabled?: boolean;
  onIntentChange: (active: boolean) => void;
  onProgressChange: (progress: number) => void;
  onCommit: () => void;
}) {
  const [holding, setHolding] = useState(false);
  const [fillPct, setFillPct] = useState(0);
  const [hint, setHint] = useState(false);
  const rafRef = useRef(0);
  const startRef = useRef(0);
  const hintTimerRef = useRef<number | undefined>(undefined);
  const activeHoldRef = useRef(false);

  const stopHold = useCallback(
    (showTapHint: boolean) => {
      if (!activeHoldRef.current) return;
      const elapsed = performance.now() - startRef.current;
      activeHoldRef.current = false;
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      setHolding(false);
      setFillPct(0);
      onProgressChange(0);
      onIntentChange(false);

      if (showTapHint && elapsed < HOLD_VETO_MS * 0.85) {
        setHint(true);
        window.clearTimeout(hintTimerRef.current);
        hintTimerRef.current = window.setTimeout(() => setHint(false), 1600);
      }
    },
    [onIntentChange, onProgressChange],
  );

  const startHold = useCallback(() => {
    if (disabled || activeHoldRef.current) return;
    window.clearTimeout(hintTimerRef.current);
    setHint(false);
    activeHoldRef.current = true;
    startRef.current = performance.now();
    setHolding(true);
    onIntentChange(true);

    const tick = (now: number) => {
      if (!activeHoldRef.current) return;
      const p = Math.min(1, (now - startRef.current) / HOLD_VETO_MS);
      setFillPct(p * 100);
      onProgressChange(p);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        activeHoldRef.current = false;
        rafRef.current = 0;
        setHolding(false);
        setFillPct(0);
        onProgressChange(0);
        onIntentChange(false);
        onCommit();
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [disabled, onCommit, onIntentChange, onProgressChange]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(hintTimerRef.current);
    },
    [],
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.repeat) return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      startHold();
    }
  };

  const handleKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      stopHold(true);
    }
  };

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label="Vetar de Descubrir"
      onPointerEnter={() => onIntentChange(true)}
      onPointerLeave={() => {
        if (activeHoldRef.current) {
          stopHold(false);
        } else {
          onIntentChange(false);
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        startHold();
      }}
      onPointerUp={() => stopHold(true)}
      onPointerCancel={() => stopHold(false)}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={() => stopHold(false)}
      className={cn(
        "relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-md border px-2.5 text-[0.8125rem] font-medium select-none",
        "border-destructive/25 bg-destructive-soft/80 text-destructive-text transition-colors duration-120 hover:border-destructive/45 hover:bg-destructive/20",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65 disabled:pointer-events-none disabled:opacity-50",
        holding && "relicario-veto-holding border-destructive/60",
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 bg-destructive/30"
        style={{ width: `${fillPct.toFixed(1)}%` }}
      />
      <Ban className="relative z-[1] size-3.5 shrink-0" aria-hidden="true" />
      <span className="relative z-[1]">
        {holding ? "Sellando veto…" : hint ? "Mantén pulsado 0.6s" : "Mantén para vetar"}
      </span>
    </button>
  );
}

/**
 * «El Relicario Espacial» — Escenario de inspección en dos cuerpos desacoplados en profundidad:
 * - Cuerpo 1 (Plano Z frontal): Monolito 2:3 vivo fuera del marco con inclinación 3D, reflejo holográfico y drenado de color.
 * - Cuerpo 2 (Plano Z medio): Prisma Liquid Glass con `library_hero.jpg` en paralaje inverso, logotipo oficial flotante,
 *   medidor armónico Overdrive (p. ej. `26.9× META`), *Live Chromatic Preview* y mutaciones *In-Glass* sin modales apilados.
 */
export function GameQuickLookDialog({
  game,
  pick,
  activeSlots,
  launchOrigin,
  completedHours,
  picksLoaded,
  joinedServer,
  busy = false,
  onOpenChange,
  onChoose,
  onDrop,
  onRated,
  onBan,
  onClear,
  onUnfinished,
  onSidelined,
  onReplayable,
}: GameQuickLookDialogProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef(0);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [tracking, setTracking] = useState(false);
  const [hoverIntent, setHoverIntent] = useState<ChromaticIntent | null>(null);
  const [deck, setDeck] = useState<PrismDeck>("altar");
  const [pendingSlot, setPendingSlot] = useState<Slot | null>(null);
  const [logoReady, setLogoReady] = useState(false);
  const [lockPulseKey, setLockPulseKey] = useState(0);
  const [displayMinutes, setDisplayMinutes] = useState(() => game?.playtime ?? 0);

  // Reinicia estados locales al inspeccionar un título diferente.
  const currentAppId = game?.appid ?? null;
  useEffect(() => {
    setDeck("altar");
    setPendingSlot(null);
    setHoverIntent(null);
    setLogoReady(false);
    const el = stageRef.current;
    if (el) {
      el.style.setProperty("--veto-gray", "0%");
      el.style.setProperty("--veto-dim", "1");
    }
  }, [currentAppId]);

  // Ráfaga numérica exponencial (tabular-nums) al abrir un juego con horas jugadas.
  useEffect(() => {
    if (!game) return;
    const target = game.playtime;
    const canAnimate =
      target > 0 &&
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!canAnimate) {
      setDisplayMinutes(target);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const duration = 380;
    const initial = Math.round(target * 0.12);
    setDisplayMinutes(initial);

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setDisplayMinutes(Math.round(initial + (target - initial) * eased));
      if (t < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [game]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const launchVector = useMemo(() => {
    if (!launchOrigin || typeof window === "undefined" || !window.innerWidth || !window.innerHeight) {
      return { dx: 0, dy: 24 };
    }
    return {
      dx: clampOffset(launchOrigin.x - window.innerWidth / 2, 280),
      dy: clampOffset(launchOrigin.y - window.innerHeight / 2, 220),
    };
  }, [launchOrigin]);

  const handlePointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    pointerRef.current.x = e.clientX;
    pointerRef.current.y = e.clientY;
    if (rafRef.current !== 0) return;

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const nx = (pointerRef.current.x - rect.left) / rect.width - 0.5;
      const ny = (pointerRef.current.y - rect.top) / rect.height - 0.5;

      el.style.setProperty("--tilt-x", `${(-ny * 12).toFixed(2)}deg`);
      el.style.setProperty("--tilt-y", `${(nx * 14).toFixed(2)}deg`);
      el.style.setProperty("--glare-x", `${((nx + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty("--glare-y", `${((ny + 0.5) * 100).toFixed(1)}%`);
      // Paralaje inverso en el fondo hero y directo en el logotipo/título
      el.style.setProperty("--hero-x", `${(-nx * 20).toFixed(1)}px`);
      el.style.setProperty("--hero-y", `${(-ny * 14).toFixed(1)}px`);
      el.style.setProperty("--logo-x", `${(nx * 6).toFixed(1)}px`);
      el.style.setProperty("--logo-y", `${(ny * 4).toFixed(1)}px`);
    });
  }, []);

  const handlePointerLeave = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    setTracking(false);
    setHoverIntent(null);
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--glare-x", "50%");
    el.style.setProperty("--glare-y", "26%");
    el.style.setProperty("--hero-x", "0px");
    el.style.setProperty("--hero-y", "0px");
    el.style.setProperty("--logo-x", "0px");
    el.style.setProperty("--logo-y", "0px");
  }, []);

  const handleVetoProgress = useCallback((p: number) => {
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty("--veto-gray", `${(p * 100).toFixed(0)}%`);
    el.style.setProperty("--veto-dim", `${(1 - p * 0.24).toFixed(3)}`);
  }, []);

  const triggerLockPulse = useCallback(() => {
    setLockPulseKey((k) => k + 1);
  }, []);

  if (!game) {
    return <Dialog open={false} onOpenChange={onOpenChange} />;
  }

  const status = pick?.status;
  const completed = isGameCompleted(game, completedHours, pick);
  // En una vuelta, el progreso es el de la vuelta: sus minutos contra su meta.
  const run = hasRun(pick);
  const { minutes: playedMinutes, goalHours } = progressOf(game, pick, completedHours);
  const targetMinutes = goalHours * 60;
  const reachedGoal = playedMinutes >= targetMinutes;
  const progress = progressPercent(playedMinutes, goalHours);
  const remainingMinutes = Math.max(0, targetMinutes - playedMinutes);
  const extraMinutes = Math.max(0, playedMinutes - targetMinutes);
  const overdriveRatio = targetMinutes > 0 ? playedMinutes / targetMinutes : 1;
  const isOverdrive = targetMinutes > 0 && overdriveRatio >= 1.5;
  const goalNotchPct = isOverdrive ? Math.max(8, Math.min(88, Math.round((1 / overdriveRatio) * 100))) : null;

  const isMain = status === "main";
  const isSecondary = status === "secondary";
  const isBanned = status === "banned";
  const isMarkedCompleted = status === "completed";
  const isSidelined = Boolean(pick?.sidelined);
  const rating = pick?.rating;
  const reviewText = pick?.review?.trim();
  const canRate = rating == null && (isMarkedCompleted || (reachedGoal && !status));

  const baseIntent: ChromaticIntent = isMain || completed
    ? "ember"
    : isSecondary
      ? "teal"
      : isBanned
        ? "veto"
        : "cobalt";
  const effectiveIntent: ChromaticIntent =
    deck === "relay" && pendingSlot
      ? pendingSlot === "main"
        ? "ember"
        : "teal"
      : deck === "rate"
        ? "ember"
        : deck === "unmark"
          ? "veto"
          : (hoverIntent ?? baseIntent);

  const showEmberMotes = effectiveIntent === "ember" && (isMain || completed || hoverIntent === "ember" || deck === "rate");

  const incumbentForPending =
    pendingSlot && activeSlots?.[pendingSlot] && activeSlots[pendingSlot]!.appid !== game.appid
      ? activeSlots[pendingSlot]!
      : undefined;

  async function commitSlotChoice(slot: Slot) {
    await onChoose(game!, slot);
    triggerLockPulse();
    setDeck("altar");
    setPendingSlot(null);
  }

  function handleSlotClick(slot: Slot) {
    const incumbent = activeSlots?.[slot];
    if (incumbent && incumbent.appid !== game!.appid) {
      setPendingSlot(slot);
      setDeck("relay");
      return;
    }
    void commitSlotChoice(slot);
  }

  return (
    <Dialog open={Boolean(game)} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="bg-background/68 supports-backdrop-filter:backdrop-blur-lg" />
        <DialogPrimitive.Popup
          data-slot="dialog-content"
          className="fixed top-1/2 left-1/2 w-full max-w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 bg-transparent outline-none sm:max-w-3xl data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <div
            ref={stageRef}
            data-intent={effectiveIntent}
            data-tracking={tracking ? "true" : "false"}
            onPointerEnter={() => setTracking(true)}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            style={
              {
                "--launch-dx": `${launchVector.dx}px`,
                "--launch-dy": `${launchVector.dy}px`,
              } as CSSProperties
            }
            className="relicario-stage relicario-launch relative flex flex-col items-center md:flex-row md:items-stretch"
          >
            {/* Resplandor cromático reactivo compartido detrás de ambos cuerpos */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-5 -z-10 rounded-3xl opacity-80 blur-3xl transition-colors duration-300"
              style={{
                background: "radial-gradient(62% 68% at 28% 50%, var(--relicario-aura), transparent 74%)",
              }}
            />

            {/* CUERPO 1 (Plano Z +24px): EL MONOLITO 2:3 DESACOPLADO */}
            <div className="relative z-20 -mb-10 shrink-0 md:my-5 md:-mr-7 md:mb-5">
              {/* Bloom cromático propio de la portada */}
              <div
                aria-hidden="true"
                className="poster-bloom pointer-events-none absolute -inset-2.5 -z-10 overflow-hidden rounded-3xl blur-2xl saturate-150"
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
                key={`monolith-${game.appid}-${lockPulseKey}`}
                className={cn(
                  "relicario-monolith relative aspect-[2/3] w-36 overflow-hidden rounded-2xl bg-poster-surface sm:w-44 md:w-52",
                  lockPulseKey > 0 && "relicario-monolith-lock",
                )}
              >
                <PosterArtwork appid={game.appid} name={game.name} />

                {/* Glare holográfico siguiendo el cursor */}
                <div
                  aria-hidden="true"
                  className="relicario-monolith-glare pointer-events-none absolute inset-0 mix-blend-soft-light"
                />

                {/* Barrido especular diagonal (Foil Sheen) al abrir o sellar ranura */}
                <div
                  key={`sheen-${game.appid}-${lockPulseKey}`}
                  aria-hidden="true"
                  className="relicario-foil-sheen pointer-events-none absolute inset-y-0 -left-12 w-24"
                />

                {/* Bisel especular líquido 1px */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-2xl [box-shadow:inset_0_1px_0_oklch(1_0_0/26%)]"
                />

                {/* Píldora escultórica de estado sobre el Monolito */}
                {(isMain || isSecondary || isBanned || isOverdrive) && (
                  <div className="poster-glass-pill pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-4xl px-2.5 py-0.5 type-caption font-medium">
                    {isMain ? (
                      <>
                        <Flame className="size-3 text-ember" aria-hidden="true" />
                        <span>Principal</span>
                      </>
                    ) : isSecondary ? (
                      <>
                        <span className="size-2 rounded-4xl bg-teal" aria-hidden="true" />
                        <span>Secundario</span>
                      </>
                    ) : isBanned ? (
                      <>
                        <Ban className="size-3 text-destructive-text" aria-hidden="true" />
                        <span>Vetado</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3 text-ember" aria-hidden="true" />
                        <span className="tabular-nums">{num(overdriveRatio)}×</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* CUERPO 2 (Plano Z 0px): EL PRISMA DE CRISTAL LÍQUIDO */}
            <div className="relicario-prism relative z-10 flex w-full min-w-0 flex-1 flex-col justify-between gap-4 overflow-hidden rounded-3xl p-5 pt-14 sm:p-6 sm:pt-14 md:py-6 md:pr-6 md:pl-13">
              {/* Fondo atmosférico library_hero.jpg con paralaje inverso (Plano Z -18px) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-52 overflow-hidden opacity-38"
                style={{
                  maskImage:
                    "linear-gradient(to bottom, black 0%, rgb(0 0 0 / 0.65) 48%, transparent 100%)",
                  WebkitMaskImage:
                    "linear-gradient(to bottom, black 0%, rgb(0 0 0 / 0.65) 48%, transparent 100%)",
                }}
              >
                <div className="relicario-hero-parallax h-full w-full">
                  <HeroBannerArtwork appid={game.appid} className="saturate-125" />
                </div>
              </div>

              {/* Luz interna cromática sensible a la intención (Live Chromatic Preview) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                  background: "radial-gradient(75% 62% at 76% 0%, var(--relicario-aura), transparent 72%)",
                }}
              />

              {/* Micro-brasas ascendentes (Ember Motes) en estados de maestría o foco Ember */}
              {showEmberMotes && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                  {RELICARIO_MOTES.map((mote, idx) => (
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
                          "--mote-peak": mote.peak,
                        } as CSSProperties
                      }
                    />
                  ))}
                </div>
              )}

              {/* Botón de cierre flotante */}
              <DialogClose
                render={
                  <button
                    type="button"
                    aria-label="Cerrar"
                    className="poster-glass-pill absolute top-3.5 right-3.5 z-20 inline-flex size-8 cursor-pointer items-center justify-center rounded-4xl transition-colors duration-120 hover:bg-poster-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/75"
                  />
                }
              >
                <XIcon className="size-4" />
              </DialogClose>

              {/* Cabecera editorial + Logotipo transparente en paralaje */}
              <div className="relative z-10 flex flex-col gap-1.5 pr-9">
                <div className="flex flex-wrap items-center gap-1.5">
                  {isMain && (
                    <Badge variant="ember">
                      <Flame data-icon="inline-start" />
                      Juego principal
                    </Badge>
                  )}
                  {isSecondary && <Badge variant="teal">Juego secundario</Badge>}
                  {(isMarkedCompleted || pick?.replay) && (
                    <Badge variant="completed">
                      <Trophy data-icon="inline-start" />
                      {pick?.replay ? "Rejugando" : "Terminado"}
                    </Badge>
                  )}
                  {isBanned && (
                    <Badge variant="destructive">
                      <Ban data-icon="inline-start" />
                      Vetado
                    </Badge>
                  )}
                  {isSidelined && (
                    <Badge variant="secondary">
                      <Unplug data-icon="inline-start" />
                      Fuera de juego
                    </Badge>
                  )}
                  <Badge variant="family">
                    {!game.owned && <Users data-icon="inline-start" />}
                    {game.owned ? "En tu biblioteca" : "Préstamo familiar"}
                  </Badge>
                  <DialogDescription className="font-mono type-caption text-subtle-foreground tabular-nums">
                    AppID {game.appid}
                  </DialogDescription>
                </div>

                <div className="relicario-logo-parallax pt-0.5">
                  <GameLogoArtwork appid={game.appid} onReadyChange={setLogoReady} />
                  <DialogTitle
                    className={cn(
                      logoReady
                        ? "sr-only"
                        : "line-clamp-2 break-words type-display text-foreground",
                    )}
                    title={game.name}
                  >
                    {game.name}
                  </DialogTitle>
                </div>
              </div>

              {/* Medidor Armónico & Modo Overdrive */}
              <div className="relative z-10 flex flex-col gap-2.5 rounded-2xl border border-border bg-card/72 px-4 py-3.5 [box-shadow:inset_0_1px_0_var(--specular)]">
                <div className="flex flex-wrap items-baseline justify-between gap-3 tabular-nums">
                  <div className="flex items-baseline gap-2">
                    <span
                      aria-label={`${hours(game.playtime)} jugadas`}
                      className="type-display text-foreground"
                    >
                      {hours(displayMinutes)}
                    </span>
                    <span className="type-caption text-muted-foreground">jugadas</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isOverdrive && (
                      <Badge variant="ember" className="tabular-nums">
                        <Sparkles data-icon="inline-start" />
                        Overdrive · {num(overdriveRatio)}× meta
                      </Badge>
                    )}
                    <span className="type-caption text-muted-foreground">
                      {run ? "Meta de esta vuelta" : "Meta"}: {num(goalHours)} h ({progress} %)
                    </span>
                  </div>
                </div>

                {/* Pista líquida con muesca óptica de la meta original superada */}
                <div className="relative h-2.5 w-full overflow-hidden rounded-4xl bg-muted">
                  <div
                    key={`bar-${game.appid}`}
                    className={cn(
                      "relicario-bar-sweep h-full rounded-4xl transition-[width] duration-300 ease-out",
                      completed || isMain ? "bg-ember" : isSecondary ? "bg-teal" : "bg-primary",
                    )}
                    style={{ width: `${progress}%` }}
                  />
                  {goalNotchPct !== null && (
                    <span
                      aria-hidden="true"
                      title={`Umbral de la meta original (${num(goalHours)} h)`}
                      className="pointer-events-none absolute inset-y-0 w-0.5 bg-background/90"
                      style={{ left: `${goalNotchPct}%` }}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 type-caption text-muted-foreground tabular-nums">
                  <p className="inline-flex flex-wrap items-center gap-1.5">
                    {completed ? (
                      <>
                        <Trophy className="size-3.5 shrink-0 text-ember-text" aria-hidden="true" />
                        <span>
                          {run
                            ? `Lo estás volviendo a jugar: llevas ${hours(playedMinutes)} en esta vuelta.`
                            : pick?.replay
                            ? "Ya lo terminaste: lo estás volviendo a jugar."
                            : isOverdrive
                              ? `Meta de ${num(goalHours)} h superada por +${hours(extraMinutes)}.`
                              : reachedGoal
                                ? `Meta de ${num(goalHours)} h alcanzada.`
                                : "Marcado como terminado."}
                        </span>
                      </>
                    ) : game.playtime === 0 ? (
                      <span>Todavía sin estrenar.</span>
                    ) : reachedGoal ? (
                      <span>Pasaste la meta, pero aún no lo terminas.</span>
                    ) : (
                      <span>Faltan {hours(remainingMinutes)} para alcanzar la meta.</span>
                    )}
                  </p>

                  {rating != null && <StarRating value={rating} />}
                </div>

                {(pick?.history?.length ?? 0) > 1 ? (
                  <div className="max-h-40 overflow-y-auto">
                    <PlaythroughList history={pick!.history!} />
                  </div>
                ) : (
                  reviewText && (
                    <blockquote className="border-l-2 border-ember/40 pl-3 type-caption text-muted-foreground italic">
                      <span className="line-clamp-2 break-words">“{reviewText}”</span>
                    </blockquote>
                  )
                )}
              </div>

              {/* ZONA MUTABLE IN-GLASS: Altar de Ranuras, Duelo de Relevo, Calificar o Desmarcar */}
              <div className="relative z-10">
                {!picksLoaded ? null : !joinedServer ? (
                  <p className="rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 type-caption text-muted-foreground">
                    Únete a SL2.0 en la pestaña Usuarios para marcar tu juego principal, secundario o vetar títulos de
                    Descubrir.
                  </p>
                ) : deck === "rate" ? (
                  <InGlassRateDeck
                    game={game}
                    pick={pick}
                    onCancel={() => setDeck("altar")}
                    onRated={onRated}
                    onCelebrate={triggerLockPulse}
                  />
                ) : deck === "unmark" ? (
                  <InGlassUnmarkDeck
                    game={game}
                    pick={pick}
                    onCancel={() => setDeck("altar")}
                    onConfirm={() => onClear(game)}
                  />
                ) : deck === "relay" && pendingSlot && incumbentForPending ? (
                  <div className="relicario-deck-morph flex flex-col gap-3 rounded-2xl border border-glass-rim bg-card/80 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "type-eyebrow",
                          pendingSlot === "main" ? "text-ember-text" : "text-teal-text",
                        )}
                      >
                        Duelo de relevo · Juego {SLOT_LABELS[pendingSlot]}
                      </span>
                      <span className="type-caption text-muted-foreground">Reemplaza la ranura activa</span>
                    </div>

                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 rounded-xl border border-border bg-muted/45 p-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <RowThumbnail
                          appid={incumbentForPending.appid}
                          name={incumbentForPending.name}
                          className="hidden sm:block"
                        />
                        <div className="min-w-0">
                          <span className="block type-caption text-muted-foreground">Actual</span>
                          <span className="block truncate type-label text-foreground">
                            {incumbentForPending.name}
                          </span>
                          <span className="block type-caption text-subtle-foreground tabular-nums">
                            {hours(incumbentForPending.playtime)}
                          </span>
                        </div>
                      </div>

                      <ArrowRight
                        className={cn(
                          "size-4 shrink-0",
                          pendingSlot === "main" ? "text-ember-text" : "text-teal-text",
                        )}
                        aria-hidden="true"
                      />

                      <div className="flex min-w-0 items-center justify-end gap-2 text-right">
                        <div className="min-w-0">
                          <span
                            className={cn(
                              "block type-caption font-medium",
                              pendingSlot === "main" ? "text-ember-text" : "text-teal-text",
                            )}
                          >
                            Nuevo {SLOT_LABELS[pendingSlot]}
                          </span>
                          <span className="block truncate type-label text-foreground">{game.name}</span>
                          <span className="block type-caption text-subtle-foreground tabular-nums">
                            {hours(game.playtime)}
                          </span>
                        </div>
                        <RowThumbnail appid={game.appid} name={game.name} className="hidden sm:block" />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setDeck("altar");
                          setPendingSlot(null);
                        }}
                      >
                        Cancelar
                      </Button>
                      <Button
                        variant={pendingSlot === "main" ? "ember" : "teal"}
                        size="sm"
                        disabled={busy}
                        onClick={() => void commitSlotChoice(pendingSlot)}
                      >
                        {pendingSlot === "main" ? <Flame data-icon="inline-start" /> : null}
                        Confirmar relevo
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="relicario-deck-morph flex flex-col gap-3">
                    {/* Altar Magnético de Ranuras (Ranura I · Principal & Ranura II · Secundario) */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {isMain ? (
                        <div className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 liquid-glass-ember">
                          <div className="flex min-w-0 items-center gap-2">
                            <Flame className="size-4 shrink-0 text-ember-text" aria-hidden="true" />
                            <div className="min-w-0">
                              <span className="block font-mono type-eyebrow text-ember-text">Ranura I · Activa</span>
                              <span className="block truncate type-label text-foreground">Juego principal</span>
                            </div>
                          </div>
                          <Button variant="outline" size="xs" disabled={busy} onClick={() => (run ? setDeck("rate") : onDrop(game))}>
                            <X data-icon="inline-start" />
                            Dejar de jugarlo
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="ember"
                          size="lg"
                          disabled={busy}
                          onPointerEnter={() => setHoverIntent("ember")}
                          onPointerLeave={() => setHoverIntent(null)}
                          onFocus={() => setHoverIntent("ember")}
                          onBlur={() => setHoverIntent(null)}
                          onClick={() => handleSlotClick("main")}
                          className="justify-between rounded-xl px-3.5"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Flame data-icon="inline-start" />
                            <span>Elegir como principal</span>
                          </span>
                          <span className="font-mono text-[10px] tracking-wider uppercase opacity-75">Ranura I</span>
                        </Button>
                      )}

                      {isSecondary ? (
                        <div className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 liquid-glass-teal">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="size-2.5 shrink-0 rounded-4xl bg-teal" aria-hidden="true" />
                            <div className="min-w-0">
                              <span className="block font-mono type-eyebrow text-teal-text">Ranura II · Activa</span>
                              <span className="block truncate type-label text-foreground">Juego secundario</span>
                            </div>
                          </div>
                          <Button variant="outline" size="xs" disabled={busy} onClick={() => (run ? setDeck("rate") : onDrop(game))}>
                            <X data-icon="inline-start" />
                            Dejar de jugarlo
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="secondary"
                          size="lg"
                          disabled={busy}
                          onPointerEnter={() => setHoverIntent("teal")}
                          onPointerLeave={() => setHoverIntent(null)}
                          onFocus={() => setHoverIntent("teal")}
                          onBlur={() => setHoverIntent(null)}
                          onClick={() => handleSlotClick("secondary")}
                          className="justify-between rounded-xl px-3.5 hover:border-teal/40"
                        >
                          <span className="inline-flex items-center gap-2">
                            <span className="size-2 shrink-0 rounded-4xl bg-teal" aria-hidden="true" />
                            <span>Elegir como secundario</span>
                          </span>
                          <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
                            Ranura II
                          </span>
                        </Button>
                      )}
                    </div>

                    {/* Fila de rituales secundarios y Hold-to-Veto */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {isSidelined ? (
                          <Button variant="outline" size="sm" disabled={busy} onClick={() => onSidelined(game, false)}>
                            <RotateCcw data-icon="inline-start" />
                            Volver a contarlo
                          </Button>
                        ) : (
                          <>
                            {isMarkedCompleted ? (
                              <Button variant="outline" size="sm" disabled={busy} onClick={() => setDeck("unmark")}>
                                <RotateCcw data-icon="inline-start" />
                                Desmarcar terminado
                              </Button>
                            ) : (
                              (!completed || run) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onPointerEnter={() => setHoverIntent("ember")}
                                  onPointerLeave={() => setHoverIntent(null)}
                                  onClick={() => setDeck("rate")}
                                >
                                  <Trophy className="text-ember-text" data-icon="inline-start" />
                                  ¡Lo terminé!
                                </Button>
                              )
                            )}

                            {canRate && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onPointerEnter={() => setHoverIntent("ember")}
                                onPointerLeave={() => setHoverIntent(null)}
                                onClick={() => setDeck("rate")}
                              >
                                <Star className="text-ember-text" data-icon="inline-start" />
                                Calificar
                              </Button>
                            )}

                            {reachedGoal && !run && !isFinished(pick) && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => onUnfinished(game, !pick?.unfinished)}
                              >
                                {pick?.unfinished ? (
                                  <>
                                    <RotateCcw data-icon="inline-start" />
                                    Contar como terminado
                                  </>
                                ) : (
                                  <>
                                    <Hourglass data-icon="inline-start" />
                                    Aún no lo termino
                                  </>
                                )}
                              </Button>
                            )}

                            {completed && !isMain && !isSecondary && (
                              <Button
                                variant="outline"
                                size="sm"
                                className={cn(pick?.replayable && "border-ember/40 bg-ember-soft text-ember-text")}
                                disabled={busy}
                                aria-pressed={Boolean(pick?.replayable)}
                                title="Puede volver a salir en Descubrir aunque ya lo terminaste."
                                onClick={() => onReplayable(game, !pick?.replayable)}
                              >
                                <Repeat data-icon="inline-start" />
                                Volvería a jugarlo
                              </Button>
                            )}

                            {!isMain && !isSecondary && (
                              <Button variant="outline" size="sm" disabled={busy} onClick={() => onSidelined(game, true)}>
                                <Unplug data-icon="inline-start" />
                                Fuera de juego
                              </Button>
                            )}
                          </>
                        )}
                      </div>

                      {isBanned ? (
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => onClear(game)}>
                          <RotateCcw data-icon="inline-start" />
                          Quitar veto
                        </Button>
                      ) : (
                        !isMain &&
                        !isSecondary &&
                        !completed && (
                          <HoldToVetoButton
                            disabled={busy}
                            onIntentChange={(active) => setHoverIntent(active ? "veto" : null)}
                            onProgressChange={handleVetoProgress}
                            onCommit={() => onBan(game)}
                          />
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

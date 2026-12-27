import { type CSSProperties, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Target, Trophy, X } from "lucide-react";
import { cn } from "cn";
import { PosterArtwork } from "@/components/library/game-artwork";
import { Button } from "@/components/ui/button";
import { useSpatialTilt } from "@/hooks/use-spatial-tilt";
import { playSessionGoalReached, playSessionWake } from "@/lib/ceremony-audio";
import { hours, num } from "@/lib/games";
import { goalSummary } from "@/lib/goals";
import { FINISH_KEY, type ToastSession } from "@/lib/sessions";

/** Espera breve para que el usuario lea de dónde partía antes de inyectar lo jugado hoy. */
const FILL_DELAY = 680;
const FILL_TIME = 1650;
const EXIT_TIME = 360;
/** Lo que queda en pantalla al quitarle el cursor: ya se leyó. */
const LEAVE_TIME = 1500;

/** Micro-brasas / destellos que se desprenden del cabezal mientras avanza el progreso. */
const SPARKS: ReadonlyArray<{ dx: string; dy: string; delay: string; dur: string; size: string }> = [
  { dx: "-10px", dy: "-34px", delay: "0s", dur: "1.05s", size: "size-1" },
  { dx: "6px", dy: "-44px", delay: "0.22s", dur: "1.2s", size: "size-1.5" },
  { dx: "-4px", dy: "-28px", delay: "0.48s", dur: "0.95s", size: "size-1" },
  { dx: "12px", dy: "-38px", delay: "0.7s", dur: "1.15s", size: "size-1" },
  { dx: "-14px", dy: "-42px", delay: "0.92s", dur: "1.1s", size: "size-1.5" },
];

const close = (open: boolean) =>
  invoke("close_session_toast", { open }).catch((e) => console.warn("aviso de sesión:", e));

/** Va de `from` a `to` una sola vez, frenando al final; con movimiento reducido ya empieza en `to`. */
function useFill(from: number, to: number) {
  const reduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const [state, setState] = useState(() => ({
    value: reduced ? to : from,
    filling: false,
    settled: reduced || from === to,
  }));

  useEffect(() => {
    if (reduced || from === to) return;
    const start = performance.now() + FILL_DELAY;
    let frame = requestAnimationFrame(function step(now) {
      if (now < start) {
        frame = requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, (now - start) / FILL_TIME);
      const eased = 1 - (1 - t) ** 3;
      setState({
        value: from + (to - from) * eased,
        filling: t < 1,
        settled: t >= 1,
      });
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
    // Sólo al montar: cada aviso es una ventana nueva.
  }, []);

  return state;
}

/**
 * «La Estela de Sesión»: aviso sin bordes al cerrar el juego principal o secundario, en su propia ventana transparente
 * (`session_toast` en Rust). La barra parte del progreso que llevaba el juego y se llena con lo jugado.
 */
export function SessionToast({ session: s }: { session: ToastSession }) {
  const goal = s.goal_hours * 60;
  const percentOf = (minutes: number) => (goal > 0 ? (minutes / goal) * 100 : 100);
  // La barra se detiene en 100; el texto sigue contando.
  const [exactBefore, exactAfter] = [percentOf(s.minutes), percentOf(s.minutes + s.session)];
  const [before, after] = [Math.min(100, exactBefore), Math.min(100, exactAfter)];
  const reached = before < 100 && after >= 100;
  const main = s.slot === "main";

  const { value: percent, filling, settled } = useFill(before, after);
  const done = percent >= 100;
  const [hovered, setHovered] = useState(false);
  const [seen, setSeen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Con la barra aún llenándose no se acorta: el cursor pudo estar ahí por casualidad cuando salió el aviso.
  const ttl = seen && settled ? LEAVE_TIME : reached ? 15_000 : 8_000;

  const posterRef = useRef<HTMLDivElement>(null);
  const tilt = useSpatialTilt(posterRef, { maxTiltX: 10, maxTiltY: 12 });

  const goalSoundPlayed = useRef(false);

  useEffect(() => {
    playSessionWake(s.slot);
  }, [s.slot]);

  useEffect(() => {
    if (reached && done && !goalSoundPlayed.current) {
      goalSoundPlayed.current = true;
      playSessionGoalReached(s.slot);
    }
  }, [reached, done, s.slot]);

  useEffect(() => {
    if (hovered || leaving) return;
    const timer = setTimeout(() => setLeaving(true), ttl);
    return () => clearTimeout(timer);
  }, [hovered, leaving, ttl]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => close(false), EXIT_TIME);
    return () => clearTimeout(timer);
  }, [leaving]);

  const today = goalSummary(s.playtime);
  const deltaStart = Math.min(before, percent);
  const deltaWidth = Math.max(0, percent - deltaStart);
  const sessionText = `+${s.session < 60 ? `${s.session} min` : hours(s.session)} · ${num(exactBefore)} % → ${num(exactAfter)} %`;

  return (
    <div
      data-slot={s.slot}
      className="session-wake-stage pointer-events-none flex h-screen w-screen items-end justify-center overflow-hidden px-20 pb-12"
    >
      <section
        aria-label={`Sesión de ${s.name}`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => {
          setHovered(false);
          setSeen(true);
        }}
        className={cn(
          "group/wake pointer-events-auto relative flex w-full max-w-[440px] items-center gap-4 px-5 py-4 text-foreground",
          leaving && "session-wake-leaving",
        )}
      >
        {/* Velo atmosférico sin bordes: núcleo de alto contraste que muere a transparencia pura antes de tocar los límites */}
        <div
          aria-hidden="true"
          className="session-wake-veil pointer-events-none absolute -inset-x-28 -top-16 -bottom-11 -z-10"
        />

        {/* Onda romboidal Origami que se expande al aire transparente al cruzar el 100 % */}
        {reached && done && (
          <div
            aria-hidden="true"
            className="session-wake-origami-wave pointer-events-none absolute top-1/2 left-12 -z-10 size-24 rounded-md"
          />
        )}

        {/* Monolito de portada 2:3 sobresaliendo por encima del velo, sin marco */}
        <div
          className="session-wake-poster-wrap relative -mt-6 shrink-0"
          onPointerEnter={tilt.onPointerEnter}
          onPointerMove={tilt.onPointerMove}
          onPointerLeave={tilt.onPointerLeave}
        >
          <div
            aria-hidden="true"
            className="session-wake-poster-bloom pointer-events-none absolute -inset-3 -z-10 rounded-full"
          />
          <div
            ref={posterRef}
            className="session-wake-poster-card relative aspect-2/3 w-[72px] overflow-hidden rounded-xl"
          >
            <PosterArtwork appid={s.appid} name={s.name} />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_1px_0_oklch(1_0_0/0.28)]"
            />
            {reached && done && (
              <div aria-hidden="true" className="session-wake-foil pointer-events-none absolute inset-y-0 -left-1/2 w-1/2" />
            )}
          </div>
        </div>

        {/* Contenido editorial y estela de progreso */}
        <div className="min-w-0 flex-1">
          {/* `after:inset-0`: toda la estela abre SL2.0, con los botones encima. */}
          <button
            type="button"
            onClick={() => close(true)}
            className="block w-full text-left outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-2 focus-visible:after:ring-ring/65"
          >
            <div className="session-wake-rise-1 flex items-center justify-between gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 type-eyebrow",
                  main ? "text-ember-text" : "text-teal-text",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rotate-45 rounded-[1px]",
                    main ? "bg-ember shadow-[0_0_8px_var(--ember)]" : "bg-teal shadow-[0_0_8px_var(--teal)]",
                  )}
                />
                {reached && done
                  ? "¡Llegaste a tu meta!"
                  : main
                    ? "Sesión terminada · Principal"
                    : "Sesión terminada · Secundario"}
              </span>

              {before < 100 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex shrink-0 items-center type-label tabular-nums",
                    main ? "text-ember-text" : "text-teal-text",
                  )}
                >
                  {done ? (
                    <Trophy
                      className={cn(
                        "size-4 motion-reduce:animate-none",
                        reached && "animate-in zoom-in-0 spin-in-12 duration-500 ease-spring",
                      )}
                    />
                  ) : (
                    `${Math.floor(percent)} %`
                  )}
                </span>
              )}
            </div>

            <span className="session-wake-rise-2 mt-0.5 block truncate type-heading text-foreground">
              {s.name}
            </span>

            <span
              className={cn(
                "session-wake-rise-3 mt-0.5 block type-caption text-muted-foreground tabular-nums",
                settled && before < 100 && "session-wake-settled",
              )}
            >
              {sessionText}
            </span>

            {today && (
              <span className="session-wake-rise-3 mt-0.5 flex items-center gap-1 type-caption text-muted-foreground tabular-nums">
                <Target className="size-3 shrink-0" aria-hidden="true" />
                {today.day} · {today.week}
              </span>
            )}
          </button>

          {/* Barra/estela de forja con cabezal incandescente y micro-brasas */}
          {before < 100 && (
            <div
              aria-hidden="true"
              className="session-wake-rise-3 relative mt-2.5 h-1.5 w-full rounded-full bg-[var(--wake-track)]"
            >
              {/* Tramo previo (contenido) */}
              {!done && before > 0 && (
                <div
                  style={{ width: `${before}%` }}
                  className={cn(
                    "absolute inset-y-0 left-0 rounded-full",
                    main ? "bg-ember/30" : "bg-teal/30",
                  )}
                />
              )}

              {/* Tramo nuevo de la sesión (o haz completo al alcanzar la meta) */}
              <div
                style={{
                  left: done ? "0%" : `${deltaStart}%`,
                  width: done ? "100%" : `${deltaWidth}%`,
                }}
                className={cn(
                  "absolute inset-y-0 rounded-full",
                  main
                    ? "bg-gradient-to-r from-ember/85 to-ember shadow-[0_0_12px_var(--wake-accent-ember)]"
                    : "bg-gradient-to-r from-teal/85 to-teal shadow-[0_0_12px_var(--wake-accent-teal)]",
                )}
              />

              {/* Cabezal incandescente + micro-brasas al aire mientras se inyecta */}
              {percent > 0 && (
                <div
                  style={{ left: `${Math.min(100, percent)}%` }}
                  className="pointer-events-none absolute top-1/2"
                >
                  <span className="session-wake-head block size-2.5 rounded-full" />
                  {filling &&
                    SPARKS.map((spark, i) => (
                      <span
                        key={i}
                        style={
                          {
                            "--spark-dx": spark.dx,
                            "--spark-dy": spark.dy,
                            "--spark-delay": spark.delay,
                            "--spark-dur": spark.dur,
                          } as CSSProperties
                        }
                        className={cn(
                          "session-wake-spark absolute top-0 left-0 rounded-[1px]",
                          spark.size,
                        )}
                      />
                    ))}
                </div>
              )}
            </div>
          )}

          {reached && (
            <Button
              variant={main ? "ember" : "teal"}
              size="sm"
              className="relative mt-2.5 animate-in fade-in slide-in-from-bottom-2 duration-400 ease-out-expo motion-reduce:animate-none"
              onClick={() => {
                localStorage.setItem(FINISH_KEY, String(s.appid));
                close(true);
              }}
            >
              <Trophy data-icon="inline-start" />
              ¿Lo terminaste?
            </Button>
          )}
        </div>

        {/* Botón cerrar invisible en reposo para no insinuar esquinas; aparece al acercar el cursor */}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Cerrar"
          className="absolute top-3 -right-3 opacity-0 transition-opacity duration-200 group-hover/wake:opacity-75 hover:opacity-100 focus-visible:opacity-100"
          onClick={() => setLeaving(true)}
        >
          <X />
        </Button>

        {/* Horizonte de luz unificado: se enciende y se consume suavemente hacia el centro */}
        <div
          aria-hidden="true"
          className="session-wake-horizon-wrap pointer-events-none absolute bottom-0.5 left-1/2 w-3/4 -translate-x-1/2"
        >
          <div
            data-paused={hovered || leaving}
            style={{ "--wake-ttl": `${ttl}ms` } as CSSProperties}
            className="session-wake-horizon h-[1.5px] w-full rounded-full"
          />
        </div>
      </section>
    </div>
  );
}

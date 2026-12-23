import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Trophy, X } from "lucide-react";
import { cn } from "cn";
import { PosterArtwork } from "@/components/library/game-artwork";
import { Button } from "@/components/ui/button";
import { hours, num } from "@/lib/games";
import { type EndedSession, FINISH_KEY } from "@/lib/sessions";

const RADIUS = 27;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** La espera deja ver el porcentaje anterior antes de llenar el tramo de la sesión. */
const FILL_DELAY = 700;
const FILL_TIME = 1600;
const EXIT_TIME = 200;

const close = (open: boolean) =>
  invoke("close_session_toast", { open }).catch((e) => console.warn("aviso de sesión:", e));

/** Va de `from` a `to` una sola vez, frenando al final; con movimiento reducido ya empieza en `to`. */
function useFill(from: number, to: number) {
  const [value, setValue] = useState(() =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? to : from,
  );
  useEffect(() => {
    if (value === to) return;
    const start = performance.now() + FILL_DELAY;
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - start) / FILL_TIME));
      setValue(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
    // Sólo al montar: cada aviso es una ventana nueva.
  }, []);
  return value;
}

function Arc({ percent, className }: { percent: number; className: string }) {
  return (
    <circle
      cx="32"
      cy="32"
      r={RADIUS}
      fill="none"
      strokeWidth="5"
      strokeLinecap="round"
      strokeDasharray={CIRCUMFERENCE}
      strokeDashoffset={CIRCUMFERENCE * (1 - percent / 100)}
      // Con 0 % la punta redonda dejaría un punto.
      className={cn(className, percent <= 0 && "opacity-0")}
    />
  );
}

/**
 * Aviso de fin de sesión, en su propia ventana transparente en la esquina del escritorio (`session_toast` en Rust): el
 * anillo parte del progreso que llevaba el juego y se llena con lo jugado. Se cierra solo, salvo con el cursor encima.
 */
export function SessionToast({ session: s }: { session: EndedSession }) {
  const goal = s.goal_hours * 60;
  const percentOf = (minutes: number) => (goal > 0 ? Math.min(100, (minutes / goal) * 100) : 100);
  const before = percentOf(s.minutes);
  const after = percentOf(s.minutes + s.session);
  const reached = before < 100 && after >= 100;
  const main = s.slot === "main";

  const percent = useFill(before, after);
  const done = percent >= 100;
  const [hovered, setHovered] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (hovered || leaving) return;
    const timer = setTimeout(() => setLeaving(true), reached ? 15_000 : 8_000);
    return () => clearTimeout(timer);
  }, [hovered, leaving, reached]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => close(false), EXIT_TIME);
    return () => clearTimeout(timer);
  }, [leaving]);

  return (
    <div className="flex h-screen items-end overflow-hidden p-4">
      <section
        aria-label={`Sesión de ${s.name}`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={cn(
          "relative flex w-full items-center gap-3.5 rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg motion-reduce:animate-none",
          main ? "border-ember/35" : "border-teal/35",
          leaving
            ? "animate-out fade-out slide-out-to-right-8 fill-mode-forwards duration-200"
            : "animate-in fade-in slide-in-from-right-8 duration-300 ease-out-expo",
        )}
      >
        <div className="aspect-2/3 w-16 shrink-0 overflow-hidden rounded-lg">
          <PosterArtwork appid={s.appid} name={s.name} />
        </div>

        <div className="min-w-0 flex-1">
          {/* `after:inset-0`: toda la tarjeta abre la app, con los otros botones por encima. */}
          <button
            type="button"
            onClick={() => close(true)}
            className="block w-full text-left outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring/65"
          >
            <span className={cn("block type-eyebrow", main ? "text-ember-text" : "text-teal-text")}>
              {reached && done ? "¡Llegaste a tu meta!" : "Sesión terminada"}
            </span>
            <span className="block truncate type-subhead text-foreground">{s.name}</span>
            <span className="block type-caption text-muted-foreground tabular-nums">
              +{s.session < 60 ? `${s.session} min` : hours(s.session)}
              {before < 100 && ` · ${num(before)} % → ${num(after)} %`}
            </span>
          </button>
          {reached && (
            <Button
              variant={main ? "ember" : "teal"}
              size="sm"
              className="relative mt-2"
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

        <div className="relative mr-5 size-16 shrink-0" aria-hidden="true">
          <svg viewBox="0 0 64 64" className="size-full -rotate-90">
            <circle cx="32" cy="32" r={RADIUS} fill="none" strokeWidth="5" className="stroke-muted" />
            <Arc percent={percent} className={main ? "stroke-ember" : "stroke-teal"} />
            {/* Lo que ya llevaba, apagado, para que resalte lo de esta sesión; al llegar a la meta brilla entero. */}
            {!done && <Arc percent={before} className="stroke-background/55" />}
          </svg>
          <span className="absolute inset-0 grid place-items-center type-label tabular-nums">
            {done ? (
              <Trophy
                className={cn(
                  "size-6 motion-reduce:animate-none",
                  main ? "text-ember-text" : "text-teal-text",
                  reached && "animate-in zoom-in-0 spin-in-12 duration-500 ease-spring",
                )}
              />
            ) : (
              `${Math.floor(percent)} %`
            )}
          </span>
        </div>

        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Cerrar"
          className="absolute top-1.5 right-1.5"
          onClick={() => setLeaving(true)}
        >
          <X />
        </Button>
      </section>
    </div>
  );
}

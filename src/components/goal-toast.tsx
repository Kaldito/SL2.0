import { type CSSProperties, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Flame } from "lucide-react";
import { cn } from "cn";
import { playGoalZenith } from "@/lib/ceremony-audio";
import { duration, type GoalReached, goalStreak, mondayOf, weekOf } from "@/lib/goals";

/** Lo que tarda el haz en bajar hasta la estrella de hoy: ahí se enciende y suena. */
const IGNITE = 520;
const EXIT_TIME = 360;

/** La semana es la Osa Mayor, que tiene siete estrellas: el mango de lunes a miércoles y el carro de jueves a domingo. */
const STARS = [
  { letter: "L", x: 24, y: 66 },
  { letter: "M", x: 96, y: 34 },
  { letter: "X", x: 160, y: 48 },
  { letter: "J", x: 224, y: 66 },
  { letter: "V", x: 246, y: 116, below: true },
  { letter: "S", x: 350, y: 116, below: true },
  { letter: "D", x: 376, y: 48 },
];
/** Cada estrella con la siguiente, y la última con la cuarta, que cierra el carro. */
const LINES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]];

/** Un destello de cuatro puntas de radio `r`, centrado en el origen. */
const spark = (r: number) =>
  `M0 ${-r}Q${r / 7} ${-r / 7} ${r} 0Q${r / 7} ${r / 7} 0 ${r}Q${-r / 7} ${r / 7} ${-r} 0Q${-r / 7} ${-r / 7} 0 ${-r}Z`;

/**
 * «El Cenit»: aviso al cumplir la meta del día mientras se juega, en su propia ventana transparente en el borde superior del
 * monitor del juego (`goal_toast` en Rust). Los clics lo atraviesan, así que no lleva botones ni se detiene con el cursor.
 */
export function GoalToast({ reached: { day, playtime } }: { reached: GoalReached }) {
  const [leaving, setLeaving] = useState(false);
  const week = weekOf(playtime, mondayOf(day), day);
  const index = week.days.findIndex((d) => d.day === day);
  const { goal, state } = week.days[index];
  const extra = state === "extra";
  const complete = week.state === "met" && !extra;
  const streak = goalStreak(playtime, day).current;
  const lit = week.days.map((d) => d.state === "met" || d.state === "extra");
  const star = STARS[index];

  useEffect(() => {
    const timer = setTimeout(() => playGoalZenith(complete), IGNITE);
    return () => clearTimeout(timer);
  }, [complete]);

  useEffect(() => {
    const timer = setTimeout(() => setLeaving(true), complete ? 9_500 : 7_000);
    return () => clearTimeout(timer);
  }, [complete]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(
      () => void invoke("close_goal_toast").catch((e) => console.warn("aviso de la meta:", e)),
      EXIT_TIME,
    );
    return () => clearTimeout(timer);
  }, [leaving]);

  return (
    <div className="flex h-screen w-screen justify-center overflow-hidden">
      <section
        aria-label="Meta de juego"
        className={cn("relative flex w-[400px] flex-col items-center pt-6 text-center", leaving && "goal-zenith-leaving")}
        style={{ "--star-x": `${star.x}px`, "--star-y": `${star.y}px` } as CSSProperties}
      >
        {/* Sale del borde de la pantalla y muere a transparencia antes de tocar los límites de la ventana */}
        <div aria-hidden="true" className="goal-zenith-veil absolute -inset-x-[140px] top-0 -z-10 h-screen" />
        <div aria-hidden="true" className="goal-zenith-beam absolute top-0" />

        <svg
          viewBox="0 0 400 144"
          role="img"
          aria-label={`${week.met} ${week.met === 1 ? "día cumplido" : "días cumplidos"} esta semana`}
          className="h-36 w-[400px] shrink-0 overflow-visible"
        >
          {LINES.map(([a, b], i) => {
            const traced = complete || extra || (lit[a] && lit[b]);
            return (
              <line
                key={i}
                x1={STARS[a].x}
                y1={STARS[a].y}
                x2={STARS[b].x}
                y2={STARS[b].y}
                pathLength={1}
                strokeWidth={traced ? 1.75 : 1}
                className={traced ? "goal-zenith-line stroke-primary-text" : "stroke-foreground/20"}
                style={{ "--line-delay": `${IGNITE + 160 + i * (complete ? 130 : 0)}ms` } as CSSProperties}
              />
            );
          })}
          {STARS.map(({ letter, x, y, below }, i) => (
            <g key={letter} transform={`translate(${x} ${y})`}>
              {i === index && <path d={spark(22)} className="goal-zenith-wave fill-none stroke-primary-text" />}
              {lit[i] ? (
                <path
                  d={spark(i === index ? 17 : 10)}
                  className={cn("goal-zenith-star fill-primary-text", i === index && "goal-zenith-today")}
                />
              ) : (
                <circle r={3} className="fill-background stroke-muted-foreground" />
              )}
              <text
                y={(below ? 27 : -19) + (i === index ? (below ? 6 : -5) : 0)}
                textAnchor="middle"
                aria-hidden="true"
                className={cn("type-caption", i === index ? "fill-foreground font-semibold" : "fill-muted-foreground")}
              >
                {letter}
              </text>
            </g>
          ))}
        </svg>

        <div className="goal-zenith-text mt-3 flex flex-col items-center gap-0.5">
          <p className="type-title text-foreground">
            {complete ? "¡Semana cumplida!" : extra ? "¡Día extra!" : "Meta de hoy cumplida"}
          </p>
          <p className="type-label text-muted-foreground tabular-nums">
            {goal && `${duration(goal.minutes * 60)} hoy · `}
            {extra ? "Tu semana ya estaba completa" : `Semana ${week.met} de ${week.target}`}
          </p>
          {complete && (
            <p className="mt-1 inline-flex items-center gap-1 type-label text-ember-text tabular-nums">
              <Flame className="size-4 shrink-0" aria-hidden="true" />
              Racha de {streak} {streak === 1 ? "semana" : "semanas"}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

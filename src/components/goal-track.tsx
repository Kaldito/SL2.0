import { cn } from "cn";
import { goalProgress } from "@/lib/picks";

/** Barra de progreso hacia la meta de horas. Al pasarla se queda llena, con una muesca donde estaba el 100 %. */
export function GoalTrack({ minutes, goalHours, className }: { minutes: number; goalHours: number; className: string }) {
  const { fill, notch } = goalProgress(minutes, goalHours);
  return (
    <div aria-hidden="true" className="relative h-1.5 w-full overflow-hidden rounded-4xl bg-foreground/10">
      <div className={cn("h-full rounded-4xl", className)} style={{ width: `${fill}%` }} />
      {notch !== null && <span className="absolute inset-y-0 w-0.5 bg-background/90" style={{ left: `${notch}%` }} />}
    </div>
  );
}

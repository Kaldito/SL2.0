import { useId, type ReactNode } from "react";
import { cn } from "cn";
import { dayOf, type FinishedWhen, shortDay } from "@/lib/picks";

/** Un radio nativo en forma de cápsula; va dentro de un `role="radiogroup"`. */
export function PillRadio({
  name,
  checked,
  onSelect,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-4xl border px-2.5 text-[0.8125rem] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/65",
        checked
          ? "border-border-strong bg-accent text-foreground"
          : "border-border bg-card/60 text-muted-foreground hover:bg-accent",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {children}
    </label>
  );
}

const OPTIONS = [
  ["today", "Hoy"],
  ["date", "Otra fecha"],
  ["unknown", "No lo recuerdo"],
] as const;

/** «¿Cuándo lo terminaste?». Con `lastPlayed` (segundos Unix, de Steam), «Otra fecha» empieza en ese día. */
export function FinishedDateField({
  value,
  onChange,
  lastPlayed,
}: {
  value: FinishedWhen;
  onChange: (value: FinishedWhen) => void;
  lastPlayed?: number | null;
}) {
  const id = useId();
  const suggested = lastPlayed ? dayOf(lastPlayed) : "";
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card/55 px-3.5 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={id} className="type-label text-foreground">
          ¿Cuándo lo terminaste?
        </span>
        <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-1.5">
          {OPTIONS.map(([when, label]) => (
            <PillRadio
              key={when}
              name={id}
              checked={value.when === when}
              onSelect={() => onChange({ when, day: value.day || suggested })}
            >
              {label}
            </PillRadio>
          ))}
        </div>
      </div>
      {value.when === "date" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="type-caption text-muted-foreground tabular-nums">
            {lastPlayed && `Según Steam, lo jugaste por última vez el ${shortDay(lastPlayed)}.`}
          </span>
          <input
            type="date"
            aria-label="Fecha en que lo terminaste"
            value={value.day}
            max={dayOf(Date.now() / 1000)}
            onChange={(e) => onChange({ when: "date", day: e.target.value })}
            className="h-8 rounded-lg border border-input bg-background/65 px-2.5 type-body text-foreground tabular-nums outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
          />
        </div>
      )}
      {value.when === "unknown" && (
        <p className="type-caption text-muted-foreground">Quedará en «Sin fecha» de tu Diario; puedes ponérsela después.</p>
      )}
    </div>
  );
}

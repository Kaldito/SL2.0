import { cn } from "cn";

/** Interruptor de una fila de preferencias; va dentro del `<label>` que lo nombra. */
export function SwitchInput({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-4xl border border-border bg-muted transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-ring/65",
          checked && "border-primary/40 bg-primary",
        )}
      >
        <span
          className={cn(
            "pointer-events-none block size-3.5 rounded-4xl bg-background shadow-xs transition-transform duration-220 ease-[var(--ease-spring)]",
            checked ? "translate-x-4.5" : "translate-x-0.5",
          )}
        />
      </span>
    </>
  );
}

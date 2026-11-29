import { cn } from "cn";

/** Emblema minimalista propio de SL2.0 (geometría de cristal Cobalt + chispa Ember, sin marca de Valve). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-card [box-shadow:inset_0_1px_0_var(--specular),var(--elevation-xs)]",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[62%]">
        <rect
          x="3"
          y="4"
          width="11"
          height="16"
          rx="2.5"
          className="fill-primary/20 stroke-primary-text"
          strokeWidth="1.75"
        />
        <path
          d="M16.5 7.5H19A2 2 0 0 1 21 9.5V18A2 2 0 0 1 19 20H16.5"
          className="stroke-muted-foreground"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <circle cx="8.5" cy="12" r="2.25" className="fill-ember" />
      </svg>
    </div>
  );
}

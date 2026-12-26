import { cn } from "cn";
import { type Console, CONSOLES } from "@/lib/console";

/**
 * Emblemas vectoriales limpios de cada consola (sin IDs de máscara para poder repetirse libremente en listas).
 * Siempre `aria-hidden="true"` para preservar el nombre accesible exacto de botones y badges.
 */
export function ConsoleLogo({ console: c, className }: { console: Console; className?: string }) {
  if (c === "ps5") {
    return (
      <svg
        viewBox="0 0 24 18"
        fill="currentColor"
        aria-hidden="true"
        className={cn("shrink-0", className)}
      >
        {/* Monograma PlayStation: pilar vertical P + alas en perspectiva S */}
        <path d="M9.4 1.5v14.8l3.1 1.1V5.2c0-.7.3-1.1.8-.9.6.2.9.8.9 1.6v4.6c1.9.9 3.5 0 3.5-2.6 0-2.5-.9-3.9-3.3-4.7L9.4 1.5z" />
        <path d="M13.5 13.7v2.6l6.7-2.4c1.3-.5 1.8-1.3 1.5-2.1-.3-.8-1.4-1.2-3.1-.8l-5.1 1.8v.9l3.6-1.3c.7-.2 1.2-.1 1.3.2.1.3-.2.6-.9.9l-4 1.2z" />
        <path d="M2.2 13.2c-1.3.5-1.7 1.3-1.3 2 .4.7 1.6 1 3.3.5l4.2-1.5v-2.4l-4.5 1.6c-.7.2-1.2.1-1.3-.2-.1-.3.3-.6 1-.8l4.8-1.7V8.4l-6.2 2.2v2.6z" />
      </svg>
    );
  }

  if (c === "xbox") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={cn("shrink-0", className)}
      >
        {/* Esfera Xbox en 4 pétalos curvos sin máscara SVG */}
        <path d="M12 2.2c-2.2 0-4.2.7-5.8 1.9 1.8.8 4 2.1 5.8 3.6 1.8-1.5 4-2.8 5.8-3.6C16.2 2.9 14.2 2.2 12 2.2z" />
        <path d="M4.5 5.6C3.1 7.3 2.2 9.5 2.2 12c0 2.7 1.1 5.2 2.9 7-.4-2.8 1.1-6.5 4.2-9.6C7.6 7.7 5.9 6.4 4.5 5.6z" />
        <path d="M19.5 5.6c-1.4.8-3.1 2.1-4.8 3.8 3.1 3.1 4.6 6.8 4.2 9.6 1.8-1.8 2.9-4.3 2.9-7 0-2.5-.9-4.7-2.3-6.4z" />
        <path d="M12 11.7c-3 2.8-5.1 6.2-5.4 8.5 1.6 1 3.4 1.6 5.4 1.6s3.8-.6 5.4-1.6c-.3-2.3-2.4-5.7-5.4-8.5z" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      {/* Joy-Con izquierdo (contorno + stick superior) */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9.5 3H7.2C4.9 3 3 4.9 3 7.2v9.6C3 19.1 4.9 21 7.2 21h2.3c.8 0 1.5-.7 1.5-1.5v-15C11 3.7 10.3 3 9.5 3zM7.2 5h1.8v14H7.2C6 19 5 18 5 16.8V7.2C5 6 6 5 7.2 5z"
      />
      <circle cx="7.1" cy="8.5" r="1.45" />
      {/* Joy-Con derecho (sólido + stick inferior recortado) */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M14.5 3h2.3C19.1 3 21 4.9 21 7.2v9.6c0 2.3-1.9 4.2-4.2 4.2h-2.3c-.8 0-1.5-.7-1.5-1.5v-15c0-.8.7-1.5 1.5-1.5zm2.4 12.6a1.55 1.55 0 1 0 0-3.1 1.55 1.55 0 0 0 0 3.1z"
      />
    </svg>
  );
}

/**
 * Sello cromático de consola con logo y estilo característico de la plataforma.
 * Respeta tokens OKLCH en modo oscuro y claro vía `data-console`.
 */
export function ConsoleBadge({
  console: c,
  size = "sm",
  interactive = false,
  className,
}: {
  console: Console;
  size?: "xs" | "sm" | "md";
  interactive?: boolean;
  className?: string;
}) {
  return (
    <span
      data-console={c}
      className={cn(
        "console-badge inline-flex shrink-0 items-center rounded-4xl border font-medium whitespace-nowrap select-none",
        size === "xs" && "h-5 gap-1 px-2 text-[11px]",
        size === "sm" && "h-5 gap-1.5 px-2.5 type-caption",
        size === "md" && "h-6 gap-1.5 px-3 type-caption font-semibold",
        interactive && "console-badge-interactive",
        className,
      )}
    >
      <ConsoleLogo
        console={c}
        className={cn(
          size === "xs" && "size-3",
          size === "sm" && "size-3.5",
          size === "md" && "size-4",
        )}
      />
      <span>{CONSOLES[c]}</span>
    </span>
  );
}

/** Emblema grande y monocromático grabado en el cristal de la tarjeta, sin competir con la portada ni las estrellas. */
export function ConsoleWatermark({ console: c, className }: { console: Console; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "console-watermark pointer-events-none absolute right-24 top-1/2 -translate-y-1/2 text-foreground select-none sm:right-36",
        className,
      )}
    >
      <ConsoleLogo console={c} className="size-24 sm:size-28" />
    </div>
  );
}

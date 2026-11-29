import { useEffect, useMemo, useState } from "react";
import { getCurrentWindow, type Window as TauriWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { cn } from "cn";

function currentTauriWindow(): TauriWindow | null {
  if (typeof window === "undefined") return null;
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

/** Controles minimalistas de ventana para el modo frameless de Tauri (`decorations: false`). */
export function WindowControls({ className }: { className?: string }) {
  const [maximized, setMaximized] = useState(false);
  const win = useMemo(currentTauriWindow, []);

  useEffect(() => {
    if (!win) return;
    let unlisten: (() => void) | undefined;

    win.isMaximized().then(setMaximized).catch(() => {});
    win
      .onResized(() => {
        win.isMaximized().then(setMaximized).catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      unlisten?.();
    };
  }, [win]);

  if (!win) return null;

  return (
    <div
      className={cn("pointer-events-auto flex items-center gap-0.5 rounded-4xl liquid-glass p-1", className)}
      role="group"
      aria-label="Controles de ventana"
    >
      <button
        type="button"
        aria-label="Minimizar"
        onClick={() => win.minimize()}
        className="inline-flex size-7 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
      >
        <Minus className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label={maximized ? "Restaurar" : "Maximizar"}
        onClick={() => win.toggleMaximize()}
        className="inline-flex size-7 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
      >
        {maximized ? <Copy className="size-3 -scale-x-100" /> : <Square className="size-3" />}
      </button>
      <button
        type="button"
        aria-label="Cerrar"
        onClick={() => win.close()}
        className="inline-flex size-7 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-destructive-soft hover:text-destructive-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

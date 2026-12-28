import { Loader2, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BrandMark, BrandWordmark } from "@/components/brand-mark";
import { WindowControls } from "@/components/window-controls";

type AuthScreenProps = {
  loggingIn: boolean;
  busy: boolean;
  error?: string;
  dark: boolean;
  onToggleTheme: () => void;
  onLogin: () => void;
};

/** Shell no autenticado cinematográfico en Liquid Glass (compatible con ventana frameless). */
export function AuthScreen({ loggingIn, busy, error, dark, onToggleTheme, onLogin }: AuthScreenProps) {
  return (
    <div className="isolate relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-background p-6 text-foreground">
      {/* Escenario atmosférico dual (Cobalt + Ember en oscuro; Daylight Ember en claro) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(62% 340px at 50% 0%, var(--stage-ambient-primary), transparent 72%), radial-gradient(42% 280px at 50% 54%, var(--ambient-ember), transparent 75%)",
        }}
      />
      <div aria-hidden="true" className="stage-grain pointer-events-none absolute inset-0" />

      {/* Banda superior arrastrable con utilidades de cristal y controles frameless */}
      <header
        data-tauri-drag-region
        className="absolute inset-x-0 top-0 z-10 flex h-16 items-center justify-end gap-2 px-4 md:px-6"
      >
        <div className="flex items-center rounded-4xl liquid-glass p-1">
          <button
            type="button"
            aria-label={dark ? "Modo claro" : "Modo oscuro"}
            onClick={onToggleTheme}
            className="inline-flex size-7 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </div>
        <WindowControls />
      </header>

      <main className="relative flex w-full max-w-sm flex-col items-center">
        <Card variant="glass" className="w-full items-center gap-6 p-8 text-center">
          <div className="flex flex-col items-center gap-4">
            <BrandMark
              variant="hero"
              boot
              beacon={loggingIn || busy}
              reactive={false}
              className="size-18"
            />
            <div className="flex flex-col gap-1">
              <h1 className="type-display text-foreground">
                <BrandWordmark size="hero" hasMain />
              </h1>
              <p className="type-body text-muted-foreground">Tu biblioteca de PC, curada y sin ruido.</p>
            </div>
          </div>

          {loggingIn ? (
            <div className="flex w-full flex-col items-center gap-3">
              <div className="flex items-center gap-2 type-body text-foreground">
                <Loader2 className="size-4 animate-spin text-primary-text" aria-hidden="true" />
                <p>Inicia sesión en la ventana de Steam…</p>
              </div>
              {/* Sin "Recordarme" Steam pone cookies de sesión y hay que volver a entrar cada vez que se abre la app. */}
              <p className="w-full rounded-xl border border-border bg-muted/65 px-3.5 py-2.5 type-caption text-muted-foreground">
                Marca &quot;Recordarme&quot; para no tener que volver a entrar.
              </p>
            </div>
          ) : busy ? (
            <div className="flex items-center gap-2 py-2 type-body text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary-text" aria-hidden="true" />
              <p>Cargando biblioteca…</p>
            </div>
          ) : (
            <Button variant="default" size="lg" className="w-full rounded-xl" onClick={onLogin}>
              Iniciar sesión con Steam
            </Button>
          )}

          {error && (
            <p
              role="alert"
              className="w-full rounded-xl border border-destructive/25 bg-destructive-soft px-3.5 py-2.5 type-body text-destructive-text"
            >
              {error}
            </p>
          )}
        </Card>

        {/* Los términos de la Steam Web API piden que no parezca que Valve respalda la app. */}
        <p className="mt-6 text-center type-caption text-subtle-foreground">
          SL2.0 no está afiliada con Valve ni con Steam.
        </p>
      </main>
    </div>
  );
}

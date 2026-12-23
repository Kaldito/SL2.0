import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink, LogOut, Moon, Sparkles, Sun, Trophy, Volume2 } from "lucide-react";
import { cn } from "cn";
import { BrandMark, BrandWordmark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { playStarChime, setCeremonySoundEnabled, useCeremonySound } from "@/lib/ceremony-audio";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dark: boolean;
  onSetDark: (dark: boolean) => void;
  completedHours: number;
  onCompletedHoursChange: (hours: number) => void;
  shareProfile: boolean;
  onShareProfileChange: (share: boolean) => void;
  /** Abre las novedades de todas las versiones. */
  onOpenNews: () => void;
  onLogout: () => void;
};

/** Interruptor de una fila de Ajustes; va dentro del `<label>` que lo nombra. */
function SwitchInput({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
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

/** Modal flotante de preferencias en Liquid Glass (estilo Ajustes de macOS / visionOS, accesible con Ctrl+,). */
export function SettingsDialog({
  open,
  onOpenChange,
  dark,
  onSetDark,
  completedHours,
  onCompletedHoursChange,
  shareProfile,
  onShareProfileChange,
  onOpenNews,
  onLogout,
}: SettingsDialogProps) {
  const ceremonySound = useCeremonySound();
  const [autostart, setAutostart] = useState(false);

  // Se lee de Windows cada vez que se abre: también se puede apagar desde el Administrador de tareas.
  useEffect(() => {
    if (!open) return;
    invoke<boolean>("get_autostart")
      .then(setAutostart)
      .catch((e) => console.warn("inicio con Windows:", e));
  }, [open]);

  const changeAutostart = (enabled: boolean) =>
    invoke("set_autostart", { enabled })
      .then(() => setAutostart(enabled))
      .catch((e) => console.warn("inicio con Windows:", e));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(calc(100dvh-3rem),48rem)] flex-col gap-4 overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle>Ajustes</DialogTitle>
          <DialogDescription>Personaliza la apariencia y las reglas de progreso de SL2.0.</DialogDescription>
        </DialogHeader>

        <div className="-mx-6 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-1">
          <section className="flex flex-col gap-2">
            <p className="px-1 type-eyebrow text-subtle-foreground">Apariencia</p>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card/70 px-4 py-3">
              <div>
                <p className="type-label text-foreground">Tema de la interfaz</p>
                <p className="type-caption text-muted-foreground">Cristal nocturno Cobalt o alabastro claro.</p>
              </div>
              <div
                role="group"
                aria-label="Tema"
                className="flex items-center gap-0.5 rounded-4xl border border-border bg-muted/80 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={dark}
                  onClick={() => onSetDark(true)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-4xl px-2.5 type-caption font-medium transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                    dark
                      ? "bg-glass-lens text-foreground [box-shadow:var(--elevation-lens)]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Moon className="size-3.5" />
                  Oscuro
                </button>
                <button
                  type="button"
                  aria-pressed={!dark}
                  onClick={() => onSetDark(false)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-4xl px-2.5 type-caption font-medium transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                    !dark
                      ? "bg-glass-lens text-foreground [box-shadow:var(--elevation-lens)]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Sun className="size-3.5" />
                  Claro
                </button>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <p className="px-1 type-eyebrow text-subtle-foreground">Sistema</p>
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-card/70 px-4 py-3">
              <div>
                <p className="type-label text-foreground">Abrir al encender la PC</p>
                <p className="type-caption text-muted-foreground">SL2.0 se abre sola cuando inicias sesión en Windows.</p>
              </div>
              <SwitchInput checked={autostart} onChange={changeAutostart} />
            </label>
          </section>

          <section className="flex flex-col gap-2">
            <p className="px-1 type-eyebrow text-subtle-foreground">Progreso y Descubrir</p>
            <div className="divide-y divide-border rounded-xl border border-border bg-card/70">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <label htmlFor="completed-hours-input" className="type-label text-foreground">
                    Horas para contar un juego como completado
                  </label>
                  <p className="type-caption text-muted-foreground">
                    Define cuándo se habilita el logro y el filtro de sin completar.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {/* Sin controlar: así se puede borrar el campo para escribir otro número; sólo se guardan valores > 0. */}
                  <input
                    id="completed-hours-input"
                    type="number"
                    min={1}
                    step="any"
                    defaultValue={completedHours}
                    className="h-8 w-20 rounded-lg border border-input bg-background/70 px-2.5 text-right text-sm text-foreground tabular-nums outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
                    onChange={(e) => {
                      const h = e.target.valueAsNumber;
                      if (h > 0) onCompletedHoursChange(h);
                    }}
                  />
                  <span className="type-caption text-muted-foreground">h</span>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <Volume2 className="mt-0.5 size-4 shrink-0 text-ember-text" aria-hidden="true" />
                  <div>
                    <p className="type-label text-foreground">Acústica de rituales</p>
                    <p className="type-caption text-muted-foreground">
                      Armónicos cristalinos sutiles al calificar y consagrar un juego terminado.
                    </p>
                  </div>
                </div>
                <SwitchInput
                  checked={ceremonySound}
                  onChange={(next) => {
                    setCeremonySoundEnabled(next);
                    if (next) playStarChime(4.5, true);
                  }}
                />
              </label>

              {import.meta.env.DEV && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-primary-text" aria-hidden="true" />
                    <div>
                      <p className="type-label text-foreground">Probar Estela de Sesión</p>
                      <p className="type-caption text-muted-foreground">
                        Dispara la notificación real sobre el escritorio (sólo en desarrollo).
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => void invoke("preview_session_toast", { kind: "main" })}
                    >
                      Principal
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => void invoke("preview_session_toast", { kind: "secondary" })}
                    >
                      Secundario
                    </Button>
                    <Button
                      variant="ember"
                      size="xs"
                      onClick={() => void invoke("preview_session_toast", { kind: "goal" })}
                    >
                      <Trophy data-icon="inline-start" />
                      Meta 100 %
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <p className="px-1 type-eyebrow text-subtle-foreground">Cuenta y privacidad</p>
            <div className="divide-y divide-border rounded-xl border border-border bg-card/70">
              <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
                <div>
                  <p className="type-label text-foreground">Compartir mi perfil</p>
                  <p className="type-caption text-muted-foreground">
                    Los usuarios de SL2.0 verán tu biblioteca (con la de tu familia), tus horas, tu meta, tus juegos
                    elegidos, tus calificaciones y reseñas y tu historial. Al apagarlo se borra tu biblioteca del servidor.
                  </p>
                </div>
                <SwitchInput checked={shareProfile} onChange={onShareProfileChange} />
              </label>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <p className="type-label text-foreground">Aviso de privacidad</p>
                  <p className="type-caption text-muted-foreground">Qué datos guarda el servidor al unirte.</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => invoke("open_privacy")}>
                  Abrir
                  <ExternalLink data-icon="inline-end" />
                </Button>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <p className="type-label text-foreground">Sesión de Steam</p>
                  <p className="type-caption text-muted-foreground">Cierra la sesión guardada en este equipo.</p>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onLogout();
                  }}
                >
                  <LogOut data-icon="inline-start" />
                  Cerrar sesión
                </Button>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <p className="px-1 type-eyebrow text-subtle-foreground">Acerca de SL2.0</p>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card/70 px-4 py-3">
              <div>
                <p className="type-label text-foreground">Novedades</p>
                <p className="type-caption text-muted-foreground">Lo que cambió en cada actualización.</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onOpenNews();
                }}
              >
                Ver novedades
              </Button>
            </div>
          </section>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5 type-caption text-subtle-foreground">
          <div className="flex items-center gap-2.5">
            <BrandMark variant="badge" boot reactive={false} className="size-9" />
            <div className="flex flex-col">
              <BrandWordmark size="shell" className="text-sm" />
              <span>SL2.0 no está afiliada con Valve ni con Steam.</span>
            </div>
          </div>
          <span className="font-mono">Ctrl+1–4 · Ctrl+,</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { ArrowUpRight } from "lucide-react";
import type { AppView } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Release } from "@/lib/changelog";

const VIEW_LABEL: Record<AppView, string> = {
  profile: "Perfil",
  library: "Biblioteca",
  discover: "Descubrir",
  users: "Usuarios",
};

type WhatsNewDialogProps = {
  /** Vacío lo cierra. */
  releases: Release[];
  onClose: () => void;
  onOpenView: (view: AppView) => void;
};

/** Modal de novedades: aparece la primera vez que se abre una versión nueva y, con todas, desde Ajustes. */
export function WhatsNewDialog({ releases, onClose, onOpenView }: WhatsNewDialogProps) {
  return (
    <Dialog open={releases.length > 0} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Novedades de SL2.0</DialogTitle>
          <DialogDescription>Puedes volver a leerlas cuando quieras desde Ajustes.</DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-5 overflow-y-auto">
          {releases.map((release) => (
            <section key={release.version} className="flex flex-col gap-2">
              <p className="px-1 type-eyebrow text-subtle-foreground tabular-nums">Versión {release.version}</p>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card/70">
                {release.items.map((item) => (
                  <li key={item.title} className="flex flex-col gap-1 px-4 py-3">
                    <p className="type-label text-foreground">{item.title}</p>
                    <p className="type-caption text-muted-foreground">{item.body}</p>
                    {item.view && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="self-start"
                        onClick={() => {
                          onClose();
                          onOpenView(item.view!);
                        }}
                      >
                        Ir a {VIEW_LABEL[item.view]}
                        <ArrowUpRight data-icon="inline-end" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex justify-end">
          <Button onClick={onClose}>Entendido</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

import type { CSSProperties } from "react";
import {
  Ban,
  Dices,
  Flame,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { cn } from "cn";
import { RowThumbnail } from "@/components/library/game-artwork";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Action } from "@/Discover";
import { type Game, num } from "@/lib/games";
import type { SpotlightTone } from "./campaign-stage";

export type LoggedAction = { action: Action; appid: number | null; created_at: number };

/** Cómo se lee cada acción del historial, antes del nombre del juego. `null`: no es de Descubrir y no se muestra. */
export const ACTION_TEXT: Record<Action, string | null> = {
  suggest: "El Oráculo te sugirió",
  skip: "Tiraste otra vez y dejaste pasar",
  play_main: "Elegiste como principal",
  play_secondary: "Elegiste como secundario",
  ban: "Descartaste para siempre",
  complete: "Marcaste como completado",
  change: "Cambiaste de juego y soltaste",
  drop: "Dejaste de jugar",
  want_secondary: "Pediste un juego secundario",
  only_uncompleted_on: "Activaste «sólo sin completar»",
  only_uncompleted_off: "Desactivaste «sólo sin completar»",
  library_main: null,
  library_secondary: null,
};

/** `ACTION_TEXT` en tercera persona, para el historial de otro usuario. */
const OTHER_ACTION_TEXT: Record<Action, string | null> = {
  suggest: "El Oráculo le sugirió",
  skip: "Tiró otra vez y dejó pasar",
  play_main: "Eligió como principal",
  play_secondary: "Eligió como secundario",
  ban: "Descartó para siempre",
  complete: "Marcó como completado",
  change: "Cambió de juego y soltó",
  drop: "Dejó de jugar",
  want_secondary: "Pidió un juego secundario",
  only_uncompleted_on: "Activó «sólo sin completar»",
  only_uncompleted_off: "Desactivó «sólo sin completar»",
  library_main: null,
  library_secondary: null,
};

type ActionMeta = {
  tone: "ember" | "teal" | "cobalt" | "destructive";
  icon: typeof Dices;
};

const ACTION_META: Record<Action, ActionMeta> = {
  play_main: { tone: "ember", icon: Flame },
  complete: { tone: "ember", icon: Trophy },
  play_secondary: { tone: "teal", icon: Sparkles },
  want_secondary: { tone: "teal", icon: Plus },
  ban: { tone: "destructive", icon: Ban },
  drop: { tone: "destructive", icon: X },
  suggest: { tone: "cobalt", icon: Dices },
  skip: { tone: "cobalt", icon: RefreshCw },
  change: { tone: "cobalt", icon: RefreshCw },
  only_uncompleted_on: { tone: "cobalt", icon: SlidersHorizontal },
  only_uncompleted_off: { tone: "cobalt", icon: SlidersHorizontal },
  library_main: { tone: "ember", icon: Flame },
  library_secondary: { tone: "teal", icon: Sparkles },
};

const NODE_TONE_CLASSES: Record<ActionMeta["tone"], string> = {
  ember: "border-ember/40 bg-ember-soft text-ember-text",
  teal: "border-teal/40 bg-teal-soft text-teal-text",
  cobalt: "border-border-strong bg-secondary/80 text-primary-text",
  destructive: "border-destructive/30 bg-destructive-soft text-destructive-text",
};

/** Etiqueta de capítulo temporal para separar visualmente las sesiones del historial. */
function chapterLabel(epochSeconds: number, now = new Date()): string {
  const date = new Date(epochSeconds * 1000);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / 86_400_000);

  if (diffDays === 0) return "Hoy";
  if (diffDays === 1) return "Ayer";
  if (diffDays > 1 && diffDays < 7) return "Esta semana";
  return date.toLocaleDateString("es", { month: "long", year: "numeric" });
}

type VisualChronicleProps = {
  games: Game[];
  actions: LoggedAction[] | null | undefined;
  /** Es el historial de otro usuario: los textos van en tercera persona. */
  other?: boolean;
  onOpenDiscover?: () => void;
  onOpenUsers?: () => void;
  onSpotlightChange?: (appid: number, tone: SpotlightTone) => void;
  onSpotlightReset?: () => void;
};

/**
 * Crónica Visual (Historial rediseñado):
 * línea de tiempo editorial en cristal líquido con capítulos temporales, nodos codificados por color,
 * miniaturas reales de Steam y memoria cromática al pasar el cursor por cada evento.
 */
export function VisualChronicle({
  games,
  actions,
  other,
  onOpenDiscover,
  onOpenUsers,
  onSpotlightChange,
  onSpotlightReset,
}: VisualChronicleProps) {
  if (actions === undefined) {
    return (
      <Card variant="glass" className="items-center justify-center gap-3 px-6 py-10 text-center">
        <div className="size-7 animate-pulse rounded-xl border border-glass-rim bg-muted/60" aria-hidden="true" />
        <p className="type-body text-muted-foreground">Cargando historial…</p>
      </Card>
    );
  }

  if (actions === null) {
    return (
      <Card variant="glass" className="items-center justify-between gap-4 px-6 py-7 sm:flex-row">
        <div className="flex items-center gap-3.5">
          <div
            aria-hidden="true"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-glass-rim bg-secondary/75 text-primary-text"
          >
            <Users className="size-4.5" />
          </div>
          <p className="type-body text-muted-foreground">
            Únete en Usuarios para guardar tu historial de Descubrir.
          </p>
        </div>
        {onOpenUsers && (
          <Button variant="outline" size="sm" onClick={onOpenUsers} className="shrink-0">
            Ir a Usuarios
          </Button>
        )}
      </Card>
    );
  }

  const text = other ? OTHER_ACTION_TEXT : ACTION_TEXT;
  const shown = actions.filter((a) => text[a.action]);
  if (!shown.length) {
    return (
      <Card variant="glass" className="items-center justify-between gap-4 px-6 py-7 sm:flex-row">
        <div className="flex items-center gap-3.5">
          <div
            aria-hidden="true"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-ember/25 bg-ember-soft text-ember-text"
          >
            <Dices className="size-4.5" />
          </div>
          <p className="type-body text-muted-foreground">
            Todavía no {other ? "ha" : "has"} tirado el dado en Descubrir.
          </p>
        </div>
        {onOpenDiscover && (
          <Button variant="outline" size="sm" onClick={onOpenDiscover} className="shrink-0">
            Abrir Descubrir
          </Button>
        )}
      </Card>
    );
  }

  const gameMap = new Map(games.map((g) => [g.appid, g]));
  let lastChapter = "";

  return (
    <Card className="relative overflow-hidden rounded-3xl liquid-glass gap-0 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2 px-2">
        <p className="type-eyebrow text-muted-foreground">Crónica del Oráculo</p>
        <p className="type-caption text-subtle-foreground tabular-nums">
          {num(shown.length)} {shown.length === 1 ? "evento" : "eventos"}
        </p>
      </div>

      <div className="relative">
        {/* Hilo luminoso vertical de la línea de tiempo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-4 bottom-4 left-[1.1875rem] w-px bg-gradient-to-b from-ember/45 via-border-strong to-transparent"
        />

        <ol aria-label="Historial de Descubrir" className="relative flex flex-col gap-1">
          {shown.map((a, i) => {
            const meta = ACTION_META[a.action];
            const Icon = meta.icon;
            const game = a.appid !== null ? gameMap.get(a.appid) : undefined;
            const gameName = game?.name ?? (a.appid !== null ? `App ${a.appid}` : "");
            const chapter = chapterLabel(a.created_at);
            const showChapter = chapter !== lastChapter;
            lastChapter = chapter;

            const spotlightTone: SpotlightTone =
              meta.tone === "ember" ? "ember" : meta.tone === "teal" ? "teal" : "cobalt";

            return (
              <li
                key={`${a.created_at}-${a.action}-${a.appid ?? "none"}-${i}`}
                onPointerEnter={() => {
                  if (a.appid !== null) onSpotlightChange?.(a.appid, spotlightTone);
                }}
                onPointerLeave={() => {
                  if (a.appid !== null) onSpotlightReset?.();
                }}
                style={{ "--stagger-delay": `${Math.min(i, 10) * 35}ms` } as CSSProperties}
                className="profile-chronicle-item flex flex-col gap-1"
              >
                {showChapter && (
                  <div
                    aria-hidden="true"
                    className={cn(
                      "pl-11 type-eyebrow text-subtle-foreground",
                      i > 0 && "pt-2.5",
                    )}
                  >
                    {chapter}
                  </div>
                )}

                <div className="group/row flex items-center gap-3.5 rounded-2xl px-1.5 py-2 transition-colors duration-140 hover:bg-accent/65">
                  {/* Nodo codificado por semántica (div para conservar el primer <span> como texto de acción) */}
                  <div
                    aria-hidden="true"
                    className={cn(
                      "relative z-1 inline-flex size-7 shrink-0 items-center justify-center rounded-4xl border backdrop-blur-sm transition-transform duration-180 ease-[var(--ease-spring)] group-hover/row:scale-110",
                      NODE_TONE_CLASSES[meta.tone],
                    )}
                  >
                    <Icon className="size-3.5" />
                  </div>

                  {/* Primer <span> del <li>: descripción completa de la acción + nombre del juego */}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                    <span className="min-w-0 type-body text-foreground">
                      {text[a.action]}
                      {a.appid !== null && <strong className="font-medium"> {gameName}</strong>}
                    </span>

                    <time
                      dateTime={new Date(a.created_at * 1000).toISOString()}
                      className="shrink-0 type-caption text-muted-foreground tabular-nums"
                    >
                      {new Date(a.created_at * 1000).toLocaleString("es", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </div>

                  {a.appid !== null && (
                    <div className="hidden shrink-0 sm:block">
                      <RowThumbnail
                        appid={a.appid}
                        name={gameName}
                        className="h-8 w-17 rounded-lg border-glass-rim transition-transform duration-180 ease-[var(--ease-out-expo)] group-hover/row:scale-105"
                      />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </Card>
  );
}

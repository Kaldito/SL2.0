import { useMemo, useState, type CSSProperties } from "react";
import {
  Ban,
  ChevronDown,
  Dices,
  Flame,
  Layers,
  List,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { cn } from "cn";
import { PosterArtwork, RowThumbnail } from "@/components/library/game-artwork";
import { Badge } from "@/components/ui/badge";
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
  only_uncompleted_on: "Activaste el filtro de tu meta de horas",
  only_uncompleted_off: "Desactivaste el filtro de tu meta de horas",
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
  only_uncompleted_on: "Activó el filtro de su meta de horas",
  only_uncompleted_off: "Desactivó el filtro de su meta de horas",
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

type ChronicleFilter = "all" | "completed" | "picked" | "vetoed";

const RITUAL_WINDOW_SECONDS = 20 * 60;

type RitualGroup = {
  id: string;
  lead: LoggedAction;
  steps: LoggedAction[];
  rollCount: number;
  vetoedCount: number;
  trailAppIds: number[];
};

function matchesFilter(action: Action, filter: ChronicleFilter): boolean {
  if (filter === "all") return true;
  if (filter === "completed") return action === "complete";
  if (filter === "picked") return action === "play_main" || action === "play_secondary";
  return action === "ban" || action === "drop";
}

/**
 * Agrupa ráfagas de acciones ocurridas en la misma ventana (~20 min) en «Rituales» legibles:
 * el desenlace más reciente va al frente y el resto queda como «Estela de descartados» expandible.
 */
function groupIntoRituals(actions: LoggedAction[]): RitualGroup[] {
  const clusters: LoggedAction[][] = [];
  for (const act of actions) {
    const current = clusters.at(-1);
    const prev = current?.at(-1);
    const isDecisiveStart =
      current &&
      (act.action === "complete" || act.action === "play_main" || act.action === "play_secondary") &&
      current.some((s) => s.action === "complete" || s.action === "play_main" || s.action === "play_secondary");

    if (prev && Math.abs(prev.created_at - act.created_at) <= RITUAL_WINDOW_SECONDS && !isDecisiveStart) {
      current!.push(act);
    } else {
      clusters.push([act]);
    }
  }

  return clusters.map((steps, idx) => {
    // El evento protagonista es la decisión final (completar / elegir) o, si no hubo, el evento más reciente.
    const lead =
      steps.find((s) => s.action === "complete" || s.action === "play_main" || s.action === "play_secondary") ??
      steps[0];

    // Cada tirada guarda un `suggest`; el `skip` que la precede es el mismo clic y no cuenta aparte.
    const rollCount = steps.filter((s) => s.action === "suggest").length;
    let vetoedCount = 0;
    const trailSet = new Set<number>();
    for (const s of steps) {
      if (s === lead) continue;
      if (s.action === "ban" || s.action === "drop") vetoedCount += 1;
      if (s.appid !== null && s.appid !== lead.appid) trailSet.add(s.appid);
    }

    return {
      id: `${lead.created_at}-${lead.action}-${lead.appid ?? "none"}-${idx}`,
      lead,
      steps,
      rollCount,
      vetoedCount,
      trailAppIds: [...trailSet].slice(0, 5),
    };
  });
}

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
 * Rituales del Oráculo (Historial rediseñado):
 * - Barra flotante de filtros por intención (`Todo`, `Completados`, `Elegidos`, `Vetados`) y conmutador
 *   `Rituales` (agrupados por sesión con Estela de Descartados expandible) / `Cronología` (minuto a minuto).
 * - Capítulos temporales directo sobre el lienzo y memoria cromática en hover.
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
  const [filter, setFilter] = useState<ChronicleFilter>("all");
  const [grouped, setGrouped] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const text = other ? OTHER_ACTION_TEXT : ACTION_TEXT;
  const shown = useMemo(() => (actions ?? []).filter((a) => Boolean(text[a.action])), [actions, text]);
  const filteredActions = useMemo(
    () => shown.filter((a) => matchesFilter(a.action, filter)),
    [shown, filter],
  );
  const rituals = useMemo(() => groupIntoRituals(filteredActions), [filteredActions]);
  const gameMap = useMemo(() => new Map(games.map((g) => [g.appid, g])), [games]);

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

  const nameOf = (appid: number | null) =>
    appid !== null ? (gameMap.get(appid)?.name ?? `App ${appid}`) : "";

  const effectiveGrouped = grouped && filter === "all";
  let lastChapter = "";

  return (
    <div className="flex flex-col gap-6">
      {/* Barra flotante de filtros y modo Rituales / Cronología */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl liquid-glass p-3 sm:px-4">
        <div role="group" aria-label="Filtrar historial" className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "Todo"],
              ["completed", "Completados"],
              ["picked", "Elegidos"],
              ["vetoed", "Vetados"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center rounded-4xl border px-3 type-caption font-medium transition-colors duration-140 outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                filter === id
                  ? id === "vetoed"
                    ? "border-destructive/40 bg-destructive-soft text-destructive-text"
                    : "border-ember/40 bg-ember-soft text-ember-text"
                  : "border-border bg-card/55 text-muted-foreground hover:border-border-strong hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <p className="type-caption text-subtle-foreground tabular-nums">
            {effectiveGrouped
              ? `${num(rituals.length)} ${rituals.length === 1 ? "ritual" : "rituales"} · ${num(shown.length)} ${shown.length === 1 ? "evento" : "eventos"}`
              : `${num(filteredActions.length)} ${filteredActions.length === 1 ? "evento" : "eventos"}`}
          </p>

          {filter === "all" && (
            <div
              role="group"
              aria-label="Modo de visualización"
              className="inline-flex items-center rounded-4xl border border-border bg-background/55 p-0.5"
            >
              <button
                type="button"
                aria-pressed={grouped}
                onClick={() => setGrouped(true)}
                className={cn(
                  "inline-flex h-6 cursor-pointer items-center gap-1 rounded-4xl px-2.5 type-caption font-medium transition-colors",
                  grouped ? "bg-glass-lens text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Layers className="size-3" aria-hidden="true" />
                Rituales
              </button>
              <button
                type="button"
                aria-pressed={!grouped}
                onClick={() => setGrouped(false)}
                className={cn(
                  "inline-flex h-6 cursor-pointer items-center gap-1 rounded-4xl px-2.5 type-caption font-medium transition-colors",
                  !grouped ? "bg-glass-lens text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <List className="size-3" aria-hidden="true" />
                Cronología
              </button>
            </div>
          )}
        </div>
      </div>

      {filteredActions.length === 0 ? (
        <Card variant="glass" className="items-center justify-between gap-4 px-6 py-7 sm:flex-row">
          <p className="type-body text-muted-foreground">No hay eventos en esta categoría todavía.</p>
          <Button variant="outline" size="sm" onClick={() => setFilter("all")}>
            Ver todo
          </Button>
        </Card>
      ) : effectiveGrouped ? (
        <div className="relative">
          {/* Hilo luminoso vertical */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-4 bottom-4 left-[1.125rem] w-px bg-gradient-to-b from-ember/45 via-border-strong to-transparent"
          />

          <ol aria-label="Rituales del Oráculo" className="relative flex flex-col gap-2.5">
            {rituals.map((ritual, i) => {
              const { lead, steps, rollCount, vetoedCount, trailAppIds } = ritual;
              const meta = ACTION_META[lead.action];
              const Icon = meta.icon;
              const leadName = nameOf(lead.appid);
              const chapter = chapterLabel(lead.created_at);
              const showChapter = chapter !== lastChapter;
              lastChapter = chapter;
              const expanded = expandedId === ritual.id;
              const spotlightTone: SpotlightTone =
                meta.tone === "ember" ? "ember" : meta.tone === "teal" ? "teal" : "cobalt";

              return (
                <li
                  key={ritual.id}
                  onPointerEnter={() => {
                    if (lead.appid !== null) onSpotlightChange?.(lead.appid, spotlightTone);
                  }}
                  onPointerLeave={() => {
                    if (lead.appid !== null) onSpotlightReset?.();
                  }}
                  style={{ "--stagger-delay": `${Math.min(i, 10) * 30}ms` } as CSSProperties}
                  className="profile-chronicle-item flex flex-col gap-2"
                >
                  {showChapter && (
                    <div aria-hidden="true" className={cn("flex items-center gap-3 pl-11", i > 0 && "pt-3")}>
                      <span className="type-eyebrow capitalize text-subtle-foreground">{chapter}</span>
                      <div className="h-px flex-1 bg-gradient-to-r from-border-strong to-transparent" />
                    </div>
                  )}

                  <div className="flex items-start gap-3.5">
                    {/* Nodo semántico en el riel */}
                    <div
                      aria-hidden="true"
                      className={cn(
                        "relative z-1 mt-3 inline-flex size-9 shrink-0 items-center justify-center rounded-4xl border backdrop-blur-sm",
                        NODE_TONE_CLASSES[meta.tone],
                      )}
                    >
                      <Icon className="size-4" />
                    </div>

                    {/* Lámina de Ritual */}
                    <div
                      className={cn(
                        "min-w-0 flex-1 overflow-hidden rounded-2xl border bg-card/68 transition-[border-color,background-color] duration-160",
                        expanded
                          ? "border-border-strong bg-card/88"
                          : "border-border hover:border-border-strong hover:bg-card/84",
                      )}
                      style={{ boxShadow: "inset 0 1px 0 var(--specular)" }}
                    >
                      <div className="flex items-center gap-3.5 px-3.5 py-3">
                        {lead.appid !== null && (
                          <div className="h-[54px] w-9 shrink-0 overflow-hidden rounded-lg border border-glass-rim">
                            <PosterArtwork appid={lead.appid} name={leadName} />
                          </div>
                        )}

                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                            <span className="min-w-0 type-body text-foreground">
                              {text[lead.action]}
                              {lead.appid !== null && <strong className="font-semibold"> {leadName}</strong>}
                            </span>
                            <time
                              dateTime={new Date(lead.created_at * 1000).toISOString()}
                              className="shrink-0 type-caption text-subtle-foreground tabular-nums"
                            >
                              {new Date(lead.created_at * 1000).toLocaleString("es", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </time>
                          </div>

                          {/* Estela de Descartados + botón para desplegar pasos */}
                          {steps.length > 1 && (
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                {trailAppIds.length > 0 && (
                                  <div className="flex items-center gap-1" aria-label="Juegos descartados en esta sesión">
                                    {trailAppIds.map((appid) => (
                                      <div
                                        key={appid}
                                        title={nameOf(appid)}
                                        onPointerEnter={() => onSpotlightChange?.(appid, "cobalt")}
                                        onPointerLeave={() => {
                                          if (lead.appid !== null) onSpotlightChange?.(lead.appid, spotlightTone);
                                          else onSpotlightReset?.();
                                        }}
                                        className="opacity-55 saturate-40 transition-[opacity,filter,transform] duration-160 hover:scale-105 hover:opacity-100 hover:saturate-100"
                                      >
                                        <RowThumbnail appid={appid} name={nameOf(appid)} className="h-6 w-13 rounded-md border-border" />
                                      </div>
                                    ))}
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {rollCount > 0 && (
                                    <Badge variant="secondary">
                                      {num(rollCount)} {rollCount === 1 ? "tirada" : "tiradas"}
                                    </Badge>
                                  )}
                                  {vetoedCount > 0 && (
                                    <Badge variant="destructive">
                                      {num(vetoedCount)} {vetoedCount === 1 ? "vetado" : "vetados"}
                                    </Badge>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                aria-expanded={expanded}
                                onClick={() => setExpandedId((cur) => (cur === ritual.id ? null : ritual.id))}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-4xl px-2 py-0.5 type-caption text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/65 outline-none"
                              >
                                {expanded ? "Ocultar pasos" : `Ver los ${num(steps.length)} pasos`}
                                <ChevronDown
                                  aria-hidden="true"
                                  className={cn("size-3.5 transition-transform duration-180", expanded && "rotate-180")}
                                />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Cronología exacta de pasos dentro del ritual */}
                      {expanded && steps.length > 1 && (
                        <ol
                          aria-label="Pasos del ritual"
                          className="diary-scene-enter flex flex-col gap-1 border-t border-border bg-background/40 px-3.5 py-2.5"
                        >
                          {steps.map((step, sIdx) => {
                            const sMeta = ACTION_META[step.action];
                            const SIcon = sMeta.icon;
                            const sName = nameOf(step.appid);
                            return (
                              <li
                                key={`${step.created_at}-${step.action}-${step.appid ?? "none"}-${sIdx}`}
                                className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-accent/50"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <span
                                    aria-hidden="true"
                                    className={cn(
                                      "inline-flex size-5 shrink-0 items-center justify-center rounded-4xl border",
                                      NODE_TONE_CLASSES[sMeta.tone],
                                    )}
                                  >
                                    <SIcon className="size-3" />
                                  </span>
                                  <span className="truncate type-caption text-foreground">
                                    {text[step.action]}
                                    {step.appid !== null && <strong className="font-medium"> {sName}</strong>}
                                  </span>
                                </div>
                                <time
                                  dateTime={new Date(step.created_at * 1000).toISOString()}
                                  className="shrink-0 type-caption text-subtle-foreground tabular-nums"
                                >
                                  {new Date(step.created_at * 1000).toLocaleTimeString("es", { timeStyle: "short" })}
                                </time>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        /* Modo Cronología pura (minuto a minuto) */
        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-4 bottom-4 left-[1.1875rem] w-px bg-gradient-to-b from-ember/45 via-border-strong to-transparent"
          />

          <ol aria-label="Historial de Descubrir" className="relative flex flex-col gap-1">
            {filteredActions.map((a, i) => {
              const meta = ACTION_META[a.action];
              const Icon = meta.icon;
              const gameName = nameOf(a.appid);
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
                  style={{ "--stagger-delay": `${Math.min(i, 10) * 30}ms` } as CSSProperties}
                  className="profile-chronicle-item flex flex-col gap-1"
                >
                  {showChapter && (
                    <div aria-hidden="true" className={cn("pl-11 type-eyebrow capitalize text-subtle-foreground", i > 0 && "pt-2.5")}>
                      {chapter}
                    </div>
                  )}

                  <div className="group/row flex items-center gap-3.5 rounded-2xl px-1.5 py-2 transition-colors duration-140 hover:bg-card/75">
                    <div
                      aria-hidden="true"
                      className={cn(
                        "relative z-1 inline-flex size-7 shrink-0 items-center justify-center rounded-4xl border backdrop-blur-sm transition-transform duration-180 ease-[var(--ease-spring)] group-hover/row:scale-110",
                        NODE_TONE_CLASSES[meta.tone],
                      )}
                    >
                      <Icon className="size-3.5" />
                    </div>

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
      )}
    </div>
  );
}

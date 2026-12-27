import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Sparkles } from "lucide-react";
import { cn } from "cn";
import { ActiveCampaignCard, SecondarySlotPrompt } from "@/components/discover/active-campaign";
import { CandidateStage } from "@/components/discover/candidate-card";
import { OracleAltar } from "@/components/discover/oracle-die";
import { RateGameDialog } from "@/components/rate-game-dialog";
import { choosePick, RunGoalDialog } from "@/components/run-goal-dialog";
import { emitBrandPulse } from "@/lib/brand-pulse";
import { type Game, num } from "@/lib/games";
import { hasRun, needsRun, type Pick, type Slot } from "@/lib/picks";

export type { Pick, Slot };

/** Lo que se guarda en el historial del servidor; los mismos nombres que `ACTIONS` en `server/src/index.ts`. */
export type Action =
  | "suggest"
  | "skip"
  | "play_main"
  | "play_secondary"
  | "ban"
  | "complete"
  | "change"
  | "drop"
  | "want_secondary"
  | "only_uncompleted_on"
  | "only_uncompleted_off"
  | "library_main"
  | "library_secondary";

// En cola, para que lleguen al servidor en el orden en que pasaron. Sin unirse, Rust no manda nada.
let queue = Promise.resolve();
export const track = (action: Action, appid?: number) => {
  if (action === "complete") emitBrandPulse("supernova");
  else if (action === "play_main" || action === "library_main") emitBrandPulse("lock-ember");
  else if (action === "play_secondary" || action === "library_secondary") emitBrandPulse("lock-teal");
  else if (action === "suggest" || action === "skip") emitBrandPulse("oracle");
  else if (action === "ban") emitBrandPulse("veto");
  queue = queue.then(() => invoke<void>("log_action", { action, appid }).catch((e) => console.warn("historial:", e)));
};

type EclipseState = {
  slot: Slot;
  game: Game;
  origin?: { x: number; y: number };
  then?: () => void;
};

/**
 * Pestaña Descubrir — «El Oráculo Cinético»:
 * escenario espacial en 3 actos (Altar con dado 3D en Liquid Glass, Carta del Destino con
 * portada 2:3 interactiva y rastro rescatable, y Altar de Campaña Activa Principal/Secundario
 * con Modo Eclipse in-situ y Tarjeta de Legado al consagrar un juego).
 */
export function Discover({
  games,
  completedHours,
  picks: externalPicks,
  picksError,
  onPicksChange,
  onAmbientAppChange,
  finishing,
  onFinishingHandled,
}: {
  games: Game[];
  completedHours: number;
  picks?: Pick[] | null;
  picksError?: string;
  onPicksChange?: (next: Pick[] | null) => void;
  onAmbientAppChange?: (appid: number | null) => void;
  /** Abre de entrada la calificación de este juego, si sigue siendo el principal o el secundario. */
  finishing?: number;
  onFinishingHandled?: () => void;
}) {
  // `null`: todavía no se unió al servidor, que es donde se guardan. `undefined`: cargando.
  const [localPicks, setLocalPicks] = useState<Pick[] | null>();
  const [error, setError] = useState<string>();
  const [candidate, setCandidate] = useState<Game>();
  const [wantSecondary, setWantSecondary] = useState(false);
  const [skipCompleted, setSkipCompleted] = useState(() => localStorage.getItem("skipCompleted") === "true");
  const [rollCount, setRollCount] = useState(0);
  const [altarRollTrigger, setAltarRollTrigger] = useState(0);
  const [dieFace, setDieFace] = useState(6);
  const [vetoFlash, setVetoFlash] = useState(false);
  const [skippedTrail, setSkippedTrail] = useState<Game[]>([]);
  // Cámara de Consagración centrada en ventana para cerrar campaña o vuelta activa.
  const [eclipse, setEclipse] = useState<EclipseState | null>(null);
  const [promotingSecondary, setPromotingSecondary] = useState(false);
  // El candidato al que le está poniendo la meta de su vuelta antes de aceptarlo.
  const [goalFor, setGoalFor] = useState<Game | null>(null);

  const vetoTimerRef = useRef<number | undefined>(undefined);

  const controlled = onPicksChange !== undefined;
  const picks = controlled ? externalPicks : localPicks;
  const updatePicks = controlled ? onPicksChange : setLocalPicks;
  const displayError = error ?? picksError;

  /** `set_pick` con `status: null` quita el juego. Ambos comandos responden con todos los juegos elegidos. */
  const save = useCallback(
    async (cmd: "get_picks" | "set_pick", args?: { appid: number; status: Pick["status"] | null }) => {
      setError(undefined);
      try {
        updatePicks(await invoke<Pick[] | null>(cmd, args));
        return true;
      } catch (e) {
        setError(String(e));
        return false;
      }
    },
    [updatePicks],
  );

  useEffect(() => {
    if (controlled) return;
    save("get_picks");
  }, [controlled, save]);

  useEffect(() => () => window.clearTimeout(vetoTimerRef.current), []);

  const isCompleted = useCallback((g: Game) => g.playtime >= completedHours * 60, [completedHours]);
  const pickOf = (g: Game) => picks?.find((p) => p.appid === g.appid);

  /** Lo deja en `slot` (con su meta, si empieza una vuelta) y limpia la mesa. */
  const accept = async (g: Game, target: Slot, goalHours?: number) => {
    setError(undefined);
    try {
      updatePicks(await choosePick(g, target, goalHours));
      track(`play_${target}`, g.appid);
      setCandidate(undefined);
      setWantSecondary(false);
      setSkippedTrail([]);
    } catch (e) {
      setError(String(e));
    }
  };

  /** Quita el juego de su espacio. Si está en una vuelta, primero abre la Cámara de Consagración centrada en ventana. */
  const leave = async (
    g: Game,
    targetSlot: Slot,
    action: "change" | "drop",
    origin?: { x: number; y: number },
    then?: () => void,
  ) => {
    if (hasRun(pickOf(g))) {
      setEclipse({ slot: targetSlot, game: g, origin, then });
      return;
    }
    if (await save("set_pick", { appid: g.appid, status: null })) {
      track(action, g.appid);
      then?.();
    }
  };

  const inSlot = useCallback(
    (targetSlot: Slot) => {
      const p = picks?.find((item) => item.status === targetSlot);
      // Si ya no está en la biblioteca (p. ej. la familia dejó de compartirlo), sigue ocupando su lugar.
      return (
        p &&
        (games.find((g) => g.appid === p.appid) ?? {
          appid: p.appid,
          name: `App ${p.appid}`,
          owned: false,
          playtime: 0,
        })
      );
    },
    [games, picks],
  );

  const main = inSlot("main");
  const secondary = inSlot("secondary");

  useEffect(() => {
    if (!finishing || !picks) return;
    if (main?.appid === finishing) setEclipse({ slot: "main", game: main });
    else if (secondary?.appid === finishing) setEclipse({ slot: "secondary", game: secondary });
    onFinishingHandled?.();
  }, [finishing, main, onFinishingHandled, picks, secondary]);

  const slot: Slot | undefined = !main ? "main" : !secondary && wantSecondary ? "secondary" : undefined;

  const pool = useMemo(
    () =>
      games.filter((g) => {
        const pick = picks?.find((p) => p.appid === g.appid);
        // «Volvería a jugarlo» sale aunque lo haya terminado o pasado la meta, salvo que esté en juego, vetado o fuera de juego.
        if (pick?.replayable) return !pick.sidelined && (pick.status === "completed" || pick.status === "unfinished");
        // Uno marcado «No contar como completado» sale aunque haya pasado la meta.
        return (!pick || pick.status === "unfinished") && !(skipCompleted && isCompleted(g) && !pick?.unfinished);
      }),
    [games, isCompleted, picks, skipCompleted],
  );

  // Mantiene el rastro efímero limpio de juegos vetados, asignados o actualmente en mesa.
  const visibleTrail = useMemo(
    () =>
      skippedTrail
        .filter((g) => g.appid !== candidate?.appid && pool.some((p) => p.appid === g.appid))
        .slice(0, 4),
    [candidate?.appid, pool, skippedTrail],
  );

  // Ilumina el fondo ambiental con el juego en consagración, el candidato actual o el juego activo.
  useEffect(() => {
    onAmbientAppChange?.(eclipse?.game.appid ?? candidate?.appid ?? main?.appid ?? secondary?.appid ?? null);
  }, [candidate?.appid, eclipse?.game.appid, main?.appid, secondary?.appid, onAmbientAppChange]);

  const roll = useCallback((from: Game[]) => {
    const g = from[Math.floor(Math.random() * from.length)];
    setCandidate(g);
    setRollCount((c) => c + 1);
    setDieFace(Math.floor(Math.random() * 6) + 1);
    if (g) track("suggest", g.appid);
  }, []);

  const handleReroll = useCallback(() => {
    if (!candidate) return;
    track("skip", candidate.appid);
    setSkippedTrail((prev) => [candidate, ...prev.filter((item) => item.appid !== candidate.appid)].slice(0, 5));
    roll(pool.filter((g) => g.appid !== candidate.appid));
  }, [candidate, pool, roll]);

  const handleRescue = useCallback(
    (rescued: Game) => {
      if (candidate) {
        setSkippedTrail((prev) =>
          [candidate, ...prev.filter((item) => item.appid !== rescued.appid && item.appid !== candidate.appid)].slice(
            0,
            5,
          ),
        );
      } else {
        setSkippedTrail((prev) => prev.filter((item) => item.appid !== rescued.appid));
      }
      setCandidate(rescued);
      setRollCount((c) => c + 1);
      emitBrandPulse("oracle");
    },
    [candidate],
  );

  const handlePromoteSecondary = useCallback(async () => {
    if (!secondary || promotingSecondary) return;
    setPromotingSecondary(true);
    setError(undefined);
    try {
      if (await save("set_pick", { appid: secondary.appid, status: "main" })) {
        track("play_main", secondary.appid);
        setCandidate(undefined);
      }
    } finally {
      setPromotingSecondary(false);
    }
  }, [promotingSecondary, save, secondary]);

  // Atajo táctil `Espacio` para tirar / volver a tirar cuando el Oráculo está visible y no hay Eclipse activo.
  useEffect(() => {
    if (!slot || eclipse) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLButtonElement ||
        target instanceof HTMLAnchorElement ||
        (target instanceof HTMLElement && target.isContentEditable) ||
        (target instanceof Element && target.closest("[role='dialog']"))
      ) {
        return;
      }
      e.preventDefault();
      if (candidate) {
        handleReroll();
      } else if (pool.length > 0) {
        setAltarRollTrigger((n) => n + 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [candidate, eclipse, handleReroll, pool, slot]);

  if (picks === undefined && !displayError) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <span className="size-8 animate-pulse rounded-xl border border-glass-rim bg-glass-surface" aria-hidden="true" />
        <p className="type-body text-muted-foreground">Cargando…</p>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-6">
      {/* Acto III: Campaña Activa (Principal + Secundario) */}
      {(main || secondary) && (
        <div className="flex w-full flex-col gap-4">
          {main && (
            <ActiveCampaignCard
              label="Estás jugando"
              slot="main"
              game={main}
              pick={pickOf(main)}
              completedHours={completedHours}
              eclipseActiveElsewhere={Boolean(eclipse)}
              onComplete={(origin) => setEclipse({ slot: "main", game: main, origin })}
              // `pool` todavía excluye a `main`, así que no vuelve a salir en esta tirada.
              onChange={(origin) =>
                leave(main, "main", "change", origin, () => roll(pool.filter((g) => g.appid !== main.appid)))
              }
              onDrop={(origin) => leave(main, "main", "drop", origin)}
            />
          )}

          {secondary && (
            <ActiveCampaignCard
              label="Tu juego secundario"
              slot="secondary"
              game={secondary}
              pick={pickOf(secondary)}
              completedHours={completedHours}
              eclipseActiveElsewhere={Boolean(eclipse)}
              onPromoteToMain={!main && !promotingSecondary ? handlePromoteSecondary : undefined}
              onComplete={(origin) => setEclipse({ slot: "secondary", game: secondary, origin })}
              onChange={(origin) =>
                leave(secondary, "secondary", "change", origin, () => {
                  setWantSecondary(true);
                  roll(pool.filter((g) => g.appid !== secondary.appid));
                })
              }
              onDrop={(origin) => leave(secondary, "secondary", "drop", origin)}
            />
          )}

          {main && !secondary && !wantSecondary && (
            <SecondarySlotPrompt
              onInvoke={() => {
                setWantSecondary(true);
                track("want_secondary");
              }}
            />
          )}
        </div>
      )}

      {/* Actos I y II: El Oráculo Cinético (Altar 3D -> Carta del Destino) */}
      {slot && !eclipse && (
        <section data-slot={slot} className="oracle-stage flex w-full flex-col items-center gap-7 text-center">
          {/* Cabecera editorial directa sobre el lienzo */}
          <div className="flex max-w-xl flex-col items-center gap-2">
            <span className={cn("type-eyebrow", slot === "main" ? "text-ember-text" : "text-teal-text")}>
              {slot === "main" ? "Oráculo · Juego Principal" : "Oráculo · Juego Secundario"}
            </span>
            <h2 className="type-hero text-foreground">
              {slot === "main" ? "¿No sabes qué jugar?" : "Elige un juego secundario"}
            </h2>
            <p className="type-body text-muted-foreground tabular-nums">
              Deja que el azar elija entre tus {num(pool.length)} juegos{skipCompleted && " que no llegan a tu meta"}.
            </p>
          </div>

          {/* Cápsula Liquid Glass Switch para el filtro de la meta de horas */}
          <label className="group inline-flex cursor-pointer items-center gap-3 rounded-4xl liquid-glass py-1.5 pr-4 pl-2.5 type-label text-foreground select-none transition-[border-color,background-color] duration-140 hover:border-border-strong">
            <input
              type="checkbox"
              checked={skipCompleted}
              onChange={(e) => {
                setSkipCompleted(e.target.checked);
                localStorage.setItem("skipCompleted", String(e.target.checked));
                track(e.target.checked ? "only_uncompleted_on" : "only_uncompleted_off");
              }}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-4xl border border-border bg-muted transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-ring/65",
                skipCompleted && (slot === "main" ? "border-ember/40 bg-ember" : "border-teal/40 bg-teal"),
              )}
            >
              <span
                className={cn(
                  "pointer-events-none block size-3.5 rounded-4xl bg-background shadow-xs transition-transform duration-220 ease-[var(--ease-spring)]",
                  skipCompleted ? "translate-x-4.5" : "translate-x-0.5",
                )}
              />
            </span>
            <span className="text-muted-foreground transition-colors group-hover:text-foreground">
              Sólo juegos que no llegan a tu meta (menos de {num(completedHours)} h)
            </span>
          </label>

          {/* Acto II (Candidato) o Acto I (Altar del Dado 3D) */}
          {candidate ? (
            <CandidateStage
              candidate={candidate}
              pick={picks?.find((p) => p.appid === candidate.appid)}
              slot={slot}
              completedHours={completedHours}
              canSave={Boolean(picks)}
              rollCount={rollCount}
              dieFace={dieFace}
              vetoFlash={vetoFlash}
              skippedTrail={visibleTrail}
              onAccept={() =>
                needsRun(candidate, pickOf(candidate), completedHours) ? setGoalFor(candidate) : accept(candidate, slot)
              }
              onReroll={handleReroll}
              onBan={async () => {
                if (await save("set_pick", { appid: candidate.appid, status: "banned" })) {
                  track("ban", candidate.appid);
                  setVetoFlash(true);
                  window.clearTimeout(vetoTimerRef.current);
                  vetoTimerRef.current = window.setTimeout(() => setVetoFlash(false), 380);
                  setSkippedTrail((prev) => prev.filter((item) => item.appid !== candidate.appid));
                  roll(pool.filter((g) => g.appid !== candidate.appid));
                }
              }}
              onRescue={handleRescue}
            />
          ) : (
            <OracleAltar slot={slot} pool={pool} rollTrigger={altarRollTrigger} onRoll={() => roll(pool)} />
          )}

          {picks === null && (
            <p className="inline-flex max-w-lg items-center gap-2 rounded-2xl border border-border bg-card/65 px-4 py-2.5 type-caption text-muted-foreground backdrop-blur-md">
              <Sparkles className="size-3.5 shrink-0 text-ember-text" aria-hidden="true" />
              <span>
                Únete a SL2.0 en la pestaña Usuarios para guardar el juego que elijas y vetar los que no quieras.
              </span>
            </p>
          )}
        </section>
      )}

      {displayError && (
        <p
          role="alert"
          className="w-full max-w-xl rounded-xl border border-destructive/25 bg-destructive-soft px-4 py-2.5 text-center type-body text-destructive-text"
        >
          {displayError}
        </p>
      )}

      <RateGameDialog
        game={eclipse?.game ?? null}
        pick={eclipse ? pickOf(eclipse.game) : undefined}
        completedHours={completedHours}
        launchOrigin={eclipse?.origin}
        onOpenChange={(open) => !open && setEclipse(null)}
        onRated={updatePicks}
        onConsecrated={() => {
          const afterAction = eclipse?.then;
          setEclipse(null);
          afterAction?.();
        }}
      />
      <RunGoalDialog
        game={goalFor}
        defaultHours={completedHours}
        onOpenChange={(open) => !open && setGoalFor(null)}
        onConfirm={(goalHours) => {
          if (goalFor && slot) accept(goalFor, slot, goalHours);
          setGoalFor(null);
        }}
      />
    </div>
  );
}

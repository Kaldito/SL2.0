import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Ban, Dices, Plus, RefreshCw, Swords, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Game, hours, num } from "@/lib/games";
import type { Pick, Slot } from "@/lib/picks";

export type { Pick, Slot };
/** Lo que se guarda en el historial del servidor; los mismos nombres que `ACTIONS` en `server/src/index.ts`. */
type Action =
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
  queue = queue.then(() => invoke<void>("log_action", { action, appid }).catch((e) => console.warn("historial:", e)));
};

const info = (g: Game) => (
  <>
    <p className="text-2xl font-semibold">{g.name}</p>
    <p className="text-muted-foreground tabular-nums">
      {g.playtime ? `${hours(g.playtime)} jugadas` : "Sin jugar todavía"}
      {!g.owned && " · Familia"}
    </p>
  </>
);

/** Elige al azar el juego principal y uno secundario; mientras haya lugar libre se puede volver a tirar. */
export function Discover({
  games,
  completedHours,
  picks: externalPicks,
  picksError,
  onPicksChange,
}: {
  games: Game[];
  completedHours: number;
  picks?: Pick[] | null;
  picksError?: string;
  onPicksChange?: (next: Pick[] | null) => void;
}) {
  // `null`: todavía no se unió al servidor, que es donde se guardan. `undefined`: cargando.
  const [localPicks, setLocalPicks] = useState<Pick[] | null>();
  const [error, setError] = useState<string>();
  const [candidate, setCandidate] = useState<Game>();
  const [wantSecondary, setWantSecondary] = useState(false);
  const [skipCompleted, setSkipCompleted] = useState(() => localStorage.getItem("skipCompleted") === "true");

  const controlled = onPicksChange !== undefined;
  const picks = controlled ? externalPicks : localPicks;
  const updatePicks = controlled ? onPicksChange : setLocalPicks;
  const displayError = error ?? picksError;

  /** `set_pick` con `status: null` quita el juego. Ambos comandos responden con todos los juegos elegidos. */
  async function save(cmd: "get_picks" | "set_pick", args?: { appid: number; status: Pick["status"] | null }) {
    setError(undefined);
    try {
      updatePicks(await invoke<Pick[] | null>(cmd, args));
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }

  useEffect(() => {
    if (controlled) return;
    save("get_picks");
  }, [controlled]);

  const isCompleted = (g: Game) => g.playtime >= completedHours * 60;
  const inSlot = (slot: Slot) => {
    const p = picks?.find((p) => p.status === slot);
    // Si ya no está en la biblioteca (p. ej. la familia dejó de compartirlo), sigue ocupando su lugar.
    return p && (games.find((g) => g.appid === p.appid) ?? { appid: p.appid, name: `App ${p.appid}`, owned: false, playtime: 0 });
  };
  const main = inSlot("main");
  const secondary = inSlot("secondary");
  const slot: Slot | undefined = !main ? "main" : !secondary && wantSecondary ? "secondary" : undefined;
  const pool = games.filter((g) => !picks?.some((p) => p.appid === g.appid) && !(skipCompleted && isCompleted(g)));
  const roll = (from: Game[]) => {
    const g = from[Math.floor(Math.random() * from.length)];
    setCandidate(g);
    if (g) track("suggest", g.appid);
  };

  if (picks === undefined && !displayError) return <p className="text-sm text-muted-foreground">Cargando…</p>;

  const playing = (label: string, g: Game) => (
    <section aria-label={label} className="flex flex-col items-center gap-4 rounded-lg border px-8 py-6">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <div>{info(g)}</div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          disabled={!isCompleted(g)}
          onClick={async () => (await save("set_pick", { appid: g.appid, status: "completed" })) && track("complete", g.appid)}
        >
          <Trophy />
          ¡Lo terminé!
        </Button>
        <Button
          variant="outline"
          onClick={async () => {
            // `pool` todavía excluye a `g`, así que no vuelve a salir en esta tirada.
            if (await save("set_pick", { appid: g.appid, status: null })) {
              track("change", g.appid);
              if (g === secondary) setWantSecondary(true);
              roll(pool);
            }
          }}
        >
          <RefreshCw />
          Cambiar de juego
        </Button>
        <Button
          variant="outline"
          onClick={async () => (await save("set_pick", { appid: g.appid, status: null })) && track("drop", g.appid)}
        >
          <X />
          Dejar de jugarlo
        </Button>
        {g === main && !secondary && !wantSecondary && (
          <Button
            variant="outline"
            onClick={() => {
              setWantSecondary(true);
              track("want_secondary");
            }}
          >
            <Plus />
            Elegir un juego secundario
          </Button>
        )}
      </div>
      {!isCompleted(g) && (
        <p className="text-xs text-muted-foreground">Podrás marcarlo como terminado a partir de las {num(completedHours)} h.</p>
      )}
    </section>
  );

  return (
    <>
      {main && playing("Estás jugando", main)}
      {secondary && playing("Tu juego secundario", secondary)}
      {slot && (
        <section className="flex flex-col items-center gap-6">
          <div>
            <h2 className="text-2xl font-semibold">{slot === "main" ? "¿No sabes qué jugar?" : "Elige un juego secundario"}</h2>
            <p className="text-muted-foreground">
              Deja que el azar elija entre tus {num(pool.length)} juegos{skipCompleted && " sin completar"}.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={skipCompleted}
              onChange={(e) => {
                setSkipCompleted(e.target.checked);
                localStorage.setItem("skipCompleted", String(e.target.checked));
                track(e.target.checked ? "only_uncompleted_on" : "only_uncompleted_off");
              }}
            />
            Sólo juegos sin completar (menos de {num(completedHours)} h)
          </label>
          {candidate ? (
            <div aria-live="polite" className="flex flex-col items-center gap-4 rounded-lg border px-8 py-6">
              <div>{info(candidate)}</div>
              <div className="flex flex-wrap justify-center gap-2">
                {picks && (
                  <Button
                    onClick={async () => {
                      if (await save("set_pick", { appid: candidate.appid, status: slot })) {
                        track(`play_${slot}`, candidate.appid);
                        setCandidate(undefined);
                        setWantSecondary(false);
                      }
                    }}
                  >
                    <Swords />
                    ¡Me lo juego hasta el final!
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    track("skip", candidate.appid);
                    roll(pool.filter((g) => g.appid !== candidate.appid));
                  }}
                >
                  <Dices />
                  Hoy no, tira otra vez
                </Button>
                {picks && (
                  <Button
                    variant="destructive"
                    onClick={async () => {
                      if (await save("set_pick", { appid: candidate.appid, status: "banned" })) {
                        track("ban", candidate.appid);
                        roll(pool.filter((g) => g.appid !== candidate.appid));
                      }
                    }}
                  >
                    <Ban />
                    No me lo vuelvas a sugerir
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <Button size="lg" className="h-14 px-8 text-lg" disabled={!pool.length} onClick={() => roll(pool)}>
              <Dices className="size-6" />
              Elige por mí
            </Button>
          )}
          {picks === null && (
            <p className="max-w-md text-sm text-muted-foreground">
              Únete a SL2.0 en la pestaña Usuarios para guardar el juego que elijas y vetar los que no quieras.
            </p>
          )}
        </section>
      )}
      {displayError && (
        <p role="alert" className="text-sm text-destructive-text">
          {displayError}
        </p>
      )}
    </>
  );
}

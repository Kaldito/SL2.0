import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { confirm } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import { type Pick, type Slot, track } from "@/Discover";
import { type Game, hours } from "@/lib/games";

// Sin mayúsculas ni acentos, para que "pokemon" encuentre "Pokémon".
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const labels = { main: "principal", secondary: "secundario" } satisfies Record<Slot, string>;

/** La lista de juegos. Desde aquí también se elige el principal y el secundario, que se guardan en el servidor como en Descubrir. */
export function Library({
  games,
  picks: externalPicks,
  onPicksChange,
}: {
  games: Game[];
  picks?: Pick[] | null;
  onPicksChange?: (next: Pick[] | null) => void;
}) {
  // `null`: todavía no se unió al servidor y no hay dónde guardarlos. `undefined`: cargando.
  const [localPicks, setLocalPicks] = useState<Pick[] | null>();
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState("");

  const controlled = onPicksChange !== undefined;
  const picks = controlled ? externalPicks : localPicks;
  const updatePicks = controlled ? onPicksChange : setLocalPicks;

  useEffect(() => {
    if (controlled) return;
    invoke<Pick[] | null>("get_picks").then(setLocalPicks, (e) => setError(String(e)));
  }, [controlled]);

  async function choose(g: Game, slot: Slot) {
    setError(undefined);
    const current = picks?.find((p) => p.status === slot);
    const name = current && (games.find((x) => x.appid === current.appid)?.name ?? `App ${current.appid}`);
    try {
      const replace = `Tu juego ${labels[slot]} es ${name}. ¿Lo cambias por ${g.name}?`;
      if (name && !(await confirm(replace, { title: "SL2.0", kind: "warning", okLabel: "Cambiar", cancelLabel: "Cancelar" }))) return;
      // El servidor quita al que estaba en ese lugar.
      updatePicks(await invoke<Pick[] | null>("set_pick", { appid: g.appid, status: slot }));
      track(`library_${slot}`, g.appid);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <input
        type="search"
        aria-label="Buscar"
        placeholder="Buscar…"
        className="mb-2 w-full rounded-md border bg-background px-2 py-1 text-sm"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="divide-y">
        {games.filter((g) => fold(g.name).includes(fold(query.trim()))).map((g) => {
          const status = picks?.find((p) => p.appid === g.appid)?.status;
          return (
            <li key={g.appid} className="group flex items-center justify-between gap-2 py-2">
              {g.name}
              <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground tabular-nums">
                {picks &&
                  (["main", "secondary"] as const).map((slot) =>
                    status === slot ? (
                      <span key={slot} className="rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground capitalize">
                        {labels[slot]}
                      </span>
                    ) : (
                      <Button
                        key={slot}
                        variant="outline"
                        size="xs"
                        aria-label={`Elegir ${g.name} como juego ${labels[slot]}`}
                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 capitalize"
                        onClick={() => choose(g, slot)}
                      >
                        {labels[slot]}
                      </Button>
                    ),
                  )}
                {!g.owned && <span className="rounded bg-muted px-2 py-0.5 text-xs">Familia</span>}
                {hours(g.playtime)}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

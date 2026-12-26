import { useEffect, useId, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Search } from "lucide-react";
import { PillRadio } from "@/components/finished-date-field";
import { PosterArtwork } from "@/components/library/game-artwork";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { type Console, consoleGame, type ConsoleMatch, CONSOLES } from "@/lib/console";
import type { Game } from "@/lib/games";

/** Busca en IGDB un juego de consola para registrarlo en el Diario. */
export function ConsoleSearchDialog({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (game: Game) => void;
}) {
  const [console, setConsole] = useState<Console>("ps5");
  const [query, setQuery] = useState("");
  // Con la consola en la que se buscó: al cambiarla, los de la anterior ya no valen.
  const [found, setFound] = useState<{ console: Console; matches: ConsoleMatch[] }>();
  const [error, setError] = useState<string>();
  const radios = useId();
  const q = query.trim();
  const searchable = q.length > 1;

  useEffect(() => {
    if (!open || !searchable) {
      setFound(undefined);
      setError(undefined);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      invoke<ConsoleMatch[] | null>("search_console", { console, query: q }).then(
        (matches) => {
          if (!live) return;
          setFound({ console, matches: matches ?? [] });
          setError(undefined);
        },
        (e) => {
          if (!live) return;
          setFound(undefined);
          setError(String(e));
        },
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, searchable, console, q]);

  const matches = found?.console === console ? found.matches : undefined;

  function close() {
    setQuery("");
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Agregar un juego de consola</DialogTitle>
          <DialogDescription>
            SL2.0 está pensada para usarse con Steam, pero aquí también puedes registrar los juegos de consola que son
            importantes para ti. Elige dónde lo jugaste y búscalo; también salen los de generaciones anteriores.
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Consola" className="flex flex-wrap gap-1.5">
          {(Object.keys(CONSOLES) as Console[]).map((c) => (
            <PillRadio key={c} name={radios} checked={console === c} onSelect={() => setConsole(c)}>
              {CONSOLES[c]}
            </PillRadio>
          ))}
        </div>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground"
          />
          <input
            type="search"
            aria-label="Buscar juego de consola"
            value={query}
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar juego…"
            className="h-9 w-full rounded-xl border border-input bg-background/65 pr-3 pl-9 type-body text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/65"
          />
        </div>

        {error ? (
          <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
            {error}
          </p>
        ) : matches?.length ? (
          <ul aria-label="Resultados" className="flex h-64 flex-col gap-1 overflow-y-auto pr-1">
            {matches.map(({ year, ...match }) => {
              const game = consoleGame({ ...match, console });
              return (
                <li key={game.appid}>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onSelect(game);
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors duration-120 hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-ring/65 outline-none"
                  >
                    <div className="h-11 w-[30px] shrink-0 overflow-hidden rounded-md border border-glass-rim">
                      <PosterArtwork appid={game.appid} name={game.name} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate type-label text-foreground">{game.name}</p>
                      {year && <p className="type-caption text-subtle-foreground tabular-nums">{year}</p>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status" className="flex h-64 items-center justify-center type-caption text-muted-foreground">
            {!searchable ? "Escribe el nombre del juego." : matches ? "Sin coincidencias en esta consola." : "Buscando…"}
          </p>
        )}

        <p className="type-caption text-subtle-foreground">Datos y portadas de IGDB.com</p>
      </DialogContent>
    </Dialog>
  );
}

import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RowThumbnail } from "@/components/library/game-artwork";
import { SLOT_LABELS } from "@/components/library/library-types";
import { SwitchInput } from "@/components/switch-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { type Game, hours, num } from "@/lib/games";
import type { Pick } from "@/lib/picks";

/** La meta de horas de ahora, la nueva y los juegos que cambian (`changedByGoal`). */
export type GoalChange = { from: number; to: number; games: Game[] };

type GoalChangeProps = {
  change: GoalChange;
  picks: Pick[] | null | undefined;
  onPicksChange: (next: Pick[] | null) => void;
  onConfirm: (hours: number) => void;
};

/** Se monta al abrirlo: cada vez empieza con todos los juegos contando como completados. */
function GoalChangeForm({ change: { from, to, games }, picks, onPicksChange, onConfirm }: GoalChangeProps) {
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const raising = to > from;
  const changed = [...games].sort((a, b) => b.playtime - a.playtime);
  const one = changed.length === 1;
  const pickOf = (g: Game) => picks?.find((p) => p.appid === g.appid);
  /** Por qué no se puede conservar: marcarlo como terminado le quitaría el estado que ya tiene. */
  const locked = (g: Game) => {
    const status = pickOf(g)?.status;
    if (!raising) return null;
    if (status === "main" || status === "secondary") return `Es tu ${SLOT_LABELS[status]}: sigue la meta nueva`;
    return status === "banned" ? "Está vetado: sigue la meta nueva" : null;
  };
  const choices = picks ? changed.filter((g) => !locked(g)) : [];
  const allOff = choices.every((g) => off.has(g.appid));

  const toggle = (appid: number, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(appid);
    else next.add(appid);
    setOff(next);
  };

  async function confirm() {
    setError(undefined);
    // Al subirla se guardan los que conserva; al bajarla, los que no quiere contar.
    const appids = choices.filter((g) => off.has(g.appid) !== raising).map((g) => g.appid);
    if (!appids.length) return onConfirm(to);
    setBusy(true);
    try {
      const next = await invoke<Pick[] | null>("mark_picks", { status: raising ? "completed" : "unfinished", appids });
      onPicksChange(next);
      if (next) onConfirm(to);
      else setError("Tu sesión en SL2.0 caducó y no se guardó nada. Vuelve a unirte en Usuarios.");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader className="shrink-0 pr-8">
        <DialogTitle>
          Tu meta pasa de {num(from)} a {num(to)} h
        </DialogTitle>
        <DialogDescription>
          {raising
            ? `${one ? "1 juego ya no llega" : `${num(changed.length)} juegos ya no llegan`} a la meta.`
            : `${one ? "1 juego llega a la meta y contará como completado" : `${num(changed.length)} juegos llegan a la meta y contarán como completados`}.`}{" "}
          {choices.length > 0 &&
            (raising
              ? "Los que dejes activados quedan marcados como terminados."
              : "Desactiva los que no quieras contar.")}
        </DialogDescription>
      </DialogHeader>

      {picks ? (
        choices.length > 1 && (
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            disabled={busy}
            onClick={() => setOff(allOff ? new Set() : new Set(choices.map((g) => g.appid)))}
          >
            {allOff ? "Activar todos" : "Desactivar todos"}
          </Button>
        )
      ) : (
        <p className="shrink-0 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 type-caption text-muted-foreground">
          {picks === null
            ? "Únete en Usuarios para elegir cuáles cuentan como completados."
            : "No se pudieron cargar tus juegos elegidos, así que ahora no puedes escoger cuáles cuentan."}
        </p>
      )}

      <ul
        aria-label="Juegos que cambian"
        className="min-h-0 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card/70"
      >
        {changed.map((g) => {
          const reason = locked(g);
          const info = (
            <>
              <RowThumbnail appid={g.appid} name={g.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate type-label text-foreground">{g.name}</span>
                <span className="block type-caption text-muted-foreground tabular-nums">
                  {hours(g.playtime)}
                  {reason && ` · ${reason}`}
                </span>
              </span>
            </>
          );
          return (
            <li key={g.appid}>
              {picks && !reason ? (
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
                  {info}
                  <SwitchInput checked={!off.has(g.appid)} onChange={(on) => toggle(g.appid, on)} />
                </label>
              ) : (
                <div className="flex items-center gap-3 px-3 py-2">{info}</div>
              )}
            </li>
          );
        })}
      </ul>

      {error && (
        <p role="alert" className="shrink-0 rounded-lg bg-destructive-soft px-3 py-2 type-caption text-destructive-text">
          {error}
        </p>
      )}

      <DialogFooter className="shrink-0">
        <DialogClose render={<Button variant="outline" disabled={busy} />}>Cancelar</DialogClose>
        <Button disabled={busy} onClick={confirm}>
          Cambiar meta
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Antes de cambiar la meta de horas: muestra los juegos que dejan de contar como completados (al subirla) o que empiezan a
 * contar (al bajarla) y deja elegir cuáles cuentan. Cerrarlo sin confirmar deja la meta como estaba.
 */
export function GoalChangeDialog({
  change,
  onCancel,
  ...props
}: Omit<GoalChangeProps, "change"> & { change: GoalChange | null; onCancel: () => void }) {
  // Mientras se anima el cierre `change` ya es `null`: sigue mostrando el último.
  const [last, setLast] = useState(change);
  if (change && change !== last) setLast(change);
  const shown = change ?? last;
  return (
    <Dialog open={Boolean(change)} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="flex max-h-[min(calc(100dvh-3rem),40rem)] flex-col overflow-hidden">
        {shown && <GoalChangeForm change={shown} {...props} />}
      </DialogContent>
    </Dialog>
  );
}

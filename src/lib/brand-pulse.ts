import { useSyncExternalStore } from "react";

export type BrandPulseKind = "supernova" | "lock-ember" | "lock-teal" | "oracle" | "veto";

export type BrandPulse = {
  id: number;
  kind: BrandPulseKind;
};

type Listener = () => void;

let currentPulse: BrandPulse | null = null;
let sequence = 0;
const listeners = new Set<Listener>();

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return currentPulse;
}

/**
 * Emite un pulso cinético global hacia `BrandMark` y `BrandLockup` (supernova al completar un juego,
 * encaje magnético al fijar Principal/Secundario, golpe sincronizado con el Dado del Oráculo o temblor de veto)
 * sin provocar re-renders en `App`, `Library`, `Profile` ni `Discover`.
 */
export function emitBrandPulse(kind: BrandPulseKind) {
  sequence += 1;
  currentPulse = { id: sequence, kind };
  for (const listener of listeners) listener();
}

export function resetBrandPulse() {
  currentPulse = null;
  for (const listener of listeners) listener();
}

export function useBrandPulse() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

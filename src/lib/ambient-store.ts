import { useSyncExternalStore } from "react";

type Listener = () => void;

let currentAppId: number | null = null;
const listeners = new Set<Listener>();

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return currentAppId;
}

/**
 * Almacén mínimo para el `appid` del fondo ambiental (`AmbientBackdrop`).
 * Evita re-renderizar `App`, `AppShell` y toda la rejilla de `Library` cada vez que
 * el usuario pasa el cursor sobre una portada o cambia el candidato en Descubrir.
 */
export function setAmbientApp(appid: number | null) {
  if (currentAppId === appid) return;
  currentAppId = appid;
  for (const listener of listeners) listener();
}

export function useAmbientApp() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

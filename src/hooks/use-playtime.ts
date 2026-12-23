import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Playtime } from "@/lib/goals";

/** Las metas de juego y lo jugado cada día. `joined`: si ya se unió al servidor, que es quien los guarda. */
export function usePlaytime(joined: boolean) {
  // `null`: no se ha unido. `undefined`: cargando.
  const [playtime, setPlaytime] = useState<Playtime | null>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!joined) {
      setPlaytime(undefined);
      setError(undefined);
      return;
    }
    let active = true;
    const show = (next: Playtime | null) => {
      if (!active) return;
      setPlaytime(next);
      setError(undefined);
    };
    const load = () =>
      invoke<Playtime | null>("get_playtime").then(show, (e) => {
        if (active) setError(String(e));
      });
    void load();
    // Rust lo manda mientras juegas y al cerrar el juego.
    const unlisten = listen<Playtime>("playtime", ({ payload }) => show(payload));
    unlisten.catch((e) => console.warn("meta de juego:", e));
    // Al volver a la app pudo cambiar el día, o pudo jugar en otra computadora.
    window.addEventListener("focus", load);
    return () => {
      active = false;
      window.removeEventListener("focus", load);
      void unlisten.then((stop) => stop()).catch(() => {});
    };
  }, [joined]);

  return { playtime, error, setPlaytime };
}

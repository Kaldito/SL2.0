import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Pick } from "@/lib/picks";

/** Estado compartido de los juegos elegidos en el servidor (`ActivePickDock`, `Library` y `Discover`). */
export function usePicks(enabled: boolean) {
  // `null`: todavía no se unió al servidor. `undefined`: cargando o sin sesión.
  const [picks, setPicks] = useState<Pick[] | null>();
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    setError(undefined);
    try {
      setPicks(await invoke<Pick[] | null>("get_picks"));
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setPicks(undefined);
      setError(undefined);
      return;
    }
    let active = true;
    setError(undefined);
    invoke<Pick[] | null>("get_picks").then(
      (next) => {
        if (active) setPicks(next);
      },
      (e) => {
        if (active) setError(String(e));
      },
    );
    return () => {
      active = false;
    };
  }, [enabled]);

  return { picks, error, setPicks, refresh };
}

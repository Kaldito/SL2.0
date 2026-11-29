import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";

type User = { steam_id: string; persona_name: string; avatar_url: string | null };

/** Los usuarios registrados en el servidor. Quien todavía no se unió ve el botón para hacerlo. */
export function Users({ onJoined }: { onJoined?: () => void } = {}) {
  // `null`: este usuario de Steam todavía no se unió.
  const [users, setUsers] = useState<User[] | null>();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string>();

  async function load() {
    setError(undefined);
    try {
      setUsers(await invoke<User[] | null>("list_users"));
    } catch (e) {
      setError(String(e));
    }
  }

  async function join() {
    setJoining(true);
    try {
      await invoke("register");
      await load();
      onJoined?.();
    } catch (e) {
      setError(String(e));
    } finally {
      setJoining(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="text-base">
      {users ? (
        <>
          <h1 className="mb-4 text-lg font-semibold">Usuarios · {users.length}</h1>
          <ul className="divide-y">
            {users.map((u) => (
              <li key={u.steam_id} className="flex items-center gap-3 py-2">
                {u.avatar_url && <img src={u.avatar_url} alt="" className="size-8 rounded" />}
                {u.persona_name}
              </li>
            ))}
          </ul>
        </>
      ) : users === null ? (
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <div>
            <h2 className="text-2xl font-semibold">Únete a SL2.0</h2>
            <p className="max-w-md text-muted-foreground">
              Al unirte guardamos tu SteamID, tu nombre y tu avatar de Steam, cuándo te uniste y los juegos que elijas en
              Descubrir. Los demás usuarios verán tu nombre y tu avatar en esta lista.
            </p>
          </div>
          <Button onClick={join} disabled={joining}>
            {joining ? "Confirma en la ventana de Steam…" : "Unirme con Steam"}
          </Button>
          <Button variant="link" onClick={() => invoke("open_privacy")}>
            Aviso de privacidad
          </Button>
        </div>
      ) : (
        !error && <p className="text-sm text-muted-foreground">Cargando usuarios…</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

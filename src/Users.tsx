import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LoggedAction } from "@/components/profile/visual-chronicle";
import type { ConsoleRun } from "@/lib/console";
import type { Game } from "@/lib/games";
import type { Pick } from "@/lib/picks";
import { Profile } from "@/Profile";

type User = { steam_id: string; persona_name: string; avatar_url: string | null };

/** Lo que otro usuario comparte al activar «Compartir mi perfil» en Ajustes. */
type SharedProfile = {
  completed_hours: number;
  games: Game[];
  picks: Pick[];
  actions: LoggedAction[];
  console: ConsoleRun[];
};

/** El perfil de otro usuario, con sus completados según sus propias horas. */
function UserProfile({ user, onBack }: { user: User; onBack: () => void }) {
  // `null`: no comparte su perfil.
  const [shared, setShared] = useState<SharedProfile | null>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    invoke<SharedProfile | null>("get_user_profile", { steamid: user.steam_id }).then(setShared, (e) =>
      setError(String(e)),
    );
  }, [user.steam_id]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Button variant="ghost" size="sm" onClick={onBack} className="self-start">
        <ArrowLeft data-icon="inline-start" />
        Usuarios
      </Button>
      {shared ? (
        <Profile
          games={shared.games}
          picks={shared.picks}
          completedHours={shared.completed_hours}
          other={{ profile: { name: user.persona_name, avatar: user.avatar_url ?? "" }, actions: shared.actions, console: shared.console }}
        />
      ) : shared === null ? (
        <p className="type-body text-muted-foreground">{user.persona_name} todavía no comparte su perfil.</p>
      ) : (
        !error && <p className="text-sm text-muted-foreground">Cargando perfil…</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Los demás usuarios registrados; al elegir uno se ve su perfil. Quien todavía no se unió ve el botón para hacerlo. */
export function Users({ onJoined, sharing = false }: { onJoined?: () => void; sharing?: boolean } = {}) {
  // `null`: este usuario de Steam todavía no se unió.
  const [users, setUsers] = useState<User[] | null>();
  const [selected, setSelected] = useState<User>();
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

  if (selected) return <UserProfile user={selected} onBack={() => setSelected(undefined)} />;

  return (
    <div className="text-base">
      {users ? (
        <>
          <h1 className="mb-1 text-lg font-semibold">Usuarios · {users.length}</h1>
          {!sharing && (
            <p className="mb-3 text-sm text-muted-foreground">
              Los demás no pueden ver tu perfil. Actívalo en Ajustes con «Compartir mi perfil».
            </p>
          )}
          <ul className="mt-3 divide-y">
            {users.map((u) => (
              <li key={u.steam_id}>
                <button
                  type="button"
                  onClick={() => setSelected(u)}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors duration-120 hover:bg-accent/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                >
                  {u.avatar_url && <img src={u.avatar_url} alt="" className="size-8 rounded" />}
                  {u.persona_name}
                </button>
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
              Descubrir, con las calificaciones y reseñas de los que termines. Los demás usuarios verán tu nombre y tu avatar en esta lista.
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

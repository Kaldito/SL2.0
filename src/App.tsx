import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";

type Game = { appid: number; name: string; owned: boolean };

function App() {
  const [loggingIn, setLoggingIn] = useState(false);
  const [games, setGames] = useState<Game[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(true);

  async function load(signIn: () => Promise<boolean>) {
    setError(undefined);
    setBusy(true);
    try {
      if (await signIn()) setGames(await invoke<Game[]>("get_library"));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoggingIn(false);
      setBusy(false);
    }
  }

  const login = () =>
    load(async () => {
      setLoggingIn(true);
      await invoke("login");
      setLoggingIn(false);
      return true;
    });

  // Al abrir la app retoma la sesión guardada; si no hay, se queda el botón de login.
  useEffect(() => {
    load(() => invoke<boolean>("restore_session"));
  }, []);

  if (games) {
    return (
      <main className="min-h-screen bg-background p-6 text-foreground">
        <h1 className="mb-4 text-lg font-semibold">Biblioteca · {games.length} juegos</h1>
        <ul className="divide-y">
          {games.map((g) => (
            <li key={g.appid} className="flex items-center justify-between py-2">
              {g.name}
              {!g.owned && <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">Familia</span>}
            </li>
          ))}
        </ul>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background text-foreground">
      {loggingIn ? (
        <>
          <p className="text-sm text-muted-foreground">Inicia sesión en la ventana de Steam…</p>
          {/* Sin "Recordarme" Steam pone cookies de sesión y hay que volver a entrar cada vez que se abre la app. */}
          <p className="text-xs text-muted-foreground">Marca "Recordarme" para no tener que volver a entrar.</p>
        </>
      ) : busy ? (
        <p className="text-sm text-muted-foreground">Cargando biblioteca…</p>
      ) : (
        <Button onClick={login}>Iniciar sesión con Steam</Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </main>
  );
}

export default App;

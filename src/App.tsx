import { useEffect, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";

type Game = { appid: number; name: string; owned: boolean };

function App() {
  const [qr, setQr] = useState<string>();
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
      setQr(undefined);
      setBusy(false);
    }
  }

  const login = () =>
    load(async () => {
      await invoke("login", { onQr: new Channel<string>(setQr) });
      setQr(undefined);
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
      {qr ? (
        <>
          {/* El QR necesita fondo claro para escanearse, también en modo oscuro. */}
          <div className="rounded-lg bg-white p-4">
            <QRCodeSVG value={qr} size={208} title="QR de inicio de sesión de Steam" />
          </div>
          <p className="text-sm text-muted-foreground">Escanéalo con la app de Steam en tu celular</p>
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

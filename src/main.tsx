import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { SessionToast } from "./components/session-toast";
import type { ToastSession } from "./lib/sessions";
import "./index.css";

// Antes del render para que no parpadee el tema claro (Dark-first).
document.documentElement.classList.toggle("dark", localStorage.getItem("theme") !== "light");

// Rust la pone en la ventana del aviso de fin de sesión, que es transparente y sólo muestra eso.
const session = (window as { __SESSION__?: ToastSession }).__SESSION__;
if (session) document.body.style.background = "transparent";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    {session ? <SessionToast session={session} /> : <App />}
  </StrictMode>,
);

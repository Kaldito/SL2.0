import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { GoalToast } from "./components/goal-toast";
import { SessionToast } from "./components/session-toast";
import { blockBrowserUi } from "./lib/browser-ui";
import type { GoalReached } from "./lib/goals";
import type { ToastSession } from "./lib/sessions";
import "./index.css";

// En desarrollo se quedan, para recargar e inspeccionar.
if (import.meta.env.PROD) blockBrowserUi();

// Antes del render para que no parpadee el tema claro (Dark-first).
document.documentElement.classList.toggle("dark", localStorage.getItem("theme") !== "light");

// Rust pone una de las dos en la ventana de cada aviso (fin de sesión o meta cumplida), que es transparente y sólo muestra eso.
const { __SESSION__: session, __GOAL__: goal } = window as { __SESSION__?: ToastSession; __GOAL__?: GoalReached };
if (session || goal) document.body.style.background = "transparent";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    {session ? <SessionToast session={session} /> : goal ? <GoalToast reached={goal} /> : <App />}
  </StrictMode>,
);

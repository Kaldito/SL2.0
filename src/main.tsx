import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// Antes del render para que no parpadee el tema claro (Dark-first).
document.documentElement.classList.toggle("dark", localStorage.getItem("theme") !== "light");

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

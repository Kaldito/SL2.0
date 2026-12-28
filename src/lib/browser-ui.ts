// Atajos de WebView2 que no pintan nada en la app: recargar, imprimir, descargas, guardar, buscar y navegar con el cursor.
const CTRL_KEYS = ["r", "p", "j", "s", "f", "g"];
const FUNCTION_KEYS = ["F3", "F5", "F7"];

/** Quita el menú del clic derecho y los atajos del navegador. Los atajos propios (Ctrl+F en Biblioteca) siguen funcionando. */
export function blockBrowserUi() {
  window.addEventListener("contextmenu", (e) => {
    // En los textos largos se queda, para pegar y corregir la ortografía.
    if (!(e.target instanceof HTMLTextAreaElement)) e.preventDefault();
  });
  window.addEventListener("keydown", (e) => {
    // Con Alt no: Ctrl+Alt es AltGr, que escribe caracteres.
    const ctrl = e.ctrlKey && !e.altKey && CTRL_KEYS.includes(e.key.toLowerCase());
    if (ctrl || FUNCTION_KEYS.includes(e.key)) e.preventDefault();
  });
}

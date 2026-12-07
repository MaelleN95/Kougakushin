import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
// Polices embarquées (D96) : l'application doit marcher hors ligne, donc pas de Google Fonts.
// Chaque fichier CSS déclare la police par plages de caractères : seules les plages affichées sont chargées.
import "@fontsource/zen-kaku-gothic-new/400.css";
import "@fontsource/zen-kaku-gothic-new/500.css";
import "@fontsource/zen-kaku-gothic-new/700.css";
import "@fontsource/zen-old-mincho/700.css";

// Menu du clic droit (D162 A) : celui de WebView2 (Recharger, Enregistrer sous, Imprimer...)
// n'a rien à faire dans l'appli et ne peut pas être stylé. On le garde seulement dans les
// champs de saisie, où couper, copier et coller servent. Les outils de développement restent
// accessibles par F12 / Ctrl Maj I pendant le développement.
document.addEventListener("contextmenu", (event) => {
  const target = event.target;
  const editable =
    target instanceof HTMLElement && (target.closest("input, textarea") !== null || target.isContentEditable);
  if (!editable) event.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

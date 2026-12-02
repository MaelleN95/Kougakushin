import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
// Polices embarquées (D96) : l'application doit marcher hors ligne, donc pas de Google Fonts.
// Chaque fichier CSS déclare la police par plages de caractères : seules les plages affichées sont chargées.
import "@fontsource/zen-kaku-gothic-new/400.css";
import "@fontsource/zen-kaku-gothic-new/500.css";
import "@fontsource/zen-kaku-gothic-new/700.css";
import "@fontsource/zen-old-mincho/700.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Application du thème (D82) : pose data-theme="dark" ou "light" sur <html>, que lit App.css.
// "system" suit Windows (prefers-color-scheme) et se met à jour si Windows change de mode.

import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Theme } from "./types";

const lightQuery = window.matchMedia("(prefers-color-scheme: light)");

function followSystem() {
  document.documentElement.dataset.theme = lightQuery.matches ? "light" : "dark";
}

// Barre de titre Windows (D163 A) : même mode que l'appli. null = suivre Windows.
// Hors de Tauri (aperçu dans un navigateur), il n'y a pas de fenêtre native : on ne fait rien.
// Un échec ne touche que la couleur de la barre : on le signale dans la console sans bloquer.
function applyWindowTheme(theme: Theme) {
  if (!("__TAURI_INTERNALS__" in window)) return;
  getCurrentWindow()
    .setTheme(theme === "system" ? null : theme)
    .catch((e) => console.warn("Thème de la barre de titre non appliqué :", e));
}

export function applyTheme(theme: Theme) {
  applyWindowTheme(theme);
  // On retire l'écoute à chaque appel : elle ne sert qu'au thème "system".
  lightQuery.removeEventListener("change", followSystem);
  if (theme === "system") {
    followSystem();
    lightQuery.addEventListener("change", followSystem);
  } else {
    document.documentElement.dataset.theme = theme;
  }
}

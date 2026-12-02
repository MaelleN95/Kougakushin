// Application du thème (D82) : pose data-theme="dark" ou "light" sur <html>, que lit App.css.
// "system" suit Windows (prefers-color-scheme) et se met à jour si Windows change de mode.

import type { Theme } from "./types";

const lightQuery = window.matchMedia("(prefers-color-scheme: light)");

function followSystem() {
  document.documentElement.dataset.theme = lightQuery.matches ? "light" : "dark";
}

export function applyTheme(theme: Theme) {
  // On retire l'écoute à chaque appel : elle ne sert qu'au thème "system".
  lightQuery.removeEventListener("change", followSystem);
  if (theme === "system") {
    followSystem();
    lightQuery.addEventListener("change", followSystem);
  } else {
    document.documentElement.dataset.theme = theme;
  }
}

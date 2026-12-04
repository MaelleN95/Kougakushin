// Réglages d'affichage partagés par tous les écrans : furigana, romaji, sens des kanji au
// survol. Un petit magasin hors de React : api.ts publie chaque réglage lu ou enregistré, et
// les composants s'y abonnent avec useDisplay() (useSyncExternalStore : React redessine les
// abonnés à chaque publication, comme un store Pinia ou un EventEmitter côté Node).

import { useSyncExternalStore } from "react";
import type { Settings } from "./types";

export type Display = { furigana: boolean; romaji: boolean; hints: boolean };

// Valeurs par défaut des réglages, en attendant la première lecture.
let current: Display = { furigana: true, romaji: false, hints: true };
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Renvoie les réglages reçus, pour s'enchaîner dans api.ts.
export function publishSettings(settings: Settings): Settings {
  current = { furigana: settings.show_furigana, romaji: settings.show_romaji, hints: settings.kanji_hints };
  listeners.forEach((listener) => listener());
  return settings;
}

export function useDisplay(): Display {
  return useSyncExternalStore(subscribe, () => current);
}

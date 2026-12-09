// Affichage des phrases japonaises de l'IA (D59). L'IA écrit avec une espace entre chaque mot
// (D10), dont le garde-fou a besoin ; le réglage "sans espaces" ne change que l'affichage.

import { useEffect, useState } from "react";
import { api } from "./api";

// Espaces entre deux caractères japonais seulement : kana, kanji, ponctuation japonaise
// (。、「」) et caractères pleine largeur (？！). Un texte français (une correction en français,
// une explication) reste intact, même passé par cette fonction.
// (?<=...) et (?=...) : regardent le caractère d'avant et d'après sans le remplacer.
const SPACE_BETWEEN_JAPANESE =
  /(?<=[　-ヿ㐀-䶿一-鿿＀-￯])\s+(?=[　-ヿ㐀-䶿一-鿿＀-￯])/g;

export function compactJapanese(text: string): string {
  return text.replace(SPACE_BETWEEN_JAPANESE, "");
}

// Hook : fonction d'affichage selon le réglage. Avant la lecture du réglage (ou si elle
// échoue), le texte est affiché tel quel, avec espaces.
export function useJapaneseDisplay(): (text: string) => string {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    api
      .getSettings()
      .then((s) => setCompact(s.compact_japanese))
      .catch((e) => console.error("Réglage d'affichage japonais non lu :", e));
  }, []);
  return compact ? compactJapanese : (text) => text;
}

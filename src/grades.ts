// Affichage des grades (V2 point 3) et des cartes dans l'onglet Statistiques.
// Le calcul des grades est en Rust (src-tauri/src/stats/model.rs) ; ici, seulement les libellés.

import type { Direction, Grade } from "./types";

// Du plus faible au plus fort : sert à l'ordre des barres, des filtres et du tri.
export const GRADE_ORDER: Grade[] = ["seed", "sprout", "leaf", "flower", "sakura"];

// Kanji, lecture et traduction de chaque grade, avec sa couleur.
// Record<Grade, ...> : tsc exige une entrée pour chaque grade.
export const GRADES: Record<
  Grade,
  { kanji: string; kana: string; label: string; bar: string; badge: string }
> = {
  seed: {
    kanji: "種",
    kana: "たね",
    label: "graine",
    bar: "bg-stone-300",
    badge: "border-stone-300 bg-stone-100 text-stone-700",
  },
  sprout: {
    kanji: "芽",
    kana: "め",
    label: "pousse",
    bar: "bg-lime-400",
    badge: "border-lime-400 bg-lime-50 text-lime-800",
  },
  leaf: {
    kanji: "葉",
    kana: "は",
    label: "feuille",
    bar: "bg-emerald-600",
    badge: "border-emerald-600 bg-emerald-50 text-emerald-800",
  },
  flower: {
    kanji: "花",
    kana: "はな",
    label: "fleur",
    bar: "bg-pink-400",
    badge: "border-pink-400 bg-pink-50 text-pink-800",
  },
  sakura: {
    kanji: "桜",
    kana: "さくら",
    label: "cerisier en fleur",
    bar: "bg-rose-700",
    badge: "border-rose-700 bg-rose-50 text-rose-900",
  },
};

// Ce que chaque grade veut dire, pour la légende.
export const GRADE_HELP: Record<Grade, string> = {
  seed: "jamais révisé",
  sprout: "en apprentissage, ou retenu moins de 7 jours",
  leaf: "retenu 7 à 21 jours",
  flower: "retenu 21 à 90 jours, retrouvé après une pause",
  sakura: "retenu 90 jours et plus, retrouvé après une pause",
};

// "芽 め - pousse".
export function gradeText(grade: Grade): string {
  const g = GRADES[grade];
  return `${g.kanji} ${g.kana} - ${g.label}`;
}

export const CARD_LABELS: Record<Direction, string> = {
  fr_jp: "Français → japonais",
  jp_fr: "Japonais → français",
  kanji_read: "Kanji → lecture",
  conjugation: "Conjugaison",
  kanji_meaning: "Kanji → sens",
  kanji_readings: "Kanji → lectures",
};

export const STATE_LABELS = ["Nouvelle", "En apprentissage", "En révision", "En réapprentissage"];

export const RATING_LABELS = ["", "À revoir", "Difficile", "Bien", "Facile"];

// Date de la base (UTC, "AAAA-MM-JJ HH:MM:SS") => date locale "02/12/2026".
export function formatDbDate(value: string): string {
  return dbDate(value).toLocaleDateString("fr-FR");
}

export function dbDate(value: string): Date {
  return new Date(`${value.replace(" ", "T")}Z`);
}

// Stabilité en jours, arrondie : "12,3 j".
export function formatDays(days: number): string {
  return `${days.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} j`;
}

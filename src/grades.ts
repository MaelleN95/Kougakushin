// Affichage des grades (V2 point 3) et des cartes dans l'onglet Statistiques.
// Le calcul des grades est en Rust (src-tauri/src/stats/model.rs) ; ici, seulement les libellés.

import type { Direction, Grade, WordProgress } from "./types";

// Du plus faible au plus fort : sert à l'ordre des barres, des filtres et du tri.
export const GRADE_ORDER: Grade[] = ["seed", "sprout", "leaf", "flower", "sakura"];

// Kanji, lecture et traduction de chaque grade, avec sa couleur.
// Record<Grade, ...> : tsc exige une entrée pour chaque grade.
export const GRADES: Record<
  Grade,
  { kanji: string; kana: string; label: string; bar: string; badge: string; text: string }
> = {
  seed: {
    kanji: "種",
    kana: "たね",
    label: "graine",
    bar: "bg-grade-seed",
    text: "text-grade-seed-text",
    badge: "border-grade-seed text-ink",
  },
  sprout: {
    kanji: "芽",
    kana: "め",
    label: "pousse",
    bar: "bg-grade-sprout",
    text: "text-grade-sprout-text",
    badge: "border-grade-sprout text-ink",
  },
  leaf: {
    kanji: "葉",
    kana: "は",
    label: "feuille",
    bar: "bg-grade-leaf",
    text: "text-grade-leaf-text",
    badge: "border-grade-leaf text-ink",
  },
  flower: {
    kanji: "花",
    kana: "はな",
    label: "fleur",
    bar: "bg-grade-flower",
    text: "text-grade-flower-text",
    badge: "border-grade-flower text-ink",
  },
  sakura: {
    kanji: "桜",
    kana: "さくら",
    label: "cerisier en fleur",
    bar: "bg-grade-sakura",
    text: "text-grade-sakura-text",
    badge: "border-grade-sakura text-ink",
  },
};

// Ce que chaque grade veut dire, pour la légende.
export const GRADE_HELP: Record<Grade, string> = {
  seed: "jamais révisé",
  sprout: "en apprentissage, ou retenu moins de 7 jours",
  leaf: "retenu 7 à 21 jours",
  flower: "retenu 21 à 90 jours, retrouvé après une pause, employé juste en traduction",
  sakura: "retenu 90 jours et plus, et employé en traduction jusqu'à 花",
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
  usage: "Utilisation en traduction",
  rule_produce: "Carnet : français → japonais",
  rule_recognize: "Carnet : japonais → français",
};

// Les trois compétences d'un mot (D112 A), dans l'ordre d'affichage.
export const SKILLS: { key: "comprehension" | "production" | "usage"; label: string; help: string }[] = [
  { key: "comprehension", label: "Reconnaître", help: "le mot japonais vu, en donner le sens (Réviser)" },
  { key: "production", label: "Retrouver", help: "le sens vu, retrouver le mot japonais seul (Réviser)" },
  { key: "usage", label: "Employer", help: "employé juste dans une phrase à traduire" },
];

// Phrase courante d'une carte : "retenu ~12 jours", "pas encore vu", "en apprentissage".
export function retentionText(state: number, stability: number): string {
  if (state === 0) return "pas encore fait";
  if (state === 1 || state === 3) return "en apprentissage";
  return `retenu ~${Math.max(1, Math.round(stability))} jour${Math.round(stability) > 1 ? "s" : ""}`;
}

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

// Rang d'un grade pour le tri ; sans grade (aucune carte) : à la fin.
function gradeRank(grade: Grade | null): number {
  return grade === null ? GRADE_ORDER.length : GRADE_ORDER.indexOf(grade);
}

// "Les plus fragiles d'abord" : grade croissant, puis stabilité croissante.
export function byFragility(a: WordProgress, b: WordProgress): number {
  return (
    gradeRank(a.grade) - gradeRank(b.grade) ||
    a.weakest_stability - b.weakest_stability ||
    a.item_id - b.item_id
  );
}

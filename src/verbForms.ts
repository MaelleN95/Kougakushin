// Noms français des formes verbales (D134 A), avec leur registre et quand s'en servir.
// Le nom japonais reste entre parenthèses : c'est celui du cours. Les consignes de l'IA
// gardent leurs propres noms (prompt_name côté Rust).

import type { VerbForm } from "./types";

// Poli : inconnus, professeurs, travail. Familier : entre proches. Les deux : la forme en -te
// sert dans des tournures polies comme familières.
export type Register = "poli" | "familier" | "les deux";

// Record<VerbForm, ...> : tsc exige une entrée pour chaque forme.
export const VERB_FORMS: Record<VerbForm, { name: string; register: Register; when: string }> = {
  dictionary: {
    name: "Forme du dictionnaire (infinitif)",
    register: "familier",
    when: "Entre proches, au présent ou au futur ; base de nombreuses tournures.",
  },
  masu: {
    name: "Forme longue (masu)",
    register: "poli",
    when: "Forme polie : inconnus, professeurs, travail.",
  },
  masen: {
    name: "Forme longue négative (masen)",
    register: "poli",
    when: "Négation polie.",
  },
  mashita: {
    name: "Forme longue au passé (mashita)",
    register: "poli",
    when: "Passé poli.",
  },
  masen_deshita: {
    name: "Forme longue au passé négatif (masen deshita)",
    register: "poli",
    when: "Passé négatif poli.",
  },
  te: {
    name: "Forme en -te",
    register: "les deux",
    when: "Enchaîner des actions, demander (〜てください), action en cours (〜ています).",
  },
  ta: {
    name: "Passé court (ta)",
    register: "familier",
    when: "Passé entre proches.",
  },
  nai: {
    name: "Présent court négatif (nai)",
    register: "familier",
    when: "Négation entre proches.",
  },
  nakatta: {
    name: "Passé court négatif (nakatta)",
    register: "familier",
    when: "Passé négatif entre proches.",
  },
};

// Pastille du registre : cuivre pour le poli, vert pour le familier.
export const REGISTER_STYLES: Record<Register, string> = {
  poli: "bg-copper/15 text-copper",
  familier: "bg-ok/15 text-ok",
  "les deux": "bg-line text-muted",
};

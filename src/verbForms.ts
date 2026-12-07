// Noms français des formes verbales (D134 A), avec leur registre et quand s'en servir.
// Le nom japonais reste entre parenthèses : c'est celui du cours. Les consignes de l'IA
// gardent leurs propres noms (prompt_name côté Rust).

import type { VerbForm } from "./types";

// Poli : inconnus, professeurs, travail. Familier : entre proches. Les deux : la forme en -te
// sert dans des tournures polies comme familières.
export type Register = "poli" | "familier" | "les deux";

// Record<VerbForm, ...> : tsc exige une entrée pour chaque forme.
// `short` : libellé dans le tableau d'un verbe, sous l'intertitre "En -te iru" (sans le répéter).
export const VERB_FORMS: Record<VerbForm, { name: string; short?: string; register: Register; when: string }> = {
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
  // Formes en ている (D153 A) : action en cours, ou état qui dure pour un verbe d'état.
  te_iru: {
    name: "En -te iru (teiru)",
    short: "Forme du dictionnaire (teiru)",
    register: "familier",
    when: "Action en cours ou état, entre proches.",
  },
  te_imasu: {
    name: "En -te iru, forme longue (teimasu)",
    short: "Forme longue (teimasu)",
    register: "poli",
    when: "Action en cours (たべています : je mange) ou état qui dure (すんでいます : j'habite).",
  },
  te_imasen: {
    name: "En -te iru, forme longue négative (teimasen)",
    short: "Forme longue négative (teimasen)",
    register: "poli",
    when: "Ne pas être en train de ; avec まだ, \"pas encore\".",
  },
  te_imashita: {
    name: "En -te iru, forme longue au passé (teimashita)",
    short: "Forme longue au passé (teimashita)",
    register: "poli",
    when: "Était en train de, ou état passé.",
  },
  te_imasen_deshita: {
    name: "En -te iru, forme longue au passé négatif (teimasen deshita)",
    short: "Forme longue au passé négatif (teimasen deshita)",
    register: "poli",
    when: "N'était pas en train de.",
  },
  te_ita: {
    name: "En -te iru, passé court (teita)",
    short: "Passé court (teita)",
    register: "familier",
    when: "Était en train de, entre proches.",
  },
  te_inai: {
    name: "En -te iru, présent court négatif (teinai)",
    short: "Présent court négatif (teinai)",
    register: "familier",
    when: "Ne pas être en train de, entre proches.",
  },
  te_inakatta: {
    name: "En -te iru, passé court négatif (teinakatta)",
    short: "Passé court négatif (teinakatta)",
    register: "familier",
    when: "N'était pas en train de, entre proches.",
  },
};

// Formes en ている, dans l'ordre du tableau (mêmes valeurs que ProgressiveForm).
export const PROGRESSIVE_FORMS: readonly VerbForm[] = [
  "te_iru",
  "te_imasu",
  "te_imasen",
  "te_imashita",
  "te_imasen_deshita",
  "te_ita",
  "te_inai",
  "te_inakatta",
];

// Pastille du registre : cuivre pour le poli, vert pour le familier.
export const REGISTER_STYLES: Record<Register, string> = {
  poli: "bg-copper/15 text-copper",
  familier: "bg-ok/15 text-ok",
  "les deux": "bg-line text-muted",
};

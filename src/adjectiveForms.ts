// Noms français des formes polies des adjectifs (D142 A), pour les cartes de Réviser et
// l'onglet Adjectifs. Le registre est toujours poli : les formes familières sont seulement
// montrées dans le tableau du carnet.

import type { AdjectiveForm, VerbForm } from "./types";
import { VERB_FORMS } from "./verbForms";

export const ADJECTIVE_FORMS: Record<AdjectiveForm, { name: string }> = {
  adj_present: { name: "Présent poli" },
  adj_negative: { name: "Négatif poli" },
  adj_past: { name: "Passé poli" },
  adj_past_negative: { name: "Passé négatif poli" },
};

// Nom d'une forme de carte de conjugaison, verbe ou adjectif.
// `in` vérifie à l'exécution que la clé existe ; `as` dit ensuite à TS quel type on a vérifié
// (il ne le déduit pas seul ici, car les deux unions sont de simples chaînes).
export function formName(form: VerbForm | AdjectiveForm): string {
  return form in ADJECTIVE_FORMS
    ? ADJECTIVE_FORMS[form as AdjectiveForm].name
    : VERB_FORMS[form as VerbForm].name;
}

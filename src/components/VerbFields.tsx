// Champs propres au mode "Verbe" du formulaire (D42) : type de verbe obligatoire et aperçu du
// tableau de conjugaison en direct. En base, un verbe reste un élément de vocabulaire.

import type { VerbType, WordType } from "../types";
import { ConjugationTable, useConjugation } from "./ConjugationTable";

export const VERB_TYPE_LABELS: Record<VerbType, string> = {
  ru_verb: "Verbe en -ru (たべる, みる)",
  u_verb: "Verbe en -u (かう, よむ, いく)",
  irregular_verb: "Verbe irrégulier (する, くる, べんきょうする, です)",
};

// Garde de type : `value is VerbType` dit à TS que, si la fonction renvoie true, la valeur est
// un VerbType (comme un `instanceof`, mais pour une union de chaînes).
export function isVerbType(value: WordType | "" | null | undefined): value is VerbType {
  return value === "ru_verb" || value === "u_verb" || value === "irregular_verb";
}

type Props = {
  kana: string;
  kanji: string; // "" = pas de kanji
  wordType: WordType | "";
  onWordTypeChange: (value: VerbType | "") => void;
  // Verbe d'état (D156 A) : null = automatique (liste du code), sinon son choix.
  stateVerb: boolean | null;
  onStateVerbChange: (value: boolean) => void;
};

export default function VerbFields({ kana, kanji, wordType, onWordTypeChange, stateVerb, onStateVerbChange }: Props) {
  const verbType = isVerbType(wordType) ? wordType : null;
  const { forms, error } = useConjugation(kana, kanji.trim() === "" ? null : kanji, verbType, stateVerb);
  // Case cochée : son choix, sinon ce que Rust a déduit de sa liste (formes en ている usuelles).
  const checked = stateVerb ?? forms?.some((f) => f.usual) ?? false;

  return (
    <div className="space-y-2">
      <select
        className="field"
        required // le navigateur refuse l'envoi sans type (en plus de la vérification d'ItemForm)
        value={verbType ?? ""}
        onChange={(e) => onWordTypeChange(e.target.value as VerbType | "")}
      >
        <option value="">Type de verbe (obligatoire)</option>
        {Object.entries(VERB_TYPE_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {verbType && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-copper"
            checked={checked}
            onChange={(e) => onStateVerbChange(e.target.checked)}
          />
          <span>
            Verbe d'état
            <span className="block text-xs text-muted">
              Surtout employé en -te iru, pour un état qui dure (すんでいます : j'habite). Cochée d'office
              pour les verbes d'état que l'appli connaît.
            </span>
          </span>
        </label>
      )}
      {error && <p className="text-sm text-warn">{error}</p>}
      {forms && (
        <div className="rounded-xs bg-raised p-3">
          <p className="mb-1 text-xs uppercase tracking-wide text-muted">Aperçu de la conjugaison</p>
          <ConjugationTable forms={forms} />
        </div>
      )}
    </div>
  );
}

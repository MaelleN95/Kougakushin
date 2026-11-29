// Champ "forme négative" d'un adjectif (D56 à D58) : rempli tout seul par le calcul Rust
// (たかい => たかくない, しずか => しずかじゃない), modifiable pour un adjectif irrégulier.
// Le formulaire ne garde que la saisie manuelle : `value` null = suivre le calcul.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { AdjectiveType, WordType } from "../types";

// Garde de type, comme isVerbType : vrai pour les deux types d'adjectifs.
export function isAdjectiveType(value: WordType | "" | null | undefined): value is AdjectiveType {
  return value === "i_adjective" || value === "na_adjective";
}

type Props = {
  kana: string;
  kanji: string; // "" = pas de kanji
  adjectiveType: AdjectiveType;
  value: string | null; // null = forme calculée
  onChange: (value: string | null) => void;
};

export default function AdjectiveNegativeField({
  kana,
  kanji,
  adjectiveType,
  value,
  onChange,
}: Props) {
  const [computed, setComputed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Même principe que useConjugation : une réponse dépassée par une frappe plus récente est
  // ignorée.
  useEffect(() => {
    if (kana.trim() === "") {
      setComputed(null);
      setError(null);
      return;
    }
    let stale = false;
    api
      .conjugateAdjective(kana, kanji.trim() === "" ? null : kanji, adjectiveType)
      .then((forms) => {
        if (stale) return;
        // ?. et ?? : tableau vide (ne devrait pas arriver) => pas de forme calculée.
        setComputed(forms[0]?.kana ?? null);
        setError(null);
      })
      .catch((e) => {
        if (stale) return;
        setComputed(null);
        setError(errorMessage(e)); // ex. adjectif en -i sans い final
      });
    return () => {
      stale = true;
    };
  }, [kana, kanji, adjectiveType]);

  const manual = value !== null;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="field sm:w-64"
          placeholder="Forme négative (ex. たかくない)"
          value={value ?? computed ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
        {manual ? (
          <>
            <span className="text-xs text-amber-700">corrigée</span>
            <button
              type="button"
              className="text-xs text-stone-500 underline hover:text-stone-800"
              onClick={() => onChange(null)}
            >
              Revenir au calcul
            </button>
          </>
        ) : (
          computed !== null && <span className="text-xs text-stone-400">calculée</span>
        )}
      </div>
      {error && !manual && <p className="text-sm text-amber-700">{error}</p>}
    </div>
  );
}

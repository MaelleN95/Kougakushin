// Mots de la base écrits avec un kanji (fiche kanji, D67 A), calculés par Rust à la demande.
// Utilisé dans l'onglet Éléments et à la révision des cartes kanji.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { KanjiWord } from "../types";

export default function KanjiWords({ character }: { character: string }) {
  const [words, setWords] = useState<KanjiWord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listKanjiWords(character)
      .then(setWords)
      .catch((e) => setError(errorMessage(e)));
  }, [character]);

  if (error) return <p className="text-sm text-amber-700">{error}</p>;
  if (words === null) return null;
  if (words.length === 0) {
    return <p className="text-sm text-stone-500">Aucun mot de ta base n'utilise ce kanji.</p>;
  }
  return (
    <ul className="space-y-0.5 text-sm">
      {words.map((w) => (
        // Mot désactivé : grisé, il ne sort pas encore en révision.
        <li key={w.id} className={w.active ? "" : "text-stone-400"}>
          <span className="text-base">{w.kanji}</span>
          <span className="ml-2 text-stone-500">{w.kana}</span>
          <span className="ml-2">{w.meanings.join(", ")}</span>
        </li>
      ))}
    </ul>
  );
}

// Mots de la base écrits avec un kanji (fiche kanji, D67 A), calculés par Rust à la demande.
// Utilisé dans l'onglet Éléments et à la révision des cartes kanji.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { KanjiWord } from "../types";
import { Loading, Skeleton } from "./Skeleton";

export default function KanjiWords({ character }: { character: string }) {
  const [words, setWords] = useState<KanjiWord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listKanjiWords(character)
      .then(setWords)
      .catch((e) => setError(errorMessage(e)));
  }, [character]);

  if (error) return <p className="text-sm text-warn">{error}</p>;
  if (words === null) {
    return (
      <Loading label="Recherche des mots" className="flex flex-col gap-1.5">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-36" />
      </Loading>
    );
  }
  if (words.length === 0) {
    return <p className="text-sm text-muted">Aucun mot de ta base n'utilise ce kanji.</p>;
  }
  return (
    <ul className="space-y-0.5 text-sm">
      {words.map((w) => (
        // Mot désactivé : grisé, il ne sort pas encore en révision.
        <li key={w.id} className={w.active ? "" : "text-muted"}>
          <span className="text-base">{w.kanji}</span>
          <span className="ml-2 text-muted">{w.kana}</span>
          <span className="ml-2">{w.meanings.join(", ")}</span>
        </li>
      ))}
    </ul>
  );
}

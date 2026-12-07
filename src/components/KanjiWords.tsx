// Mots de la base écrits avec un kanji (fiche kanji, D67 A), calculés par Rust à la demande.
// Utilisé dans l'onglet Éléments, à la révision des cartes kanji et dans la fiche de l'onglet
// Kanji (`rows` : une bande par mot, japonais à gauche et sens à droite, maquette Nuit japonaise).

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { KanjiWord } from "../types";
import { Loading, Skeleton } from "./Skeleton";
import JpText from "./JpText";

export default function KanjiWords({ character, rows = false }: { character: string; rows?: boolean }) {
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
  if (rows) {
    return (
      <ul className="flex flex-col gap-1.5">
        {words.map((w) => (
          <li
            key={w.id}
            className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 bg-raised px-3.5 py-2.5 ${w.active ? "" : "text-muted"}`}
          >
            <span className="font-jp text-lg">
              <JpText text={w.kanji} />
              <span className="ml-2 text-sm text-muted">{w.kana}</span>
            </span>
            <span className="text-sm text-muted">
              {w.meanings.join(", ")}
              {!w.active && " · désactivé"}
            </span>
          </li>
        ))}
      </ul>
    );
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

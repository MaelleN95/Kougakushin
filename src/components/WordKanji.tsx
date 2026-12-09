// Kanji d'un mot (fiche d'un mot, onglet Éléments) : chaque kanji de son écriture, avec le
// résumé de sa fiche (sens, lectures). Un clic ouvre la fiche du kanji à la place de celle du
// mot. C'est le lien inverse de "Mots qui l'utilisent" (KanjiWords).
// Les fiches viennent de list_items (kind "kanji") : rien de neuf côté Rust.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { Item } from "../types";
import { Loading, Skeleton } from "./Skeleton";

// Même plage que contentKanji.ts : idéogrammes CJK (et l'extension A), plus 々.
const KANJI = /[㐀-䶿一-鿿々]/g;

// Kanji distincts d'une écriture, dans l'ordre : "日よう日" -> ["日"].
export function kanjiOf(writing: string): string[] {
  return [...new Set(writing.match(KANJI) ?? [])];
}

export default function WordKanji({ writing, onOpen }: { writing: string; onOpen: (kanji: Item) => void }) {
  const [sheets, setSheets] = useState<Map<string, Item> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listItems({ kind: "kanji" })
      .then((items) => {
        const byCharacter = new Map<string, Item>();
        for (const item of items) {
          // Le filtre garantit des fiches kanji ; le test sert à TypeScript (union ItemContent).
          if (item.content.kind === "kanji") byCharacter.set(item.content.character, item);
        }
        setSheets(byCharacter);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [writing]);

  const characters = kanjiOf(writing);
  if (characters.length === 0) return null; // écriture sans kanji (ex. Eメール)
  if (error) return <p className="text-sm text-warn">{error}</p>;
  if (sheets === null) {
    return (
      <Loading label="Recherche des fiches kanji" className="flex flex-col gap-1.5">
        <Skeleton className="h-4 w-48" />
      </Loading>
    );
  }

  return (
    <ul className="flex flex-col gap-1.5">
      {characters.map((character) => {
        const sheet = sheets.get(character);
        if (!sheet || sheet.content.kind !== "kanji") {
          return (
            <li key={character} className="flex items-baseline gap-3 bg-raised px-3.5 py-2.5 text-muted">
              <span className="font-jp text-2xl">{character}</span>
              <span className="text-sm">pas encore de fiche kanji</span>
            </li>
          );
        }
        const { meanings, on_readings, kun_readings } = sheet.content;
        const readings = [on_readings, kun_readings].filter((r) => r).join(" / ");
        return (
          <li key={character}>
            <button
              type="button"
              onClick={() => onOpen(sheet)}
              className={`flex w-full items-baseline gap-3 bg-raised px-3.5 py-2.5 text-left hover:bg-sheet ${
                sheet.active ? "" : "text-muted"
              }`}
            >
              <span className="font-jp text-2xl">{character}</span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm">
                  {meanings.join(", ")}
                  {!sheet.active && " · inactif"}
                </span>
                {readings && <span className="font-jp text-[13px] text-muted">{readings}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

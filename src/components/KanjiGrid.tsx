// Grille des fiches kanji de l'onglet Kanji (D70 B) : un carré par kanji, coloré selon où il en
// est. Un kanji désactivé (leçon pas encore vue, D71 A) est grisé et ne sort pas en révision.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { KanjiProgress, KanjiStatus } from "../types";
import KanjiWords from "./KanjiWords";
import { Loading, Skeleton } from "./Skeleton";

// Couleur et libellé de chaque état (Record : tsc exige un état pour chaque valeur).
const STATUS: Record<KanjiStatus, { label: string; className: string }> = {
  new: { label: "Jamais révisé", className: "border-line bg-sheet" },
  due: { label: "À revoir aujourd'hui", className: "border-warn bg-warn-soft" },
  learning: { label: "Révisé, pas encore dû", className: "border-ok bg-ok-soft" },
};

export default function KanjiGrid() {
  const [kanji, setKanji] = useState<KanjiProgress[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null); // fiche dépliée
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listKanjiProgress()
      .then(setKanji)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (kanji === null) {
    // Forme de la grille : une rangée de carrés vides.
    return (
      <Loading label="Chargement des kanji" className="card space-y-4">
        <Skeleton className="h-5 w-24" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      </Loading>
    );
  }
  if (kanji.length === 0) {
    return (
      <p className="text-muted">
        Aucune fiche kanji : ajoute-en dans l'onglet Éléments (mode "Kanji").
      </p>
    );
  }

  const open = kanji.find((k) => k.id === openId) ?? null;
  const activeCount = kanji.filter((k) => k.active).length;

  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="font-medium">Mes kanji</h3>
        <span className="text-sm text-muted">
          {activeCount} actif(s) sur {kanji.length}
        </span>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted">
        {Object.entries(STATUS).map(([status, s]) => (
          <span key={status} className="flex items-center gap-1">
            <span className={`inline-block h-3 w-3 rounded border ${s.className}`} />
            {s.label}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded border border-line bg-raised" />
          Désactivé (leçon pas encore vue)
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2">
        {kanji.map((k) => (
          <button
            key={k.id}
            type="button"
            title={`${k.meanings.join(", ")} - ${STATUS[k.status].label}`}
            onClick={() => setOpenId(openId === k.id ? null : k.id)}
            className={`aspect-square rounded-xs border-2 text-3xl ${
              k.active
                ? STATUS[k.status].className
                : "border-line bg-raised text-muted"
            } ${openId === k.id ? "ring-2 ring-copper" : ""}`}
          >
            {k.character}
          </button>
        ))}
      </div>
      {open && (
        <div className="space-y-1 border-t border-line pt-3">
          <p>
            <span className="mr-3 text-3xl">{open.character}</span>
            {open.meanings.join(", ")}
            <span className="ml-3 text-sm text-muted">
              {open.active ? STATUS[open.status].label : "Désactivé"}
            </span>
          </p>
          <KanjiWords character={open.character} />
        </div>
      )}
    </div>
  );
}

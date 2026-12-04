// Partie "Nombres" de l'onglet Compter du carnet de règles : une grille par partie (1 à 10,
// dizaines, centaines, milliers, 万). Un clic sur une case affiche sa règle dessous.
// Lectures, irrégularités et règles viennent du catalogue Rust (list_rule_parts).

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { RuleElement, RulePart } from "../types";
import RulePartsBar from "./RulePartsBar";
import Seal from "./Seal";
import { Loading, Skeleton } from "./Skeleton";

export default function NumbersTab() {
  const [parts, setParts] = useState<RulePart[] | null>(null);
  const [selected, setSelected] = useState<RuleElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listRuleParts("numbers")
      .then(setParts)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (parts === null) {
    return (
      <div className="flex flex-col gap-6">
        {error && <p className="error">{error}</p>}
        <Loading label="Chargement des nombres" className="flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </Loading>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <RulePartsBar title="Nombres" parts={parts} onChange={setParts} />
      <p className="flex items-center gap-2 text-[13px] text-muted">
        <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[1px] bg-seal" />
        Lecture irrégulière, à surveiller. Clique sur un nombre pour voir sa règle.
      </p>

      {parts.map((part) => (
        <section key={part.id} aria-labelledby={`${part.id}-title`} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id={`${part.id}-title`} className="text-[17px] font-semibold">
              {part.name}
            </h3>
            <p className="text-[13px] text-muted">{part.summary}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2">
            {part.elements.map((e) => {
              const on = selected?.key === e.key;
              return (
                <button
                  key={e.key}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${e.prompt} : ${e.kana}`}
                  onClick={() => setSelected(on ? null : e)}
                  className={`relative flex flex-col items-start gap-1 rounded-[2px] border-2 px-3 py-2.5 text-left ${
                    on
                      ? "border-copper bg-raised"
                      : e.irregular
                        ? "border-seal/60 bg-seal/15 hover:bg-raised"
                        : "border-transparent bg-line-soft hover:bg-raised"
                  }`}
                >
                  <span className="text-[13px] font-semibold">{e.prompt}</span>
                  <span className="font-jp text-lg">{e.written}</span>
                  <span className={`font-jp text-sm ${e.irregular ? "font-bold text-copper" : ""}`}>
                    {e.kana}
                  </span>
                  {e.irregular && (
                    <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-[1px] bg-seal" />
                  )}
                </button>
              );
            })}
          </div>
          {selected !== null && part.elements.some((e) => e.key === selected.key) && (
            <div aria-live="polite" className="flex flex-wrap items-center gap-4 rounded-[3px] border border-line bg-sheet px-5 py-4">
              <span className="font-jp text-3xl">{selected.written}</span>
              <span className="font-jp text-2xl">{selected.kana}</span>
              {selected.irregular && <Seal kanji="例" size={28} label="Lecture irrégulière" />}
              <p className="min-w-0 flex-[1_1_260px] text-sm leading-relaxed text-muted">
                {selected.rule ?? part.summary}
              </p>
            </div>
          )}
        </section>
      ))}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

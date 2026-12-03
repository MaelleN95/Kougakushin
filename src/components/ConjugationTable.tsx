// Tableau de conjugaison d'un verbe, calculé par Rust : aperçu du formulaire (conjugate_verb,
// VerbFields) et tableau corrigeable d'un verbe enregistré (item_conjugation, onglet Éléments).

import { FormEvent, useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { ConjugatedForm, VerbForm, VerbType } from "../types";
import { Loading, Skeleton } from "./Skeleton";

// Libellés des formes, dans les cartes et les tableaux.
export const VERB_FORM_LABELS: Record<VerbForm, string> = {
  dictionary: "forme du dictionnaire",
  masu: "forme en ます",
  masen: "forme en ません",
  mashita: "forme en ました",
  masen_deshita: "forme en ませんでした",
  te: "forme en て",
  ta: "forme en た",
  nai: "forme en ない",
  nakatta: "forme en なかった",
};

// Hook : relance la conjugaison à chaque changement de saisie.
// `stale` : une réponse arrivée après une frappe plus récente est ignorée (sinon l'aperçu
// pourrait afficher le tableau d'une saisie précédente).
export function useConjugation(kana: string, kanji: string | null, verbType: VerbType | null) {
  const [forms, setForms] = useState<ConjugatedForm[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (verbType === null || kana.trim() === "") {
      setForms(null);
      setError(null);
      return;
    }
    let stale = false;
    api
      .conjugateVerb(kana, kanji, verbType)
      .then((result) => {
        if (stale) return;
        setForms(result);
        setError(null);
      })
      .catch((e) => {
        if (stale) return;
        setForms(null);
        setError(errorMessage(e));
      });
    return () => {
      stale = true;
    };
  }, [kana, kanji, verbType]);

  return { forms, error };
}

type TableProps = {
  forms: ConjugatedForm[];
  known?: VerbForm[]; // formes connues mises en avant ; absent = toutes affichées pareil
};

export function ConjugationTable({ forms, known }: TableProps) {
  return (
    <table className="text-sm">
      <tbody>
        {forms.map((f) => {
          const isKnown = known === undefined || known.includes(f.form);
          return (
            <tr key={f.form} className={isKnown ? "" : "text-muted"}>
              <td className="pr-4">{VERB_FORM_LABELS[f.form]}</td>
              <td className="pr-4 text-base">{f.kanji ?? f.kana}</td>
              <td className="pr-4">{f.kanji !== null && f.kanji !== f.kana ? f.kana : ""}</td>
              <td className="text-xs">{isKnown ? "" : "pas encore"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

type ItemProps = {
  itemId: number;
  known?: VerbForm[];
};

// Tableau d'un verbe enregistré (onglet Éléments), corrigeable forme par forme (D46).
// Une forme corrigée est marquée "corrigée" et peut revenir au calcul automatique.
export function ItemConjugation({ itemId, known }: ItemProps) {
  const [forms, setForms] = useState<ConjugatedForm[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Forme en cours de correction, et les deux champs du formulaire.
  const [editing, setEditing] = useState<VerbForm | null>(null);
  const [kana, setKana] = useState("");
  const [kanji, setKanji] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .itemConjugation(itemId)
      .then(setForms)
      .catch((e) => setError(errorMessage(e)));
  }, [itemId]);

  function startEdit(f: ConjugatedForm) {
    setEditing(f.form);
    setKana(f.kana);
    setKanji(f.kanji ?? "");
    setError(null);
  }

  async function run(action: () => Promise<ConjugatedForm[]>) {
    setBusy(true);
    try {
      setForms(await action());
      setEditing(null);
      setError(null);
    } catch (e) {
      setError(errorMessage(e)); // ex. kana vide
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent, form: VerbForm) {
    event.preventDefault();
    const trimmed = kanji.trim();
    run(() => api.setConjugationOverride(itemId, form, kana, trimmed === "" ? null : trimmed));
  }

  if (forms === null) {
    if (error) return <p className="text-sm text-warn">{error}</p>;
    // Forme du tableau : une ligne par forme (libellé, conjugaison).
    return (
      <Loading label="Conjugaison en cours" className="flex flex-col gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex gap-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))}
      </Loading>
    );
  }

  return (
    <div className="space-y-1">
      <table className="text-sm">
        <tbody>
          {forms.map((f) => {
            const isKnown = known === undefined || known.includes(f.form);
            if (editing === f.form) {
              return (
                <tr key={f.form}>
                  <td className="pr-4">{VERB_FORM_LABELS[f.form]}</td>
                  <td colSpan={3}>
                    <form onSubmit={(e) => save(e, f.form)} className="flex flex-wrap gap-1 py-1">
                      <input
                        className="field w-36"
                        placeholder="kana"
                        value={kana}
                        onChange={(e) => setKana(e.target.value)}
                        autoFocus
                      />
                      <input
                        className="field w-36"
                        placeholder="kanji (facultatif)"
                        value={kanji}
                        onChange={(e) => setKanji(e.target.value)}
                      />
                      <button type="submit" className="btn-primary" disabled={busy}>
                        Enregistrer
                      </button>
                      <button type="button" className="btn" onClick={() => setEditing(null)}>
                        Annuler
                      </button>
                    </form>
                  </td>
                </tr>
              );
            }
            return (
              <tr key={f.form} className={isKnown ? "" : "text-muted"}>
                <td className="pr-4">{VERB_FORM_LABELS[f.form]}</td>
                <td className="pr-4 text-base">{f.kanji ?? f.kana}</td>
                <td className="pr-4">{f.kanji !== null && f.kanji !== f.kana ? f.kana : ""}</td>
                <td className="pr-4 text-xs">
                  {f.corrected && <span className="text-warn">corrigée</span>}
                  {!isKnown && <span className="ml-1">pas encore</span>}
                </td>
                <td className="whitespace-nowrap text-xs">
                  <button
                    className="text-muted underline hover:text-ink"
                    disabled={busy}
                    onClick={() => startEdit(f)}
                  >
                    Corriger
                  </button>
                  {f.corrected && (
                    <button
                      className="ml-2 text-muted underline hover:text-ink"
                      disabled={busy}
                      onClick={() => run(() => api.clearConjugationOverride(itemId, f.form))}
                    >
                      Revenir au calcul
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {error && <p className="text-sm text-warn">{error}</p>}
    </div>
  );
}

// Tableau de conjugaison d'un verbe, calculé par Rust : aperçu du formulaire (conjugate_verb,
// VerbFields) et tableau corrigeable d'un verbe enregistré (item_conjugation, onglet Éléments).

import { FormEvent, Fragment, useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { ConjugatedForm, VerbForm, VerbType } from "../types";
import { PROGRESSIVE_FORMS, VERB_FORMS } from "../verbForms";
import { Loading, Skeleton } from "./Skeleton";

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

// Intertitre avant la première forme en ている (D153 A). Verbe d'état (D155 A) : c'est la forme
// la plus employée ; しる n'a pas de négatif en ている (on dit しりません).
function ProgressiveHeader({ forms, colSpan }: { forms: ConjugatedForm[]; colSpan: number }) {
  const usual = forms.some((f) => f.usual);
  const plainNegative = forms.find((f) => f.form === "masen");
  const noNegative = !forms.some((f) => f.form === "te_imasen");
  return (
    <tr>
      <td colSpan={colSpan} className="pb-1 pt-3 text-xs">
        <span className="font-semibold text-muted">En -te iru</span>
        {usual && (
          <span className="mt-0.5 block text-copper">
            Verbe d'état : ces formes sont les plus employées, elles décrivent l'état qui dure
            (すんでいます : j'habite).
            {noNegative && plainNegative && ` Au négatif, on garde la forme simple : ${plainNegative.kanji ?? plainNegative.kana}.`}
          </span>
        )}
      </td>
    </tr>
  );
}

// Première forme en ている du tableau : l'intertitre se pose devant elle.
function firstProgressive(forms: ConjugatedForm[]) {
  return forms.find((f) => PROGRESSIVE_FORMS.includes(f.form))?.form;
}

type TableProps = {
  forms: ConjugatedForm[];
  known?: VerbForm[]; // formes connues mises en avant ; absent = toutes affichées pareil
};

export function ConjugationTable({ forms, known }: TableProps) {
  const first = firstProgressive(forms);
  return (
    <table className="text-sm">
      <tbody>
        {forms.map((f) => {
          const isKnown = known === undefined || known.includes(f.form);
          return (
            <Fragment key={f.form}>
              {f.form === first && <ProgressiveHeader forms={forms} colSpan={4} />}
              <tr className={isKnown ? "" : "text-muted"}>
                <td className="pr-4">{VERB_FORMS[f.form].name}</td>
                <td className="whitespace-nowrap pr-4 text-base">{f.kanji ?? f.kana}</td>
                <td className="whitespace-nowrap pr-4">{f.kanji !== null && f.kanji !== f.kana ? f.kana : ""}</td>
                <td className="text-xs">{isKnown ? "" : "pas encore"}</td>
              </tr>
            </Fragment>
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

  const first = firstProgressive(forms);
  return (
    <div className="space-y-1">
      <table className="text-sm">
        <tbody>
          {forms.map((f) => {
            const isKnown = known === undefined || known.includes(f.form);
            const header = f.form === first && <ProgressiveHeader forms={forms} colSpan={5} />;
            if (editing === f.form) {
              return (
                <Fragment key={f.form}>
                  {header}
                  <tr>
                    <td className="pr-4">{VERB_FORMS[f.form].name}</td>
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
                </Fragment>
              );
            }
            return (
              <Fragment key={f.form}>
                {header}
                <tr className={isKnown ? "" : "text-muted"}>
                  <td className="pr-4">{VERB_FORMS[f.form].name}</td>
                  <td className="whitespace-nowrap pr-4 text-base">{f.kanji ?? f.kana}</td>
                  <td className="whitespace-nowrap pr-4">{f.kanji !== null && f.kanji !== f.kana ? f.kana : ""}</td>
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
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {error && <p className="text-sm text-warn">{error}</p>}
    </div>
  );
}

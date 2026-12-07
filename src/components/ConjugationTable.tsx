// Tableau de conjugaison d'un verbe, calculé par Rust : aperçu du formulaire (conjugate_verb,
// VerbFields) et tableau corrigeable d'un verbe enregistré (item_conjugation, onglet Éléments).
// Mise en page en liste et non en <table> : le panneau de détail est étroit. Le conteneur
// (@container) décide : étroit, le libellé passe au-dessus de la forme ; large, à côté.

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { ConjugatedForm, VerbForm, VerbType } from "../types";
import { PROGRESSIVE_FORMS, VERB_FORMS } from "../verbForms";
import { Loading, Skeleton } from "./Skeleton";
import JpText from "./JpText";

// Hook : relance la conjugaison à chaque changement de saisie.
// `stale` : une réponse arrivée après une frappe plus récente est ignorée (sinon l'aperçu
// pourrait afficher le tableau d'une saisie précédente).
export function useConjugation(
  kana: string,
  kanji: string | null,
  verbType: VerbType | null,
  stateVerb: boolean | null = null,
) {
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
      .conjugateVerb(kana, kanji, verbType, stateVerb)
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
  }, [kana, kanji, verbType, stateVerb]);

  return { forms, error };
}

function display(f: ConjugatedForm) {
  return f.kanji ?? f.kana;
}

// Encadré en tête du tableau d'un verbe d'état (D155 A) : sa forme en ている est la plus
// employée. しる n'a pas de négatif en ている : on dit しりません.
function StateVerbNote({ forms }: { forms: ConjugatedForm[] }) {
  if (!forms.some((f) => f.usual)) return null;
  const polite = forms.find((f) => f.form === "te_imasu");
  const plainNegative = forms.find((f) => f.form === "masen");
  const noNegative = !forms.some((f) => f.form === "te_imasen");
  return (
    <div className="mb-2 rounded-[2px] border-l-[3px] border-copper bg-copper/10 px-3 py-2 text-[13px] leading-normal">
      <p className="font-semibold text-copper">Verbe d'état</p>
      <p>
        On l'emploie surtout en -te iru, pour un état qui dure
        {polite && (
          <>
            {" "}
            : <span className="font-jp">
              <JpText text={display(polite)} />
            </span>
          </>
        )}
        .
        {noNegative && plainNegative && (
          <>
            {" "}
            Au négatif, on garde la forme simple :{" "}
            <span className="font-jp">
              <JpText text={display(plainNegative)} />
            </span>
            .
          </>
        )}
      </p>
    </div>
  );
}

// Intertitre avant la première forme en ている (D153 A).
function ProgressiveHeader({ usual }: { usual: boolean }) {
  return (
    <li className="flex items-center gap-2 pb-0.5 pt-3 text-xs font-semibold text-muted">
      En -te iru
      {usual && <span className="rounded-full bg-copper/15 px-2 py-px text-[11px] text-copper">forme usuelle de ce verbe</span>}
    </li>
  );
}

// Une ligne : libellé et forme à gauche (empilés ou côte à côte selon la largeur), état et
// actions à droite. `usual` : forme en ている d'un verbe d'état, mise en avant.
function FormRow({
  f,
  isKnown,
  usual,
  aside,
  children,
}: {
  f: ConjugatedForm;
  isKnown: boolean;
  usual: boolean;
  aside?: ReactNode;
  children?: ReactNode; // remplace la forme (formulaire de correction)
}) {
  const info = VERB_FORMS[f.form];
  return (
    <li
      className={`flex items-start gap-3 border-b border-line/50 py-1.5 last:border-b-0 ${
        usual ? "border-l-2 border-l-copper pl-2" : ""
      } ${isKnown ? "" : "text-muted"}`}
    >
      <div className="grid min-w-0 flex-1 gap-x-4 @md:grid-cols-[minmax(0,15rem)_1fr] @md:items-baseline">
        <span className="text-xs text-muted @md:text-[13px]">{info.short ?? info.name}</span>
        {children ?? (
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-jp text-base">
              <JpText text={display(f)} />
            </span>
            {f.kanji !== null && f.kanji !== f.kana && <span className="font-jp text-xs text-muted">{f.kana}</span>}
          </span>
        )}
      </div>
      {aside && <div className="flex flex-none flex-col items-end gap-0.5 pt-0.5 text-xs">{aside}</div>}
    </li>
  );
}

// Lignes du tableau, avec l'intertitre devant la première forme en ている.
function FormList({ forms, renderRow }: { forms: ConjugatedForm[]; renderRow: (f: ConjugatedForm, usual: boolean) => ReactNode }) {
  const usual = forms.some((f) => f.usual);
  const first = forms.find((f) => PROGRESSIVE_FORMS.includes(f.form))?.form;
  return (
    <div className="@container">
      <StateVerbNote forms={forms} />
      <ul>
        {forms.flatMap((f) => [
          f.form === first ? <ProgressiveHeader key="header" usual={usual} /> : null,
          renderRow(f, f.usual),
        ])}
      </ul>
    </div>
  );
}

const notYet = <span className="rounded-full bg-line px-1.5 text-[11px] text-muted">pas encore</span>;

type TableProps = {
  forms: ConjugatedForm[];
  known?: VerbForm[]; // formes connues mises en avant ; absent = toutes affichées pareil
};

export function ConjugationTable({ forms, known }: TableProps) {
  return (
    <FormList
      forms={forms}
      renderRow={(f, usual) => {
        const isKnown = known === undefined || known.includes(f.form);
        return <FormRow key={f.form} f={f} isKnown={isKnown} usual={usual} aside={isKnown ? undefined : notYet} />;
      }}
    />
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
    <div className="mt-1 space-y-1">
      <FormList
        forms={forms}
        renderRow={(f, usual) => {
          const isKnown = known === undefined || known.includes(f.form);
          if (editing === f.form) {
            return (
              <FormRow key={f.form} f={f} isKnown usual={usual}>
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
              </FormRow>
            );
          }
          return (
            <FormRow
              key={f.form}
              f={f}
              isKnown={isKnown}
              usual={usual}
              aside={
                <>
                  {f.corrected && <span className="text-warn">corrigée</span>}
                  {!isKnown && notYet}
                  <button className="text-muted underline hover:text-ink" disabled={busy} onClick={() => startEdit(f)}>
                    Corriger
                  </button>
                  {f.corrected && (
                    <button
                      className="whitespace-nowrap text-muted underline hover:text-ink"
                      disabled={busy}
                      onClick={() => run(() => api.clearConjugationOverride(itemId, f.form))}
                    >
                      Revenir au calcul
                    </button>
                  )}
                </>
              }
            />
          );
        }}
      />
      {error && <p className="text-sm text-warn">{error}</p>}
    </div>
  );
}

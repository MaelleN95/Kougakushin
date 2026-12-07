// Section "Formes verbales que je connais" de l'onglet Grammaire (D40, D41, D47, D126 A) :
// une case par forme, avec un exemple, son nom français, son registre et quand s'en servir
// (D134 A), et un interrupteur. Une forme connue est utilisée par
// l'IA et a ses flashcards de conjugaison. Chaque clic est enregistré tout de suite ;
// désactiver une forme demande confirmation (ses cartes sont supprimées).

import { useState } from "react";
import { api, errorMessage } from "../api";
import type { ConjugationFormState, FormSwitch } from "../types";
import { REGISTER_STYLES, VERB_FORMS } from "../verbForms";
import { Loading, Skeleton } from "./Skeleton";

// Exemple de chaque interrupteur, sur le même verbe.
const EXAMPLES: Record<FormSwitch, string> = {
  dictionary: "たべる",
  masu: "たべます",
  masen: "たべません",
  mashita: "たべました",
  masen_deshita: "たべませんでした",
  te: "たべて",
  te_iru: "たべています",
  ta: "たべた",
  nai: "たべない",
  nakatta: "たべなかった",
};

// L'interrupteur ている vaut pour toutes les formes en ている (D153 A) : sa case décrit
// l'ensemble, pas la seule forme ている du tableau.
const TE_IRU_SWITCH = {
  name: "Forme en -te iru (teiru)",
  register: "les deux" as const,
  when: "Action en cours (たべています) ou état qui dure (すんでいます : j'habite). S'ajoute à chaque forme cochée : ます donne ています, ない donne ていない.",
};

function switchInfo(form: FormSwitch) {
  return form === "te_iru" ? TE_IRU_SWITCH : VERB_FORMS[form];
}

// Texte de confirmation : décocher supprime des cartes, parfois celles des formes en ている.
function offWarning(form: FormSwitch, teIruKnown: boolean): string {
  if (form === "te_iru") {
    return 'Ne plus connaître la forme en -te iru supprime toutes ses cartes (ています, ていない...) et leur progression.';
  }
  const withProgressive = teIruKnown && form !== "te" ? " et celles de sa version en -te iru" : "";
  return `Ne plus connaître "${VERB_FORMS[form].name}" supprime ses cartes de conjugaison${withProgressive}, et leur progression.`;
}

type Props = {
  forms: ConjugationFormState[] | null; // null = pas encore lues
  onChange: (forms: ConjugationFormState[]) => void;
};

export default function KnownFormsSection({ forms, onChange }: Props) {
  // Forme dont la désactivation attend une confirmation (elle supprime des cartes).
  const [pendingOff, setPendingOff] = useState<FormSwitch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(form: FormSwitch, known: boolean) {
    setBusy(true);
    setPendingOff(null);
    try {
      onChange(await api.setConjugationFormKnown(form, known));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function toggle(state: ConjugationFormState) {
    if (state.known) setPendingOff(state.form); // désactiver : confirmation d'abord
    else save(state.form, true);
  }

  return (
    <section aria-labelledby="forms-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="forms-title" className="text-[17px] font-semibold">
          Formes verbales que je connais
        </h3>
        <p className="text-[13px] text-muted">
          Une forme connue : l'IA s'en sert, et chaque verbe gagne sa carte de conjugaison.
        </p>
      </div>
      {forms === null ? (
        <Loading label="Chargement des formes" className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-2">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="h-[112px]" />
          ))}
        </Loading>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-2">
          {forms.map((state) => {
            const info = switchInfo(state.form);
            return (
              <button
                key={state.form}
                type="button"
                role="switch"
                aria-checked={state.known}
                aria-label={`${info.name} (${EXAMPLES[state.form]})`}
                disabled={busy}
                onClick={() => toggle(state)}
                className={`flex min-h-[60px] items-start justify-between gap-3 rounded-[2px] border px-3.5 py-3 text-left disabled:opacity-60 ${
                  state.known ? "border-copper/55 bg-copper/10" : "border-line hover:bg-raised"
                }`}
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-jp text-[17px]">{EXAMPLES[state.form]}</span>
                    <span className={`rounded-full px-2 py-px text-[11px] font-semibold ${REGISTER_STYLES[info.register]}`}>
                      {info.register}
                    </span>
                  </span>
                  <span className="text-[13px] font-medium">{info.name}</span>
                  <span className="text-xs leading-normal text-muted">{info.when}</span>
                </span>
                {/* Interrupteur dessiné : la case entière est le bouton. */}
                <span aria-hidden="true" className={`relative mt-0.5 h-[22px] w-[38px] flex-none rounded-full ${state.known ? "bg-copper" : "bg-line"}`}>
                  <span className={`absolute top-[3px] h-4 w-4 rounded-full ${state.known ? "left-[19px] bg-night" : "left-[3px] bg-muted"}`} />
                </span>
              </button>
            );
          })}
        </div>
      )}
      {pendingOff !== null && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[2px] border border-danger bg-danger-soft px-4 py-3 text-sm">
          <span className="min-w-0 flex-[1_1_280px]">
            {offWarning(pendingOff, forms?.some((f) => f.form === "te_iru" && f.known) ?? false)}
          </span>
          <div className="flex gap-2 max-sm:w-full">
            <button type="button" className="btn-danger min-h-10 px-4 max-sm:flex-auto" disabled={busy} onClick={() => save(pendingOff, false)}>
              Confirmer
            </button>
            <button type="button" className="btn min-h-10 px-4 max-sm:flex-auto" onClick={() => setPendingOff(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

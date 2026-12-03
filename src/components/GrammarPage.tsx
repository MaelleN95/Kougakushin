// Onglet "Grammaire" (D47, D126 A) : tout ce que je déclare connaître, au même endroit.
// En-tête avec les comptes, cases des formes verbales, puis grille des particules et fiche de
// la particule choisie. Les points de grammaire des leçons restent dans Éléments (lien).
// L'écran lit les formes et les emplois une fois, et les sections les mettent à jour : les
// comptes de l'en-tête suivent chaque clic.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { pageKanji } from "../pages";
import type { ConjugationFormState, ParticleUsage } from "../types";
import KnownFormsSection from "./KnownFormsSection";
import PageHeader from "./PageHeader";
import ParticlesSection from "./ParticlesSection";

type Props = {
  onShowGrammarItems: () => void; // ouvre Éléments filtré sur les points de grammaire
};

export default function GrammarPage({ onShowGrammarItems }: Props) {
  const [forms, setForms] = useState<ConjugationFormState[] | null>(null); // null = pas encore lues
  const [usages, setUsages] = useState<ParticleUsage[] | null>(null);
  const [grammarCount, setGrammarCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reloadUsages() {
    try {
      setUsages(await api.listParticleUsages());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    api.listConjugationForms().then(setForms).catch((e) => setError(errorMessage(e)));
    reloadUsages();
    api
      .listItems({ kind: "grammar", active: true })
      .then((items) => setGrammarCount(items.length))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const subtitle =
    forms && usages
      ? `${forms.filter((f) => f.known).length} formes verbales connues sur ${forms.length} · ${
          usages.filter((u) => u.active).length
        } emplois de particules connus sur ${usages.length}`
      : undefined;

  return (
    <section className="flex flex-col gap-7">
      <PageHeader
        kanji={pageKanji("grammar")}
        title="Grammaire"
        subtitle={subtitle}
        actions={
          <button type="button" className="btn inline-flex min-h-11 flex-auto items-center justify-center gap-2 px-4 sm:flex-none" onClick={onShowGrammarItems}>
            {/* Sur mobile, libellé court : il tient sur une ligne. */}
            <span>
              Points de grammaire<span className="max-sm:hidden"> des leçons</span>
              {grammarCount !== null && ` (${grammarCount})`} →
            </span>
          </button>
        }
      />
      {error && <p className="error">{error}</p>}
      <KnownFormsSection forms={forms} onChange={setForms} />
      <ParticlesSection usages={usages} onChange={setUsages} reload={reloadUsages} />
    </section>
  );
}

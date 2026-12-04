// Onglet "Grammaire" (D47, D126 A), devenu le carnet de règles (D131 A) : une rubrique par
// onglet. Conjugaison (formes verbales connues), Adjectifs (D144 B), Particules, Compter (nombres et compteurs),
// Calendrier, Mots-outils (こそあど et mots interrogatifs), Défis de 60 s (D132 A).
// Les points de grammaire des leçons restent dans Éléments (lien).
// L'écran lit les formes et les emplois une fois, et les sections les mettent à jour : les
// comptes de l'en-tête suivent chaque clic.

import { useEffect, useState } from "react";
import AdjectivesTab from "./AdjectivesTab";
import CalendarTab from "./CalendarTab";
import ChallengesTab from "./ChallengesTab";
import CountingTab from "./CountingTab";
import ToolsTab from "./ToolsTab";
import { api, errorMessage } from "../api";
import { pageKanji } from "../pages";
import type { ConjugationFormState, ParticleUsage } from "../types";
import KnownFormsSection from "./KnownFormsSection";
import PageHeader from "./PageHeader";
import ParticlesSection from "./ParticlesSection";

// Rubriques du carnet, dans l'ordre des onglets.
const TABS = [
  { id: "conjugation", label: "Conjugaison" },
  { id: "adjectives", label: "Adjectifs" },
  { id: "particles", label: "Particules" },
  { id: "counting", label: "Compter" },
  { id: "calendar", label: "Calendrier" },
  { id: "tools", label: "Mots-outils" },
  { id: "challenges", label: "Défis" },
] as const;
type Tab = (typeof TABS)[number]["id"]; // "conjugation" | "particles" | ...

type Props = {
  onShowGrammarItems: () => void; // ouvre Éléments filtré sur les points de grammaire
};

export default function GrammarPage({ onShowGrammarItems }: Props) {
  const [forms, setForms] = useState<ConjugationFormState[] | null>(null); // null = pas encore lues
  const [usages, setUsages] = useState<ParticleUsage[] | null>(null);
  const [grammarCount, setGrammarCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("conjugation");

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
      <nav aria-label="Rubriques de grammaire" className="-mt-3 flex gap-1 overflow-x-auto border-b border-line-soft">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => setTab(t.id)}
            className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-4 text-sm font-semibold max-sm:px-3 ${
              tab === t.id ? "text-ink shadow-[inset_0_-2px_0_var(--color-copper)]" : "text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {error && <p className="error">{error}</p>}
      {tab === "conjugation" && <KnownFormsSection forms={forms} onChange={setForms} />}
      {tab === "particles" && (
        <ParticlesSection usages={usages} onChange={setUsages} reload={reloadUsages} />
      )}
      {tab === "adjectives" && <AdjectivesTab />}
      {tab === "counting" && <CountingTab />}
      {tab === "calendar" && <CalendarTab />}
      {tab === "tools" && <ToolsTab />}
      {tab === "challenges" && <ChallengesTab />}
    </section>
  );
}

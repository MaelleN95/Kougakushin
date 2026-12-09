// Onglet "Grammaire" (D47, D126 A), devenu le carnet de règles (D131 A) : une rubrique par
// onglet. Conjugaison (formes verbales connues), Adjectifs (D144 B), Particules, Compter (nombres et compteurs),
// Calendrier, Mots-outils (こそあど et mots interrogatifs), Défis de 60 s (D132 A).
// Les points de grammaire des leçons restent dans Éléments (lien).
// L'écran lit les formes et les emplois une fois, et les sections les mettent à jour : les
// comptes de l'en-tête suivent chaque clic. Les parties cochées des modules sont relues à
// chaque changement d'onglet (chaque module garde sa propre liste).
// Barre d'onglets fixe en haut de l'écran, retour en haut à chaque changement (D147 A).
// Défi en cours : changer d'onglet passe par la confirmation de la coque (D149 A).

import { useEffect, useState } from "react";
import AdjectivesTab from "./AdjectivesTab";
import CalendarTab from "./CalendarTab";
import ChallengesTab from "./ChallengesTab";
import CountingTab from "./CountingTab";
import ToolsTab from "./ToolsTab";
import { api, errorMessage } from "../api";
import { pageKanji } from "../pages";
import type { ChallengeKind, ConjugationFormState, ParticleUsage, RuleModule } from "../types";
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

// Onglet de chaque défi de module : là où l'on coche ses parties.
const CHALLENGE_TAB: Record<Exclude<ChallengeKind, "errors">, Tab> = {
  calendar: "calendar",
  numbers: "counting",
  tools: "tools",
  adjectives: "adjectives",
};

const RULE_MODULES: RuleModule[] = ["calendar", "numbers", "tools", "adjectives"];

type Props = {
  onShowGrammarItems: () => void; // ouvre Éléments filtré sur les points de grammaire
  // Passe par la confirmation de la coque si un défi est en cours, sinon exécute aussitôt.
  guard: (action: () => void) => void;
  onChallengeRunning: (running: boolean) => void;
};

export default function GrammarPage({ onShowGrammarItems, guard, onChallengeRunning }: Props) {
  const [forms, setForms] = useState<ConjugationFormState[] | null>(null); // null = pas encore lues
  const [usages, setUsages] = useState<ParticleUsage[] | null>(null);
  const [grammarCount, setGrammarCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("conjugation");
  const [ruleParts, setRuleParts] = useState<{ seen: number; total: number } | null>(null);
  const [autoStart, setAutoStart] = useState<ChallengeKind | null>(null);

  function openTab(next: Tab) {
    if (next === tab) return;
    guard(() => {
      setTab(next);
      window.scrollTo({ top: 0 });
    });
  }

  // Bouton "Défi" d'un module : onglet Défis, qui lance aussitôt ce défi.
  function startChallenge(kind: ChallengeKind) {
    setAutoStart(kind);
    openTab("challenges");
  }

  // Parties cochées "vu en cours" de tous les modules, pour l'en-tête.
  useEffect(() => {
    Promise.all(RULE_MODULES.map((m) => api.listRuleParts(m)))
      .then((lists) => {
        const all = lists.flat();
        setRuleParts({ seen: all.filter((p) => p.seen).length, total: all.length });
      })
      .catch((e) => setError(errorMessage(e)));
  }, [tab]);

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
    forms && usages && ruleParts
      ? `${forms.filter((f) => f.known).length} formes verbales connues sur ${forms.length} · ${
          usages.filter((u) => u.active).length
        } emplois de particules sur ${usages.length} · ${ruleParts.seen} parties du carnet vues sur ${
          ruleParts.total
        }`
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
      {/* Fixe en haut au défilement : fond plein, sinon le contenu passe dessous en transparence.
          En fenêtre étroite, les onglets passent à la ligne au lieu de défiler hors de vue (audit F10). */}
      <nav
        aria-label="Rubriques de grammaire"
        className="sticky top-0 z-20 -mt-3 flex flex-wrap gap-x-1 border-b border-line-soft bg-night"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => openTab(t.id)}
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
      {tab === "adjectives" && <AdjectivesTab onChallenge={() => startChallenge("adjectives")} />}
      {tab === "counting" && <CountingTab onChallenge={() => startChallenge("numbers")} />}
      {tab === "calendar" && <CalendarTab onChallenge={() => startChallenge("calendar")} />}
      {tab === "tools" && <ToolsTab onChallenge={() => startChallenge("tools")} />}
      {tab === "challenges" && (
        <ChallengesTab
          autoStart={autoStart}
          onAutoStarted={() => setAutoStart(null)}
          onRunningChange={onChallengeRunning}
          onOpenModule={(kind) => kind !== "errors" && openTab(CHALLENGE_TAB[kind])}
        />
      )}
    </section>
  );
}

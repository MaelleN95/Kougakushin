// Onglet "Grammaire" (D47) : tout ce que je déclare connaître, au même endroit.
// Formes verbales connues en haut (courtes), puis le catalogue des particules.

import KnownFormsSection from "./KnownFormsSection";
import ParticlesSection from "./ParticlesSection";
import PageHeader from "./PageHeader";
import { pageKanji } from "../pages";

export default function GrammarPage() {
  return (
    <section className="space-y-6">
      <PageHeader kanji={pageKanji("grammar")} title="Grammaire" />
      <KnownFormsSection />
      <ParticlesSection />
    </section>
  );
}

// Onglet "Grammaire" (D47) : tout ce que je déclare connaître, au même endroit.
// Formes verbales connues en haut (courtes), puis le catalogue des particules.

import KnownFormsSection from "./KnownFormsSection";
import ParticlesSection from "./ParticlesSection";

export default function GrammarPage() {
  return (
    <section className="space-y-6">
      <h2 className="text-xl font-semibold">Grammaire</h2>
      <KnownFormsSection />
      <ParticlesSection />
    </section>
  );
}

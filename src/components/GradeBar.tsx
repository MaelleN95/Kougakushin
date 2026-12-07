// Barre empilée des grades : une couleur par grade, largeur proportionnelle au nombre d'éléments.
// Barre droite, sans arrondi (maquette Nuit japonaise), lue en entier par les lecteurs d'écran.

import { GRADE_ORDER, GRADES, gradeText } from "../grades";
import type { GradeCounts } from "../types";

type Props = {
  counts: GradeCounts;
  thin?: boolean; // barre fine pour les leçons
  label?: string; // ce que la barre représente ("Mots", "L1"), pour les lecteurs d'écran
};

export default function GradeBar({ counts, thin = false, label }: Props) {
  const total = GRADE_ORDER.reduce((sum, g) => sum + counts[g], 0);
  if (total === 0) return <p className="text-sm text-muted">Aucun élément.</p>;
  const description = GRADE_ORDER.map((g) => `${counts[g]} ${GRADES[g].label}`).join(", ");
  return (
    <div
      role="img"
      aria-label={label ? `${label} : ${description}` : description}
      className={`flex overflow-hidden bg-line-soft ${thin ? "h-2.5" : "h-4"}`}
    >
      {GRADE_ORDER.filter((g) => counts[g] > 0).map((g) => (
        <div
          key={g}
          className={GRADES[g].bar}
          style={{ width: `${(counts[g] / total) * 100}%` }}
          data-tip={`${gradeText(g)} : ${counts[g]}`}
        />
      ))}
    </div>
  );
}

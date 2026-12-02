// Barre empilée des grades : une couleur par grade, largeur proportionnelle au nombre d'éléments.

import { GRADE_ORDER, GRADES, gradeText } from "../grades";
import type { GradeCounts } from "../types";

type Props = {
  counts: GradeCounts;
  thin?: boolean; // barre fine pour les leçons
};

export default function GradeBar({ counts, thin = false }: Props) {
  const total = GRADE_ORDER.reduce((sum, g) => sum + counts[g], 0);
  if (total === 0) return <p className="text-sm text-stone-500">Aucun élément.</p>;
  return (
    <div className={`flex overflow-hidden rounded-full bg-stone-100 ${thin ? "h-2.5" : "h-4"}`}>
      {GRADE_ORDER.filter((g) => counts[g] > 0).map((g) => (
        <div
          key={g}
          className={GRADES[g].bar}
          style={{ width: `${(counts[g] / total) * 100}%` }}
          title={`${gradeText(g)} : ${counts[g]}`}
        />
      ))}
    </div>
  );
}

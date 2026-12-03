// Trois segments à côté du grade d'un mot (D112 A) : Comprendre, Produire, Utiliser, chacun de
// la couleur de son propre niveau. Une compétence sans carte (copule pour "Utiliser", fiche
// kanji) n'a pas de segment.

import { GRADES, SKILLS, gradeText } from "../grades";
import type { Skills } from "../types";

export default function SkillSegments({ skills }: { skills: Skills }) {
  const shown = SKILLS.filter((s) => skills[s.key] !== null);
  if (shown.length === 0) return null;
  const title = shown
    .map((s) => {
      const grade = skills[s.key];
      return grade === null ? "" : `${s.label} : ${gradeText(grade)}`;
    })
    .join("\n");
  return (
    <span className="inline-flex items-center gap-0.5" title={title} aria-label={title}>
      {shown.map((s) => {
        const grade = skills[s.key];
        return (
          grade !== null && (
            <span key={s.key} aria-hidden="true" className={`h-2 w-3 rounded-[1px] ${GRADES[grade].bar}`} />
          )
        );
      })}
    </span>
  );
}

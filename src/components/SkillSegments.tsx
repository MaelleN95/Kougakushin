// Trois segments à côté du grade d'un mot (D112 A) : Reconnaître, Retrouver, Employer, chacun de
// la couleur de son propre niveau. Une compétence sans carte (copule pour "Employer", fiche
// kanji) n'a pas de segment. Un 4e segment, détaché, pour Conjuguer (D157 A) : il ne compte
// pas dans le grade du mot (D51), d'où l'écart.

import { GRADES, SKILLS, gradeText } from "../grades";
import type { ConjugationSkill, Skills } from "../types";

export default function SkillSegments({
  skills,
  conjugation = null,
}: {
  skills: Skills;
  conjugation?: ConjugationSkill | null;
}) {
  const shown = SKILLS.filter((s) => skills[s.key] !== null);
  if (shown.length === 0 && conjugation === null) return null;
  const lines = shown.map((s) => {
    const grade = skills[s.key];
    return grade === null ? "" : `${s.label} : ${gradeText(grade)}`;
  });
  if (conjugation !== null) lines.push(`Conjuguer : ${gradeText(conjugation.grade)}`);
  const title = lines.join("\n");
  return (
    <span className="inline-flex items-center gap-0.5" data-tip={title} aria-label={title}>
      {shown.map((s) => {
        const grade = skills[s.key];
        return (
          grade !== null && (
            <span key={s.key} aria-hidden="true" className={`h-2 w-3 rounded-[1px] ${GRADES[grade].bar}`} />
          )
        );
      })}
      {conjugation !== null && (
        <span aria-hidden="true" className={`ml-1 h-2 w-3 rounded-[1px] ${GRADES[conjugation.grade].bar}`} />
      )}
    </span>
  );
}

// Pastille d'un grade : "芽 め - pousse" (ou seulement le kanji en version courte).

import { GRADES, GRADE_HELP, gradeText } from "../grades";
import type { Grade } from "../types";

type Props = {
  grade: Grade | null;
  short?: boolean; // seulement le kanji, le reste en info-bulle
};

export default function GradeBadge({ grade, short = false }: Props) {
  if (grade === null) return <span className="text-xs text-stone-400">-</span>;
  return (
    <span
      className={`inline-block whitespace-nowrap rounded border px-1.5 text-xs ${GRADES[grade].badge}`}
      title={`${gradeText(grade)} : ${GRADE_HELP[grade]}`}
    >
      {short ? GRADES[grade].kanji : gradeText(grade)}
    </span>
  );
}

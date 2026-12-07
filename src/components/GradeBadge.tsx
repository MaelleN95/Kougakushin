// Pastille d'un grade : son nom (GradeName), ou seulement le kanji en version courte.
// L'info-bulle native ne sert que si le sens au survol est coupé (sinon, deux bulles).

import { useDisplay } from "../displaySettings";
import { GRADES, GRADE_HELP, gradeText } from "../grades";
import type { Grade } from "../types";
import GradeName from "./GradeName";
import UiText from "./UiText";

type Props = {
  grade: Grade | null;
  short?: boolean; // seulement le kanji, le reste en info-bulle
};

export default function GradeBadge({ grade, short = false }: Props) {
  const { hints } = useDisplay();
  if (grade === null) return <span className="text-xs text-muted">-</span>;
  return (
    <span
      className={`inline-block whitespace-nowrap rounded border px-1.5 text-xs ${GRADES[grade].badge}`}
      data-tip={hints ? undefined : `${gradeText(grade)} : ${GRADE_HELP[grade]}`}
    >
      {short ? <UiText text={GRADES[grade].kanji} /> : <GradeName grade={grade} />}
    </span>
  );
}

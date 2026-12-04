// Nom d'un grade : son kanji, avec furigana et sens au survol selon les réglages (UiText).
// Sens au survol coupé : la traduction est écrite à côté ("芽 - pousse"), sinon elle ne se
// lirait nulle part. withLabel : toujours écrite (légende des grades).

import { useDisplay } from "../displaySettings";
import { GRADES } from "../grades";
import type { Grade } from "../types";
import UiText from "./UiText";

type Props = { grade: Grade; withLabel?: boolean };

export default function GradeName({ grade, withLabel = false }: Props) {
  const { hints, furigana } = useDisplay();
  const g = GRADES[grade];
  const label = withLabel || !hints;
  return (
    <span className="whitespace-nowrap">
      <UiText text={g.kanji} />
      {label && !furigana && ` ${g.kana}`}
      {label && ` - ${g.label}`}
    </span>
  );
}

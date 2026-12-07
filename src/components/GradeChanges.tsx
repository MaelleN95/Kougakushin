// Bilan des grades d'une session (Réviser) ou d'une série (Traduction) : ce qui a monté et ce
// qui a baissé (D115 A ; remplace D52, qui n'annonçait que les montées). Une ligne "Employer"
// signale la compétence d'emploi en traduction, une ligne sans mention le grade du mot.

import { GRADES, GRADE_ORDER } from "../grades";
import type { Grade, GradeChange } from "../types";
import GradeName from "./GradeName";
import JpText from "./JpText";

// Petite pastille de couleur et grade en toutes lettres.
export function GradeChip({ grade }: { grade: Grade }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm">
      <span aria-hidden="true" className={`h-2.5 w-2.5 ${GRADES[grade].bar}`} />
      <GradeName grade={grade} />
    </span>
  );
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

function isUp(change: GradeChange): boolean {
  return GRADE_ORDER.indexOf(change.to) > GRADE_ORDER.indexOf(change.from);
}

export default function GradeChanges({ changes }: { changes: GradeChange[] }) {
  if (changes.length === 0) return null;
  const ups = changes.filter(isUp);
  const downs = changes.filter((c) => !isUp(c));
  return (
    <div className="space-y-4 border-t border-dashed border-line pt-4">
      {ups.length > 0 && (
        <ChangeList
          title={`Ça pousse : ${plural(ups.length, "hausse", "hausses")}`}
          arrow="▲"
          arrowClass="text-ok"
          changes={ups}
        />
      )}
      {downs.length > 0 && (
        <ChangeList
          title={`À reprendre : ${plural(downs.length, "baisse", "baisses")}`}
          arrow="▼"
          arrowClass="text-danger"
          changes={downs}
        />
      )}
    </div>
  );
}

type ListProps = {
  title: string;
  arrow: string;
  arrowClass: string;
  changes: GradeChange[];
};

function ChangeList({ title, arrow, arrowClass, changes }: ListProps) {
  return (
    <div className="space-y-2">
      <h4 className="font-medium">
        <span aria-hidden="true" className={`mr-1.5 ${arrowClass}`}>
          {arrow}
        </span>
        {title}
      </h4>
      <ul className="flex flex-col">
        {changes.map((c) => (
          <li
            key={`${c.item_id}-${c.kind}`}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft py-2"
          >
            <span className="flex items-baseline gap-2">
              <span className="font-jp text-lg">
                <JpText text={c.kanji ?? c.kana ?? ""} />
              </span>
              {c.kanji && c.kana && <span className="text-sm text-muted">{c.kana}</span>}
              {c.meaning && <span className="text-sm text-muted">· {c.meaning}</span>}
              {c.kind === "usage" && (
                <span className="rounded border border-line px-1 text-xs text-muted">Employer</span>
              )}
            </span>
            <span className="flex items-center gap-2">
              <GradeChip grade={c.from} />
              <span aria-label="devient">→</span>
              <GradeChip grade={c.to} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

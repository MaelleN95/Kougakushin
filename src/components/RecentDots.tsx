// Points des 5 dernières réponses en défi à un élément du carnet (D138 A) : vert si juste,
// rouge si raté, du plus ancien au plus récent. Rien tant que l'élément n'a jamais été posé.

import type { RulePart } from "../types";

// Réponses d'un élément d'après sa clé ("calendar.months:4" => partie "calendar.months").
export function recentOf(parts: RulePart[], key: string): boolean[] | undefined {
  const partId = key.split(":")[0];
  return parts.find((p) => p.id === partId)?.recent[key];
}

type Props = {
  answers: boolean[] | undefined;
  className?: string;
};

export default function RecentDots({ answers, className = "" }: Props) {
  if (answers === undefined || answers.length === 0) return null;
  const correct = answers.filter(Boolean).length;
  return (
    <span
      role="img"
      aria-label={`Défis : ${correct} ${correct > 1 ? "justes" : "juste"} sur les ${answers.length} dernières réponses`}
      data-tip={`Défis : ${correct} sur ${answers.length}`}
      className={`inline-flex items-center gap-[3px] ${className}`}
    >
      {answers.map((ok, i) => (
        <span key={i} className={`size-1.5 rounded-full ${ok ? "bg-ok" : "bg-danger"}`} />
      ))}
    </span>
  );
}

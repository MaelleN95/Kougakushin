// Liste des mots et fiches kanji avec leur grade (V2 point 3), filtrable, triée "les plus
// fragiles d'abord". Un clic déplie le détail du mot : ses trois compétences en français
// courant et ce qui manque pour le grade suivant (D112 A), puis, sur demande, le détail brut
// des cartes FSRS et les phrases où il a servi. Les grades viennent de Rust : ici, on ne fait
// que filtrer et trier pour l'affichage.

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../api";
import {
  CARD_LABELS,
  GRADE_ORDER,
  RATING_LABELS,
  SKILLS,
  STATE_LABELS,
  dbDate,
  formatDays,
  formatDbDate,
  gradeText,
  retentionText,
} from "../grades";
import type { LessonGroup } from "../lessonGroups";
import type { Grade, Lesson, UsageSentence, WordProgress } from "../types";
import GradeBadge from "./GradeBadge";
import { GradeChip } from "./GradeChanges";
import LessonOptions from "./LessonOptions";
import SkillSegments from "./SkillSegments";
import { SkeletonLines } from "./Skeleton";

type Props = {
  words: WordProgress[];
  lessons: Lesson[];
  groups: LessonGroup[];
};

type Kind = "" | "vocab" | "kanji";

// Rang d'un grade pour le tri ; sans grade (aucune carte) : à la fin.
function gradeRank(grade: Grade | null): number {
  return grade === null ? GRADE_ORDER.length : GRADE_ORDER.indexOf(grade);
}

// "les plus fragiles d'abord" : grade croissant, puis stabilité croissante.
export function byFragility(a: WordProgress, b: WordProgress): number {
  return (
    gradeRank(a.grade) - gradeRank(b.grade) ||
    a.weakest_stability - b.weakest_stability ||
    a.item_id - b.item_id
  );
}

function wordLabel(w: WordProgress): string {
  if (w.kind === "kanji") return w.kanji ?? "";
  return w.kanji ? `${w.kanji} (${w.kana ?? ""})` : (w.kana ?? "");
}

export default function WordProgressList({ words, lessons, groups }: Props) {
  const [lessonId, setLessonId] = useState("");
  const [grade, setGrade] = useState<Grade | "">("");
  const [kind, setKind] = useState<Kind>("");
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false); // D79 A
  const [openId, setOpenId] = useState<number | null>(null);

  const lessonTitle = useMemo(() => new Map(lessons.map((l) => [l.id, l.title])), [lessons]);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return words
      .filter((w) => showInactive || w.active)
      .filter((w) => lessonId === "" || w.lesson_id === Number(lessonId))
      .filter((w) => grade === "" || w.grade === grade)
      .filter((w) => kind === "" || w.kind === kind)
      .filter(
        (w) =>
          needle === "" ||
          [w.kana, w.kanji, ...w.meanings].some((t) => t?.toLowerCase().includes(needle)),
      )
      .sort(byFragility);
  }, [words, lessonId, grade, kind, search, showInactive]);

  return (
    <div className="card space-y-3">
      <h3 className="font-medium">Mes mots, du plus fragile au plus solide</h3>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="field w-40"
          placeholder="Rechercher"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="field w-auto" value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
          <option value="">Toutes les leçons</option>
          <LessonOptions groups={groups} />
        </select>
        <select
          className="field w-auto"
          value={grade}
          onChange={(e) => setGrade(e.target.value as Grade | "")}
        >
          <option value="">Tous les grades</option>
          {GRADE_ORDER.map((g) => (
            <option key={g} value={g}>
              {gradeText(g)}
            </option>
          ))}
        </select>
        <select className="field w-auto" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          <option value="">Mots et kanji</option>
          <option value="vocab">Mots</option>
          <option value="kanji">Kanji</option>
        </select>
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
          />
          Afficher les désactivés
        </label>
      </div>
      <p className="text-sm text-muted">{shown.length} élément(s)</p>

      <ul className="divide-y divide-line-soft">
        {shown.map((w) => (
          <li key={w.item_id} className={w.active ? "" : "text-muted"}>
            <button
              type="button"
              className="grid w-full grid-cols-[6rem_1fr_auto] items-baseline gap-x-3 gap-y-0.5 py-1.5 text-left sm:grid-cols-[7rem_10rem_1fr_7rem_6rem]"
              onClick={() => setOpenId(openId === w.item_id ? null : w.item_id)}
            >
              <span className="flex flex-col items-start gap-1">
                <GradeBadge grade={w.grade} />
                <SkillSegments skills={w.skills} />
              </span>
              <span className="font-medium">{wordLabel(w)}</span>
              <span className="truncate text-sm text-muted">{w.meanings.join(", ")}</span>
              <span className="hidden truncate text-xs text-muted sm:block">
                {lessonTitle.get(w.lesson_id) ?? ""}
              </span>
              <span className="hidden text-right text-xs text-muted sm:block">
                {w.next_review_at ? nextLabel(w.next_review_at) : "jamais vu"}
                {w.again_count > 0 && ` · ${w.again_count}× À revoir`}
              </span>
            </button>
            {openId === w.item_id && <WordDetail word={w} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

// "à revoir" si la date est passée, sinon la date locale.
function nextLabel(value: string): string {
  return dbDate(value) <= new Date() ? "à revoir" : `le ${formatDbDate(value)}`;
}

// Détail en français courant : "Comprendre · 葉 は - feuille · retenu ~12 jours".
function WordDetail({ word }: { word: WordProgress }) {
  const [raw, setRaw] = useState(false);
  const card = (direction: string) => word.cards.find((c) => c.direction === direction);
  const cardOf = { comprehension: card("jp_fr"), production: card("fr_jp"), usage: card("usage") };
  return (
    <div className="mb-2 space-y-2 rounded-xs bg-raised p-3 text-sm">
      {word.kind === "vocab" && (
        <ul className="space-y-1">
          {SKILLS.map((s) => {
            const grade = word.skills[s.key];
            const c = cardOf[s.key];
            if (grade === null || c === undefined) return null;
            let text = retentionText(c.state, c.stability);
            if (s.key === "usage" && c.state !== 0 && !c.has_success) {
              text += ", jamais encore juste";
            }
            return (
              <li key={s.key} className="grid grid-cols-[6.5rem_auto_1fr] items-center gap-3">
                <span className="font-medium" title={s.help}>
                  {s.label}
                </span>
                <GradeChip grade={grade} />
                <span className="text-muted">{text}</span>
              </li>
            );
          })}
        </ul>
      )}
      {word.next_step && <p>{word.next_step}</p>}
      <button type="button" className="text-xs text-muted underline" onClick={() => setRaw(!raw)}>
        {raw ? "Masquer le détail des cartes" : "Voir le détail des cartes"}
      </button>
      {raw && (
        <>
          <CardDetails word={word} />
          {word.skills.usage !== null && <UsageSentences itemId={word.item_id} />}
        </>
      )}
    </div>
  );
}

// Phrases de traduction où le mot a servi, lues à l'ouverture (D114 A).
function UsageSentences({ itemId }: { itemId: number }) {
  const [sentences, setSentences] = useState<UsageSentence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .listUsageSentences(itemId)
      .then(setSentences)
      .catch((e) => setError(errorMessage(e)));
  }, [itemId]);
  if (error) return <p className="error">{error}</p>;
  if (sentences === null) return <SkeletonLines lines={2} />;
  return (
    <div className="space-y-1">
      <h5 className="text-xs font-medium text-muted">Phrases d'utilisation</h5>
      {sentences.length === 0 ? (
        <p className="text-xs text-muted">Pas encore employé dans une traduction.</p>
      ) : (
        <ul className="space-y-1.5">
          {sentences.map((u, i) => (
            <li key={i} className="flex flex-col">
              <span className="text-xs text-muted">
                {formatDbDate(u.reviewed_at)} · {u.rating >= 2 ? "juste" : "en rouge"} · {u.french}
              </span>
              <span className="font-jp">{u.answer}</span>
              {u.verdict !== "correct" && <span className="font-jp text-copper">{u.correction}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CardDetails({ word }: { word: WordProgress }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="pr-3 font-normal">Carte</th>
            <th className="pr-3 font-normal">État</th>
            <th className="pr-3 font-normal">Stabilité</th>
            <th className="pr-3 font-normal">Prochaine</th>
            <th className="pr-3 font-normal">Révisions</th>
            <th className="font-normal">Dernières notes</th>
          </tr>
        </thead>
        <tbody>
          {word.cards.map((c, i) => (
            <tr key={i}>
              <td className="pr-3">
                {CARD_LABELS[c.direction]}
                {c.form && ` (${c.form})`}
              </td>
              <td className="pr-3">{STATE_LABELS[c.state] ?? c.state}</td>
              <td className="pr-3">{c.state === 0 ? "-" : formatDays(c.stability)}</td>
              <td className="pr-3">{c.state === 0 ? "-" : nextLabel(c.next_review_at)}</td>
              <td className="pr-3">{c.reps}</td>
              <td>{c.recent_ratings.map((r) => RATING_LABELS[r] ?? r).join(", ") || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-muted">
        Le grade suit la carte la plus faible
        {word.kind === "kanji"
          ? " (sens et lectures)"
          : " (français ↔ japonais) ; 花 demande une phrase juste, 桜 une utilisation à 花"}
        . La conjugaison ne compte pas.
      </p>
    </div>
  );
}

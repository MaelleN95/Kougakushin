// Onglet Statistiques (V2 point 3, D76 A) : chiffres clés, prochaine étape, régularité, grades
// au total et par leçon. Le détail de chaque mot est dans l'onglet Éléments (D116 A). Tout est
// calculé en Rust ; cet écran affiche.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { GRADE_HELP, GRADE_ORDER, GRADES, gradeText } from "../grades";
import { groupLabel, groupLessons, sectionLabel, hasTopics } from "../lessonGroups";
import type { Book, Lesson, StatsOverview, Topic, UsageStep } from "../types";
import ActivityCalendar from "./ActivityCalendar";
import GradeBar from "./GradeBar";
import PageHeader from "./PageHeader";
import { Loading, Skeleton } from "./Skeleton";
import { pageKanji } from "../pages";

type Props = {
  onTranslate?: () => void; // bouton du bloc "Prochaine étape" (D113 A)
  onShowItems?: () => void; // "Voir chaque mot et son grade" (D116 A)
};

export default function StatsPage({ onTranslate, onShowItems }: Props) {
  const [overview, setOverview] = useState<StatsOverview | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.getStatsOverview(),
      api.listLessons(),
      api.listBooks(),
      api.listTopics(),
    ])
      .then(([o, l, b, t]) => {
        setOverview(o);
        setLessons(l);
        setBooks(b);
        setTopics(t);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (overview === null) {
    // Forme de la page : les 5 chiffres clés, le calendrier, les barres de grades.
    return (
      <section className="space-y-6">
        <PageHeader kanji={pageKanji("stats")} title="Statistiques" />
        <Loading label="Calcul des statistiques" className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="card space-y-2">
                <Skeleton className="h-7 w-12" />
                <Skeleton className="h-3 w-full" />
              </div>
            ))}
          </div>
          <div className="card space-y-3">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="card space-y-3">
            <Skeleton className="h-4 w-20" />
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
        </Loading>
      </section>
    );
  }

  const groups = groupLessons(lessons, books, topics);
  const lessonGrades = new Map(overview.lessons.map((l) => [l.lesson_id, l.grades]));
  const rate =
    overview.success_rate === null ? "-" : `${Math.round(overview.success_rate * 100)} %`;

  return (
    <section className="space-y-6">
      <PageHeader kanji={pageKanji("stats")} title="Statistiques" />

      {/* 1. Chiffres clés */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <KeyFigure value={overview.active_words} label="mots actifs" />
        <KeyFigure value={overview.reviews_today} label="révisions aujourd'hui" />
        <KeyFigure value={overview.due_now} label="cartes à revoir maintenant" />
        <KeyFigure value={overview.streak_days} label="jour(s) d'affilée" />
        <KeyFigure value={rate} label="de réussite sur 30 jours" />
      </div>

      {/* Prochaine étape (D113 A) : ce que les traductions débloqueraient. */}
      <NextStep step={overview.next_step} onTranslate={onTranslate} />

      {/* 2. Régularité */}
      <div className="card space-y-2">
        <h3 className="font-medium">Régularité (12 semaines)</h3>
        <ActivityCalendar days={overview.days} />
      </div>

      {/* 3. Grades */}
      <div className="card space-y-4">
        <h3 className="font-medium">Grades</h3>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {GRADE_ORDER.map((g) => (
            <li key={g} className="flex items-center gap-2">
              <span className={`inline-block h-3 w-3 shrink-0 rounded-sm ${GRADES[g].bar}`} />
              <span>
                <span className="font-medium">{gradeText(g)}</span>
                <span className="text-muted"> : {GRADE_HELP[g]}</span>
              </span>
            </li>
          ))}
        </ul>
        <GradeLine label="Mots" counts={overview.word_grades} />
        <GradeLine label="Kanji" counts={overview.kanji_grades} />

        <div className="space-y-3 border-t border-line pt-3">
          <h4 className="text-sm font-medium">Par leçon (mots actifs)</h4>
          {groups.map((group) => (
            <div key={group.book?.id ?? "none"} className="space-y-2">
              {groups.length > 1 && <p className="text-sm font-medium">{groupLabel(group)}</p>}
              {group.sections.map((section) => {
                const shown = section.lessons.filter((l) => lessonGrades.has(l.id));
                if (shown.length === 0) return null;
                return (
                  <div key={section.topic?.id ?? "none"} className="space-y-1">
                    {hasTopics(group) && (
                      <p className="text-xs text-muted">{sectionLabel(section)}</p>
                    )}
                    {shown.map((lesson) => {
                      const counts = lessonGrades.get(lesson.id);
                      return (
                        counts && (
                          <GradeLine key={lesson.id} label={lesson.title} counts={counts} thin />
                        )
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Le détail de chaque mot est dans Éléments (D116 A). */}
      {onShowItems && (
        <button className="btn min-h-11 px-5" onClick={onShowItems}>
          Voir chaque mot et son grade
        </button>
      )}
    </section>
  );
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

// "12 mots n'attendent qu'une phrase pour fleurir" : rien si aucune utilisation n'attend.
function NextStep({ step, onTranslate }: { step: UsageStep; onTranslate?: () => void }) {
  const lines = [
    step.waiting_usage > 0 &&
      `${plural(step.waiting_usage, "mot n'attend", "mots n'attendent")} qu'une phrase juste pour passer à 花 fleur.`,
    step.usage_due > 0 &&
      `${plural(step.usage_due, "mot déjà employé est", "mots déjà employés sont")} à réemployer.`,
    step.never_used > 0 &&
      `${plural(step.never_used, "mot vu dans Réviser n'a", "mots vus dans Réviser n'ont")} jamais servi dans une traduction.`,
  ].filter((line): line is string => typeof line === "string");
  if (lines.length === 0) return null;
  return (
    <div className="card flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1">
        <h3 className="font-medium">Prochaine étape</h3>
        {lines.map((line) => (
          <p key={line} className="text-sm">
            {line}
          </p>
        ))}
        <p className="text-xs text-muted">
          Les traductions français → japonais leur donnent la priorité.
        </p>
      </div>
      {onTranslate && (
        <button className="btn-primary min-h-10" onClick={onTranslate}>
          Traduire des phrases
        </button>
      )}
    </div>
  );
}

function KeyFigure({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="card py-3 text-center">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

type GradeLineProps = {
  label: string;
  counts: StatsOverview["word_grades"];
  thin?: boolean;
};

// Libellé, barre empilée et effectifs : "種 12 · 芽 30 ...".
function GradeLine({ label, counts, thin = false }: GradeLineProps) {
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 text-sm">
      <span className="truncate" title={label}>
        {label}
      </span>
      <div className="space-y-0.5">
        <GradeBar counts={counts} thin={thin} />
        <p className="text-xs text-muted">
          {GRADE_ORDER.filter((g) => counts[g] > 0)
            .map((g) => `${GRADES[g].kanji} ${counts[g]}`)
            .join(" · ")}
        </p>
      </div>
    </div>
  );
}

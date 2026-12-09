// Onglet Statistiques au thème Nuit japonaise (maquette "Statistiques") : chiffres clés,
// prochaine étape (D113 A), régularité depuis le début (D90 A), carnet de sceaux (D91 A),
// grades au total et par leçon. Le détail de chaque mot est dans Éléments (D116 A). Tout est
// calculé en Rust ; cet écran affiche.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { GRADE_HELP, GRADE_ORDER, GRADES } from "../grades";
import { groupLabel, groupLessons, sectionLabel, hasTopics } from "../lessonGroups";
import type { Book, GradeCounts, Lesson, SealStatus, StatsOverview, Topic, UsageStep } from "../types";
import ActivityCalendar from "./ActivityCalendar";
import GradeBar from "./GradeBar";
import PageHeader from "./PageHeader";
import GradeName from "./GradeName";
import Seal from "./Seal";
import UiText from "./UiText";
import Sheet from "./Sheet";
import { Loading, Skeleton } from "./Skeleton";
import { pageKanji } from "../pages";

type Props = {
  onTranslate?: () => void; // bouton du bloc "Prochaine étape" (D113 A)
  onShowItems?: () => void; // "Voir chaque mot et son grade" (D116 A)
};

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
}

// "1er juin" : date "AAAA-MM-JJ" lue comme date locale.
function longDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const text = new Date(y, m - 1, d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  return d === 1 ? text.replace(/^1 /, "1er ") : text;
}

export default function StatsPage({ onTranslate, onShowItems }: Props) {
  const [overview, setOverview] = useState<StatsOverview | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getStatsOverview(), api.listLessons(), api.listBooks(), api.listTopics()])
      .then(([o, l, b, t]) => {
        setOverview(o);
        setLessons(l);
        setBooks(b);
        setTopics(t);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const header = <PageHeader kanji={pageKanji("stats")} title="Statistiques" />;

  if (error)
    return (
      <section className="space-y-6">
        {header}
        <p className="error">{error}</p>
      </section>
    );
  if (overview === null) {
    // Forme de la page : bandeau des chiffres, calendrier, carnet, grades.
    return (
      <section className="space-y-7">
        {header}
        <Loading label="Calcul des statistiques" className="space-y-7">
          <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className={`space-y-2 bg-night px-4 py-4 ${i === 4 ? "col-span-2 lg:col-span-1" : ""}`}>
                <Skeleton className="h-7 w-14" />
                <Skeleton className="h-3 w-24" />
              </div>
            ))}
          </div>
          <div className="space-y-3">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-36 w-full" />
          </div>
          <Skeleton className="h-44 w-full" />
        </Loading>
      </section>
    );
  }

  const groups = groupLessons(lessons, books, topics);
  const lessonGrades = new Map(overview.lessons.map((l) => [l.lesson_id, l.grades]));
  const rate = overview.success_rate === null ? "-" : `${Math.round(overview.success_rate * 100)} %`;
  const figures: { value: string; label: string }[] = [
    { value: overview.active_words.toLocaleString("fr-FR"), label: "mots activés" },
    { value: overview.reviews_today.toLocaleString("fr-FR"), label: "révisions aujourd'hui" },
    { value: overview.due_now.toLocaleString("fr-FR"), label: "cartes à réviser maintenant" },
    {
      value: String(overview.streak_days),
      label: overview.streak_days > 1 ? "jours d'affilée" : "jour d'affilée",
    },
    { value: rate, label: "de réussite sur 30 jours" },
  ];

  return (
    <section className="space-y-7">
      {header}

      {/* Chiffres clés : un bandeau à filets, 2 colonnes sur petit écran (la 5e sur toute la
          largeur), 5 sur grand. Les filets sont le fond (bg-line) vu entre les cases. */}
      <section aria-label="Chiffres clés" className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-5">
        {figures.map((f, i) => (
          <div
            key={f.label}
            className={`flex flex-col gap-0.5 bg-night px-4 py-4 sm:px-5 ${i === 4 ? "col-span-2 lg:col-span-1" : ""}`}
          >
            <span className="text-[28px] font-bold leading-tight">{f.value}</span>
            <span className="text-xs text-muted">{f.label}</span>
          </div>
        ))}
      </section>

      <NextStep step={overview.next_step} onTranslate={onTranslate} />

      {/* Régularité depuis le début (D90 A). */}
      <section className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-base font-semibold">Régularité depuis le début</h3>
          {overview.days.length > 0 && (
            <p className="text-[13px] text-muted">
              Premier jour : {longDate(overview.days[0].date)} ·{" "}
              {plural(overview.review_days, "jour", "jours")} d'étude · record :{" "}
              {plural(overview.record_days, "jour", "jours")} d'affilée
            </p>
          )}
        </div>
        {overview.days.length === 0 ? (
          <p className="text-sm text-muted">Le calendrier commencera à ta première révision ou ta première traduction.</p>
        ) : (
          <>
            <ActivityCalendar days={overview.days} />
            <p className="text-xs text-muted">
              Les révisions et les phrases traduites comptent. Un jour sans étude par semaine ne
              casse pas la série.
            </p>
          </>
        )}
      </section>

      <SealBook seals={overview.seals} />

      {/* Grades : légende, ensemble, puis chaque leçon. */}
      <section className="flex flex-col gap-4 rounded-[3px] border border-line-soft p-5 sm:p-6">
        <h3 className="text-base font-semibold">Grades</h3>
        <ul className="grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
          {GRADE_ORDER.map((g) => (
            <li key={g} className="flex items-start gap-2">
              <span aria-hidden="true" className={`mt-1 inline-block h-3 w-3 shrink-0 ${GRADES[g].bar}`} />
              <span>
                <span className="font-semibold">
                  <GradeName grade={g} withLabel />
                </span>
                <span className="text-muted">
                  {" : "}
                  <UiText text={GRADE_HELP[g]} />
                </span>
              </span>
            </li>
          ))}
        </ul>
        <GradeLine label="Mots" counts={overview.word_grades} />
        <GradeLine label="Kanji" counts={overview.kanji_grades} />

        {overview.lessons.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-line-soft pt-4">
            <h4 className="text-sm font-semibold">Par leçon (mots activés)</h4>
            {groups.map((group) => (
              <div key={group.book?.id ?? "none"} className="flex flex-col gap-2.5">
                {groups.length > 1 && <p className="text-[13px] font-semibold">{groupLabel(group)}</p>}
                {group.sections.map((section) => {
                  const shown = section.lessons.filter((l) => lessonGrades.has(l.id));
                  if (shown.length === 0) return null;
                  return (
                    <div key={section.topic?.id ?? "none"} className="flex flex-col gap-2">
                      {hasTopics(group) && <p className="text-xs text-muted">{sectionLabel(section)}</p>}
                      {shown.map((lesson) => {
                        const counts = lessonGrades.get(lesson.id);
                        return counts && <GradeLine key={lesson.id} label={lesson.title} counts={counts} thin />;
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Le détail de chaque mot est dans Éléments (D116 A). */}
      {onShowItems && (
        <button className="btn min-h-11 w-full px-5 sm:w-auto" onClick={onShowItems}>
          Voir chaque mot et son grade
        </button>
      )}
    </section>
  );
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
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-[3px] border border-line border-l-2 border-l-copper px-5 py-4">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        <h3 className="text-base font-semibold">Prochaine étape</h3>
        {lines.map((line) => (
          <p key={line} className="text-sm">
            <UiText text={line} />
          </p>
        ))}
        <p className="text-xs text-muted">Les traductions français → japonais leur donnent la priorité.</p>
      </div>
      {onTranslate && (
        <button className="btn-primary min-h-11 w-full px-5 sm:w-auto" onClick={onTranslate}>
          Traduire des phrases
        </button>
      )}
    </section>
  );
}

// Carnet de sceaux (D91 A) : les sceaux obtenus en vermillon, les autres en pointillés.
// Ordre fixe : un sceau obtenu ne déplace pas les autres.
function SealBook({ seals }: { seals: SealStatus[] }) {
  const next = seals.find((s) => !s.earned && s.remaining !== null);
  return (
    <Sheet className="flex flex-col gap-4 px-5 py-6 sm:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="flex items-baseline gap-2.5 text-base font-semibold">
          <span aria-hidden="true" className="font-mincho text-[22px] text-copper">
            <UiText text="御朱印帳" />
          </span>
          Carnet de sceaux
        </h3>
        {next && (
          <p className="text-[13px] text-muted">
            Prochain : <UiText text={next.kanji} /> {next.label}, {next.remaining}
          </p>
        )}
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-x-3 gap-y-4">
        {seals.map((s) => (
          <li key={s.kanji} className="flex flex-col items-center gap-2 text-center">
            {s.earned ? (
              <Seal kanji={s.kanji} size={52} />
            ) : (
              <Seal kanji={s.kanji} size={52} pending />
            )}
            <span className={`text-xs ${s.earned ? "text-ink" : "text-muted"}`}>
              {s.label}
              <span className="sr-only">{s.earned ? " : obtenu" : " : pas encore obtenu"}</span>
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

type GradeLineProps = {
  label: string;
  counts: GradeCounts;
  thin?: boolean;
};

// Libellé, barre empilée et effectifs : "種 12 · 芽 30 ...". Sur petit écran, le libellé
// passe au-dessus de la barre pour lui laisser toute la largeur.
function GradeLine({ label, counts, thin = false }: GradeLineProps) {
  return (
    <div className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-[minmax(0,10rem)_1fr] sm:items-center sm:gap-3">
      <span className="truncate" data-tip={label}>
        {label}
      </span>
      <div className="flex flex-col gap-0.5">
        <GradeBar counts={counts} thin={thin} label={label} />
        <p className="text-xs text-muted">
          {GRADE_ORDER.filter((g) => counts[g] > 0).map((g, i) => (
            <span key={g}>
              {i > 0 && " · "}
              <UiText text={GRADES[g].kanji} /> {counts[g]}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}

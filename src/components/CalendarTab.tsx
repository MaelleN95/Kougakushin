// Onglet "Calendrier" du carnet de règles : date du jour, mois en cours en grille (un clic sur
// un jour affiche sa lecture et sa règle), puis les douze mois. Lectures, irrégularités et
// règles viennent du catalogue Rust (list_rule_parts) ; ici, seulement la mise en page.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { RuleElement, RulePart } from "../types";
import RecentDots, { recentOf } from "./RecentDots";
import Furigana from "./Furigana";
import RulePartsBar, { PartSwitch } from "./RulePartsBar";
import { useDisplay } from "../displaySettings";
import Seal from "./Seal";
import { Loading, Skeleton } from "./Skeleton";
import TodayBanner from "./TodayBanner";
import JpText, { ContentWord } from "./JpText";

// Élément d'une partie par sa valeur : find("calendar.days", 4) => le 4 du mois.
function find(parts: RulePart[], partId: string, value: number): RuleElement | undefined {
  return parts.find((p) => p.id === partId)?.elements.find((e) => e.key === `${partId}:${value}`);
}

// Petit carré vermillon : lecture irrégulière (légende sous la grille).
function IrregularMark({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-[1px] bg-seal ${className}`} />;
}

type Props = {
  onChallenge: () => void; // lance le défi de 60 s du module (D148 A)
};

export default function CalendarTab({ onChallenge }: Props) {
  const [parts, setParts] = useState<RulePart[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Mois affiché : celui d'aujourd'hui (heure locale).
  const [today] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState(today.getDate());
  const { furigana } = useDisplay();

  useEffect(() => {
    api
      .listRuleParts("calendar")
      .then(setParts)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (parts === null) {
    return (
      <div className="flex flex-col gap-6">
        {error && <p className="error">{error}</p>}
        <Loading label="Chargement du calendrier" className="flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-80" />
        </Loading>
      </div>
    );
  }

  const year = today.getFullYear();
  const month = today.getMonth() + 1; // 1 à 12
  const daysInMonth = new Date(year, month, 0).getDate();
  const offset = new Date(year, month - 1, 1).getDay(); // 0 = dimanche, comme le catalogue
  const monthElement = find(parts, "calendar.months", month);
  const weekdays = Array.from({ length: 7 }, (_, i) => find(parts, "calendar.weekdays", i));
  const day = find(parts, "calendar.days", selectedDay);
  const dayWeekday = weekdays[(offset + selectedDay - 1) % 7];
  const months = parts.find((p) => p.id === "calendar.months");
  const weekdayPart = parts.find((p) => p.id === "calendar.weekdays");
  const dayPart = parts.find((p) => p.id === "calendar.days");
  // "Décembre" : le nom français du mois, avec sa majuscule.
  const monthName = monthElement
    ? monthElement.prompt.charAt(0).toUpperCase() + monthElement.prompt.slice(1)
    : "";

  return (
    <div className="flex flex-col gap-6">
      <RulePartsBar title="Calendrier" onChallenge={onChallenge} parts={parts} setParts={setParts} />
      <TodayBanner />

      <div className="flex flex-wrap items-start gap-5">
        <section
          aria-labelledby="month-title"
          className="flex min-w-0 flex-[3_1_480px] flex-col gap-3 rounded-[3px] border border-line bg-sheet p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h3 id="month-title" className="text-[17px] font-semibold">
              {monthName} {year}{" "}
              {monthElement && (
                <span className="font-jp font-normal text-muted">
                  <ContentWord word={monthElement.written}>
                    <Furigana kanji={monthElement.written} kana={monthElement.kana} show={furigana} />
                  </ContentWord>
                </span>
              )}
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <IrregularMark />
              lecture irrégulière
            </span>
          </div>
          {/* Interrupteurs des deux parties de la grille (D151 A). */}
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {weekdayPart && <PartSwitch part={weekdayPart} setParts={setParts} withName />}
            {dayPart && <PartSwitch part={dayPart} setParts={setParts} withName />}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {weekdays.map((w, i) => (
              <div key={i} className="flex flex-col items-center gap-0.5 pb-2 pt-1">
                <span className={`font-jp text-base ${i === 0 ? "text-seal" : ""}`}>
                  {w && <ContentWord word={w.written}>{w.written.charAt(0)}</ContentWord>}
                </span>
                <span className="whitespace-nowrap font-jp text-[10px] text-muted max-sm:hidden">
                  {w?.kana}
                </span>
              </div>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={`vide-${i}`} aria-hidden="true" />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const n = i + 1;
              const element = find(parts, "calendar.days", n);
              const selected = n === selectedDay;
              const isToday = n === today.getDate();
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${element?.prompt ?? n} : ${element?.kana ?? ""}`}
                  onClick={() => setSelectedDay(n)}
                  className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[2px] border-2 max-sm:min-h-11 ${
                    selected
                      ? "border-copper bg-raised"
                      : isToday
                        ? "border-seal/60 bg-seal/15"
                        : "border-transparent bg-line-soft hover:bg-raised"
                  }`}
                >
                  <span className="text-[15px] font-semibold">{n}</span>
                  {element?.irregular && <IrregularMark className="absolute right-1.5 top-1.5" />}
                  {isToday && <span className="text-[10px] text-copper max-sm:hidden">auj.</span>}
                </button>
              );
            })}
          </div>
        </section>

        <aside
          aria-live="polite"
          className="flex min-w-0 flex-[2_1_300px] flex-col gap-3 rounded-[3px] border border-line bg-sheet p-6 outline outline-1 -outline-offset-8 outline-copper/20"
        >
          {day && (
            <>
              <span className="flex items-center gap-3 font-mincho text-3xl text-muted">
                <JpText text={day.written} />
                {dayWeekday && (
                  <span>
                    （<ContentWord word={dayWeekday.written}>{dayWeekday.written.charAt(0)}</ContentWord>）
                  </span>
                )}
                {day.irregular && <Seal kanji="例" size={28} label="Lecture irrégulière" />}
              </span>
              <span className="font-jp text-4xl leading-tight">{day.kana}</span>
              <RecentDots answers={recentOf(parts, day.key)} />
              <span className="text-[13px] text-muted">
                {dayWeekday?.prompt} {selectedDay} {monthElement?.prompt} · {dayWeekday?.kana}
              </span>
              <p className="border-t border-dashed border-line pt-3 text-sm leading-relaxed text-muted">
                {day.rule ?? "Régulier : le nombre suivi de にち."}
              </p>
            </>
          )}
        </aside>
      </div>

      {months && (
        <section aria-labelledby="months-title" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h3 id="months-title" className="text-[17px] font-semibold">
                {months.name}
              </h3>
              <PartSwitch part={months} setParts={setParts} />
            </span>
            <p className="text-[13px] text-muted">{months.summary}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2">
            {months.elements.map((m) => (
              <div
                key={m.key}
                className={`flex flex-col gap-1 rounded-[2px] border px-3.5 py-3 ${
                  m.irregular ? "border-seal/70 bg-seal/15" : "border-transparent bg-line-soft"
                } ${m.key === monthElement?.key ? "outline-2 -outline-offset-2 outline-copper" : ""}`}
              >
                <span className="font-jp text-lg">
                  <JpText text={m.written} />
                </span>
                <span className={`font-jp text-sm ${m.irregular ? "font-bold text-copper" : ""}`}>
                  {m.kana}
                </span>
                <span className="text-[11px] text-muted">{m.prompt}</span>
                <RecentDots answers={months.recent[m.key]} />
              </div>
            ))}
          </div>
        </section>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

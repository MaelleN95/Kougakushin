// Calendrier de régularité depuis le premier jour d'étude (D90 A) : un carré par jour, une
// colonne par semaine (lundi en haut), plus cuivré quand il y a plus d'activité (révisions et
// phrases traduites additionnées : une phrase pèse comme une révision). Les jours à
// venir de la semaine en cours sont en pointillés. Jours en heure locale (calculés en Rust).
// Le calendrier défile à l'horizontale et s'ouvre sur la semaine la plus récente.

import { useLayoutEffect, useRef } from "react";
import type { DayCount } from "../types";

// Paliers de couleur selon l'activité du jour.
function shade(count: number): string {
  if (count === 0) return "bg-line-soft";
  if (count < 10) return "bg-copper/30";
  if (count < 30) return "bg-copper/60";
  return "bg-copper";
}

// "AAAA-MM-JJ" lu comme une date locale (sans décalage de fuseau).
function localDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

// Info-bulle d'une case : "12 révisions · 5 phrases traduites", sans les zéros inutiles.
function activityText(day: DayCount): string {
  const parts: string[] = [];
  if (day.count > 0 || day.sentences === 0) parts.push(`${day.count} révision${day.count > 1 ? "s" : ""}`);
  if (day.sentences > 0) parts.push(`${day.sentences} phrase${day.sentences > 1 ? "s" : ""} traduite${day.sentences > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
// Une ligne sur deux nommée, comme la maquette : assez pour se repérer, sans surcharger.
const WEEKDAYS = ["lun", "", "mer", "", "ven", "", "dim"];

// Case d'une semaine : un jour réel, un jour à venir, ou rien (avant le premier jour).
type Cell = { key: string; day: DayCount | null; future: boolean };

export default function ActivityCalendar({ days }: { days: DayCount[] }) {
  const scroller = useRef<HTMLDivElement>(null);

  // Ouverture sur la fin : la semaine en cours est toujours visible, même sur mobile.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [days]);

  if (days.length === 0) return null;

  // Du lundi de la première semaine au dimanche de la semaine en cours.
  const first = localDate(days[0].date);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const byDate = new Map(days.map((d) => [d.date, d]));
  const last = localDate(days[days.length - 1].date);
  const weeks: Cell[][] = [];
  for (let monday = start; monday <= last; monday = addDays(monday, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const date = addDays(monday, i);
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        return { key, day: byDate.get(key) ?? null, future: date > last };
      }),
    );
  }
  // Nom du mois au-dessus de la semaine qui contient son 1er ; la première colonne porte le
  // mois de son premier jour réel, sauf si le mois suivant commence moins de 3 semaines
  // après (les deux noms se chevaucheraient).
  const labels: (string | null)[] = weeks.map((week) => {
    const first = week.find((c) => localDate(c.key).getDate() === 1 && !c.future);
    return first ? MONTHS[localDate(first.key).getMonth()] : null;
  });
  const firstReal = weeks[0].find((c) => c.day !== null);
  const nextLabel = labels.findIndex((l, i) => i > 0 && l !== null);
  if (labels[0] === null && firstReal && (nextLabel === -1 || nextLabel >= 3)) {
    labels[0] = MONTHS[localDate(firstReal.key).getMonth()];
  }

  return (
    <div className="flex flex-col gap-2">
      <div ref={scroller} className="overflow-x-auto pb-1.5">
        <div className="flex w-max gap-2.5">
          <div aria-hidden="true" className="grid grid-rows-[14px_repeat(7,14px)] gap-[3px] text-[11px] leading-[14px] text-muted">
            <span />
            {WEEKDAYS.map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div role="img" aria-label="Calendrier des révisions et traductions depuis le premier jour" className="flex gap-[3px]">
            {weeks.map((week, w) => (
              <div key={week[0].key} className="grid grid-rows-[14px_repeat(7,14px)] gap-[3px]">
                <span aria-hidden="true" className="w-3.5 overflow-visible whitespace-nowrap text-[11px] leading-[14px] text-muted">
                  {labels[w]}
                </span>
                {week.map((cell) =>
                  cell.day ? (
                    <span
                      key={cell.key}
                      className={`h-3.5 w-3.5 ${shade(cell.day.count + cell.day.sentences)}`}
                      title={`${localDate(cell.key).toLocaleDateString("fr-FR", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })} : ${activityText(cell.day)}`}
                    />
                  ) : (
                    <span
                      key={cell.key}
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 ${cell.future ? "border border-dashed border-line" : ""}`}
                    />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1 text-xs text-muted">
        Moins
        {[0, 1, 10, 30].map((n) => (
          <span key={n} aria-hidden="true" className={`inline-block h-3 w-3 ${shade(n)}`} />
        ))}
        Plus
      </div>
    </div>
  );
}

// Calendrier de régularité : un carré par jour sur 12 semaines, une colonne par semaine
// (lundi en haut), plus foncé quand il y a plus de révisions. Jours en heure locale (Rust).

import type { DayCount } from "../types";

// Paliers de couleur selon le nombre de révisions du jour.
function shade(count: number): string {
  if (count === 0) return "bg-stone-100";
  if (count < 10) return "bg-red-200";
  if (count < 30) return "bg-red-400";
  return "bg-red-800";
}

// "AAAA-MM-JJ" lu comme une date locale (sans décalage de fuseau).
function localDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export default function ActivityCalendar({ days }: { days: DayCount[] }) {
  if (days.length === 0) return null;
  // Cases vides avant le premier jour, pour qu'il tombe sur la bonne ligne (lundi = 0).
  const offset = (localDate(days[0].date).getDay() + 6) % 7;
  return (
    <div className="space-y-2">
      <div className="grid w-fit grid-flow-col grid-rows-7 gap-1">
        {Array.from({ length: offset }, (_, i) => (
          <div key={`empty-${i}`} className="h-3.5 w-3.5" />
        ))}
        {days.map((day) => (
          <div
            key={day.date}
            className={`h-3.5 w-3.5 rounded-sm ${shade(day.count)}`}
            title={`${localDate(day.date).toLocaleDateString("fr-FR", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })} : ${day.count} révision(s)`}
          />
        ))}
      </div>
      <div className="flex items-center gap-1 text-xs text-stone-500">
        Moins
        {[0, 1, 10, 30].map((n) => (
          <span key={n} className={`inline-block h-3 w-3 rounded-sm ${shade(n)}`} />
        ))}
        Plus
      </div>
    </div>
  );
}

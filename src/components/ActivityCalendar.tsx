// Calendrier de régularité, comme celui de GitHub : il remplit toute la largeur disponible et
// s'ouvre sur la semaine en cours, collée à droite. Tout l'historique depuis le premier jour
// d'étude (D90 A) reste accessible avec les flèches (une page de semaines à la fois, jamais
// au-delà de la semaine en cours). Quand l'historique est plus court que la largeur, les
// semaines d'avant le premier jour comblent la gauche avec un style à part, distinct du
// "zéro activité" et du "pas encore venu".
// Un carré par jour, une colonne par semaine (lundi en haut), plus cuivré quand il y a plus
// d'activité (révisions et phrases traduites additionnées : une phrase pèse comme une révision).
// Jours en heure locale (calculés en Rust).

import { useLayoutEffect, useRef, useState } from "react";
import type { DayCount } from "../types";

// Couleur d'un jour, relative à ton record (le jour le plus actif de tout l'historique) :
// une rampe continue, donc deux jours différents n'ont jamais tout à fait la même teinte, et
// un nouveau record devient la case la plus vive (les autres se recalent par rapport à lui).
// Première moitié : du cuivre fondu dans le fond au cuivre plein. Seconde moitié : du cuivre
// vers la couleur du texte (crème en thème sombre, encre en thème clair), le plus contrasté
// avec le fond. Les variables de thème suivent le thème choisi.
function heat(count: number, record: number): string {
  if (count === 0) return "var(--k-line-soft)";
  const t = record > 0 ? Math.min(1, count / record) : 1;
  if (t <= 0.5) {
    const copper = Math.round(25 + (t / 0.5) * 75);
    return `color-mix(in srgb, var(--k-copper) ${copper}%, var(--k-line-soft))`;
  }
  const copper = Math.round(100 - ((t - 0.5) / 0.5) * 78);
  return `color-mix(in srgb, var(--k-copper) ${copper}%, var(--k-ink))`;
}

// Les trois cases "sans couleur", à distinguer d'un coup d'œil par la forme, pas seulement par
// une nuance (trop proche du fond sur le thème sombre) :
// - zéro activité : la case pleine habituelle (bg-line-soft) ;
// - avant le premier jour : un simple point au centre (rien ne pouvait s'y passer) ;
// - à venir : un contour en pointillés, vide.
const FUTURE = "border border-dashed border-line";

function BeforeCell({ size }: { size: string }) {
  return (
    <span aria-hidden="true" className={`flex items-center justify-center ${size}`}>
      <span className="h-1 w-1 bg-line" />
    </span>
  );
}

// Taille d'une case et écart entre les cases, en pixels (doivent suivre les classes h-3.5 et
// gap-[3px] ci-dessous) : sert à calculer combien de semaines tiennent dans la largeur.
const CELL = 14;
const GAP = 3;

// "AAAA-MM-JJ" lu comme une date locale (sans décalage de fuseau).
function localDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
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

// Case d'une semaine : un jour réel, un jour à venir, ou un jour d'avant le premier jour.
type Cell = { key: string; day: DayCount | null; future: boolean };

export default function ActivityCalendar({ days }: { days: DayCount[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const weekdays = useRef<HTMLDivElement>(null);
  // Nombre de semaines qui tiennent dans la largeur visible, recalculé quand elle change
  // (fenêtre redimensionnée, barre latérale repliée...).
  // 1 au premier rendu : la vraie valeur est mesurée avant l'affichage (useLayoutEffect).
  const [fitWeeks, setFitWeeks] = useState(1);
  // Décalage vers le passé, en semaines : 0 = la page qui finit sur la semaine en cours.
  const [back, setBack] = useState(0);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      // Largeur moins la colonne des jours de la semaine et son écart (gap-2.5 = 10px).
      // Au moins une semaine, même dans un conteneur minuscule.
      const free = el.clientWidth - (weekdays.current?.offsetWidth ?? 0) - 10;
      setFitWeeks(Math.max(1, Math.floor((free + GAP) / (CELL + GAP))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
    // Remesure si le calendrier apparaît après coup (premier jour d'étude dans la session).
  }, [days.length === 0]);

  if (days.length === 0) return null;

  // Semaines réelles : du lundi de la semaine du premier jour au dimanche de la semaine en
  // cours. La page affichée fait toujours `fitWeeks` semaines : on remonte de `back` semaines,
  // sans dépasser la première semaine réelle, et on complète devant par des jours d'avant.
  const first = localDate(days[0].date);
  const last = localDate(days[days.length - 1].date);
  const firstMonday = addDays(first, -((first.getDay() + 6) % 7));
  const lastMonday = addDays(last, -((last.getDay() + 6) % 7));
  // Math.round absorbe l'heure d'été (une semaine peut faire 167 ou 169 heures).
  const realWeeks = Math.round((lastMonday.getTime() - firstMonday.getTime()) / (7 * 86_400_000)) + 1;
  const maxBack = Math.max(0, realWeeks - fitWeeks);
  const shift = Math.min(back, maxBack); // la largeur a pu grandir depuis le dernier clic
  const pageEnd = addDays(lastMonday, -7 * shift);
  const start = addDays(pageEnd, -7 * (fitWeeks - 1));
  // Pas des flèches : une page moins une semaine, pour garder un repère commun.
  const step = Math.max(1, fitWeeks - 1);

  const byDate = new Map(days.map((d) => [d.date, d]));
  // Record : le jour le plus actif de tout l'historique, pas seulement de la page affichée.
  const record = Math.max(...days.map((d) => d.count + d.sentences));
  const weeks: Cell[][] = [];
  for (let monday = start; monday <= pageEnd; monday = addDays(monday, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const date = addDays(monday, i);
        const key = dayKey(date);
        return { key, day: byDate.get(key) ?? null, future: date > last };
      }),
    );
  }
  // Nom du mois au-dessus de la semaine qui contient son 1er (jours d'avant compris : le repère
  // reste lisible sur toute la largeur). La première colonne porte le mois de son lundi, sauf
  // si le mois suivant commence moins de 3 semaines après (les deux noms se chevaucheraient).
  const labels: (string | null)[] = weeks.map((week) => {
    const firstOfMonth = week.find((c) => localDate(c.key).getDate() === 1 && !c.future);
    return firstOfMonth ? MONTHS[localDate(firstOfMonth.key).getMonth()] : null;
  });
  // Un nom de mois déborde sur la colonne suivante : sur la toute dernière, il serait coupé.
  if (labels.length > 1) labels[labels.length - 1] = null;
  const nextLabel = labels.findIndex((l, i) => i > 0 && l !== null);
  if (labels[0] === null && (nextLabel === -1 || nextLabel >= 3)) {
    labels[0] = MONTHS[localDate(weeks[0][0].key).getMonth()];
  }

  // La légende ne montre que les cases présentes sur la page.
  const cells = weeks.flat();
  const hasBefore = cells.some((c) => !c.day && !c.future);
  const hasFuture = cells.some((c) => c.future);

  const dateText = (key: string) =>
    localDate(key).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  // Période affichée, à partir du premier jour réel visible : "du 26 nov. 2026 au 7 déc. 2026".
  const shortDate = (date: Date) =>
    date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  const shownFrom = start < first ? first : start;
  const shownTo = addDays(pageEnd, 6) > last ? last : addDays(pageEnd, 6);

  return (
    <div className="flex flex-col gap-2">
      {/* Navigation : période affichée à gauche, flèches à droite. Masquée quand tout
          l'historique tient dans la largeur (rien à parcourir). */}
      {maxBack > 0 && (
        <div className="flex items-center justify-between gap-3">
          <p aria-live="polite" className="text-xs text-muted">
            Du {shortDate(shownFrom)} au {shortDate(shownTo)}
          </p>
          <div className="flex gap-1">
            <NavButton
              label="Semaines précédentes"
              disabled={shift >= maxBack}
              onClick={() => setBack(Math.min(maxBack, shift + step))}
              path="M10 3 5 8l5 5"
            />
            <NavButton
              label="Semaines suivantes"
              disabled={shift === 0}
              onClick={() => setBack(Math.max(0, shift - step))}
              path="m6 3 5 5-5 5"
            />
          </div>
        </div>
      )}
      <div ref={scroller} className="overflow-hidden">
        <div className="ml-auto flex w-max gap-2.5">
          <div
            ref={weekdays}
            aria-hidden="true"
            className="grid grid-rows-[14px_repeat(7,14px)] gap-[3px] text-[11px] leading-[14px] text-muted"
          >
            <span />
            {WEEKDAYS.map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div
            role="img"
            aria-label="Calendrier des révisions et traductions depuis le premier jour"
            className="flex gap-[3px]"
          >
            {weeks.map((week, w) => (
              <div key={week[0].key} className="grid grid-rows-[14px_repeat(7,14px)] gap-[3px]">
                <span aria-hidden="true" className="w-3.5 overflow-visible whitespace-nowrap text-[11px] leading-[14px] text-muted">
                  {labels[w]}
                </span>
                {week.map((cell) =>
                  cell.day ? (
                    <span
                      key={cell.key}
                      className="h-3.5 w-3.5"
                      style={{ backgroundColor: heat(cell.day.count + cell.day.sentences, record) }}
                      data-tip={`${dateText(cell.key)} : ${activityText(cell.day)}`}
                    />
                  ) : cell.future ? (
                    <span key={cell.key} aria-hidden="true" className={`h-3.5 w-3.5 ${FUTURE}`} />
                  ) : (
                    <BeforeCell key={cell.key} size="h-3.5 w-3.5" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Légende : l'échelle d'activité à gauche, les deux cases "hors historique" à droite.
          Quand la place manque, le second groupe passe sous le premier. */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-xs text-muted">
        <div className="flex items-center gap-1">
          Moins
          <span aria-hidden="true" className="inline-block h-3 w-3" style={{ backgroundColor: heat(0, record) }} />
          {[0.1, 0.3, 0.5, 0.75, 1].map((t) => (
            <span key={t} aria-hidden="true" className="inline-block h-3 w-3" style={{ backgroundColor: heat(t * record, record) }} />
          ))}
          Plus · record {record}
        </div>
        <div className="flex items-center gap-4">
          {hasBefore && (
            <span className="flex items-center gap-1.5">
              <BeforeCell size="h-3 w-3" />
              Avant le premier jour
            </span>
          )}
          {hasFuture && (
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`inline-block h-3 w-3 ${FUTURE}`} />
              À venir
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// Flèche de navigation : bouton carré à filet, chevron dessiné en SVG (pas de bibliothèque
// d'icônes dans le projet). Désactivée = estompée et non cliquable.
function NavButton({
  label,
  disabled,
  onClick,
  path,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  path: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-tip={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center border border-field text-ink transition-colors hover:bg-raised disabled:[cursor:var(--cur-default)] disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d={path} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

// Champ de date maison (D161 A) : remplace <input type="date">, dont le calendrier natif ne
// peut pas être stylé. Valeur au format AAAA-MM-JJ, comme l'ancien champ et la base.
//
// Le calendrier est un "popover" (API du navigateur) : il s'affiche dans la couche supérieure,
// au-dessus de tout, sans être rogné par un conteneur ; le navigateur le ferme au clic à
// l'extérieur et avec Échap. Il est placé sous le champ par le positionnement par ancre CSS
// (anchor-name sur le bouton, position-anchor sur le calendrier).
// Il est rendu dans <body> par un portail : le champ est souvent dans un <label> (Field), et
// un clic dans le vide du calendrier "activerait" le label, donc le bouton, qui le fermerait.
//
// Clavier, dans la grille : flèches (jour, semaine), Page précédente / suivante (mois),
// Début / Fin (début ou fin de semaine), Entrée ou Espace (choisir), Échap (fermer).

import { useId, useRef, useState, type KeyboardEvent, type ToggleEvent } from "react";
import { createPortal } from "react-dom";

type Props = {
  value: string; // AAAA-MM-JJ
  onChange: (value: string) => void;
  className?: string;
};

const WEEKDAYS = ["lu", "ma", "me", "je", "ve", "sa", "di"];

const pad = (n: number) => String(n).padStart(2, "0");

// Date locale <-> texte AAAA-MM-JJ. Pas de toISOString : il passe en UTC (voir todayLocal).
function toText(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function fromText(text: string): Date {
  const [y, m, d] = text.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}
// Même jour du mois voisin, ramené au dernier jour si besoin (31 janvier + 1 mois = 28/29 février).
function addMonths(d: Date, months: number): Date {
  const last = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), last));
}
// Lundi = 0 ... dimanche = 6 (getDay() commence au dimanche).
const weekday = (d: Date) => (d.getDay() + 6) % 7;

// 6 semaines de 7 jours, du lundi précédant le 1er du mois : la grille garde la même hauteur.
function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = addDays(first, -weekday(first));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

function longDate(d: Date): string {
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
function monthTitle(d: Date): string {
  return d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

export default function DatePicker({ value, onChange, className = "" }: Props) {
  const selected = fromText(value);
  const today = toText(new Date());
  // Jour qui a le focus dans la grille ; son mois est le mois affiché.
  const [cursor, setCursor] = useState(selected);
  const popover = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  // useId donne un identifiant unique par champ ; on garde lettres et chiffres pour en faire
  // un nom d'ancre CSS valide ("--date-r1").
  const id = useId();
  const anchor = `--date-${id.replace(/[^a-zA-Z0-9]/g, "")}`;
  const popoverId = `date-${id.replace(/[^a-zA-Z0-9]/g, "")}`;

  // Déplace le focus sur un jour (et change de mois si besoin), après le rendu.
  function moveTo(day: Date) {
    setCursor(day);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${toText(day)}"]`)?.focus());
  }

  function choose(day: Date) {
    onChange(toText(day));
    popover.current?.hidePopover();
  }

  // À l'ouverture : on repart du jour choisi et on lui donne le focus.
  function onToggle(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState === "open") moveTo(fromText(value));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, () => Date> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
      Home: () => addDays(cursor, -weekday(cursor)),
      End: () => addDays(cursor, 6 - weekday(cursor)),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      moveTo(move());
    }
  }

  return (
    <>
      <button
        type="button"
        popoverTarget={popoverId}
        style={{ anchorName: anchor }}
        className={`field flex items-center justify-between gap-2 text-left ${className}`}
      >
        <span className="first-letter:uppercase">{longDate(selected)}</span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" className="shrink-0 text-muted">
          <rect x="2" y="3" width="12" height="11" rx="1.5" />
          <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" strokeLinecap="round" />
        </svg>
      </button>
      {createPortal(
        <div
          ref={popover}
          id={popoverId}
          popover="auto"
          role="dialog"
          aria-label="Choisir une date"
          onToggle={onToggle}
          style={{ positionAnchor: anchor }}
          className="date-popover w-72 rounded-[3px] border border-line bg-sheet p-3 text-ink shadow-[0_12px_32px_rgb(8_6_20/0.35)]"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" className="date-nav" aria-label="Mois précédent" onClick={() => moveTo(addMonths(cursor, -1))}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7.5 2.5L4 6l3.5 3.5" />
              </svg>
            </button>
            <span className="text-sm font-semibold first-letter:uppercase" aria-live="polite">
              {monthTitle(cursor)}
            </span>
            <button type="button" className="date-nav" aria-label="Mois suivant" onClick={() => moveTo(addMonths(cursor, 1))}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4.5 2.5L8 6l-3.5 3.5" />
              </svg>
            </button>
          </div>
          <div role="group" aria-label={monthTitle(cursor)} ref={grid} onKeyDown={onKeyDown} className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS.map((w) => (
              // Décor : chaque jour annonce déjà son nom complet ("lundi 7 décembre 2026").
              <span key={w} aria-hidden="true" className="pb-1 text-[11px] font-medium text-muted">
                {w}
              </span>
            ))}
            {monthGrid(cursor).map((day) => {
              const text = toText(day);
              const isSelected = text === value;
              const inMonth = day.getMonth() === cursor.getMonth();
              const isCursor = text === toText(cursor);
              return (
                <button
                  key={text}
                  type="button"
                  data-day={text}
                  // Un seul jour atteignable par Tab (le jour courant) ; les flèches font le reste.
                  tabIndex={isCursor ? 0 : -1}
                  aria-label={longDate(day)}
                  aria-pressed={isSelected}
                  aria-current={text === today ? "date" : undefined}
                  onClick={() => choose(day)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      choose(day);
                    }
                  }}
                  className={`date-day ${inMonth ? "" : "text-muted/60"}`}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-end border-t border-line-soft pt-2">
            <button type="button" className="text-[13px] text-copper hover:underline" onClick={() => choose(new Date())}>
              Aujourd'hui
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

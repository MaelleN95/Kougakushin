// Barre latérale permanente (D83) : logo, bouton d'ajout (Ctrl N, D88), un kanji par onglet,
// et la série de jours en bas. Sous 900 px de large, elle se réduit aux kanji (D98) :
// les libellés passent en info-bulle (title) et restent lus par les lecteurs d'écran (sr-only).

import { useEffect, useState } from "react";
import { api } from "../api";
import { PAGES, type Page } from "../pages";
import Seal from "./Seal";
import { Loading, Skeleton } from "./Skeleton";
import UiText from "./UiText";
import { useMediaQuery } from "../useMediaQuery";

type Props = {
  page: Page;
  onNavigate: (page: Page) => void;
  onAdd: () => void;
  paused: Page[]; // écrans dont la session est en pause (D95)
};

// Logo : motif asanoha (feuille de chanvre) simplifié, en traits cuivre.
function Logo() {
  return (
    <svg
      width="36"
      height="36"
      viewBox="0 0 36 36"
      aria-hidden="true"
      fill="none"
      className="shrink-0 stroke-copper"
      strokeWidth="1.4"
    >
      <polygon points="18,3 31,10.5 31,25.5 18,33 5,25.5 5,10.5" />
      <polyline points="5,10.5 18,18 31,10.5" />
      <line x1="18" y1="18" x2="18" y2="33" />
      <polyline points="18,3 11.5,14.25 18,18 24.5,14.25 18,3" />
      <polyline points="5,25.5 11.5,21.75 18,18" />
      <polyline points="31,25.5 24.5,21.75 18,18" />
    </svg>
  );
}

// Classe "réduite" : appliquée sous 900 px (variante Tailwind max-[900px]).
const NARROW_HIDDEN = "max-[900px]:sr-only";
// Barre repliée (icônes seules) : même seuil que NARROW_HIDDEN. Seulement là, les boutons ont
// une info-bulle native avec leur nom ; dépliée, le libellé est déjà écrit à côté.
const NARROW_QUERY = "(max-width: 900px)";

export default function Sidebar({ page, onNavigate, onAdd, paused }: Props) {
  const narrow = useMediaQuery(NARROW_QUERY);
  // undefined = première lecture en cours (squelette), null = lecture échouée (bloc masqué).
  const [streak, setStreak] = useState<{ days: number; due: number } | null | undefined>(
    undefined,
  );

  // Série et cartes dues relues à chaque changement d'écran : elles bougent après une révision.
  // Une erreur ici ne doit pas gêner la navigation : le bloc reste simplement vide.
  useEffect(() => {
    api
      .getStatsOverview()
      .then((o) => setStreak({ days: o.streak_days, due: o.due_now }))
      .catch(() => setStreak(null));
  }, [page]);

  return (
    <nav
      aria-label="Navigation principale"
      className="sticky top-0 flex h-screen w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r border-line-soft bg-deep px-4 py-7 max-[900px]:w-16 max-[900px]:px-2"
    >
      <div className="flex items-center gap-3 px-2 max-[900px]:justify-center max-[900px]:px-0">
        <Logo />
        <div className={`flex flex-col ${NARROW_HIDDEN}`}>
          <span className="text-[17px] font-bold tracking-wide">Kōgakushin</span>
          <span className="font-mincho text-[13px] text-muted">
            <UiText text="日本語の復習" />
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onAdd}
        data-tip={narrow ? "Ajouter un mot (Ctrl N)" : undefined}
        aria-current={page === "add" ? "page" : undefined}
        className="flex min-h-11 items-center justify-between gap-2 rounded-xs bg-primary px-3 aria-[current=page]:ring-2 aria-[current=page]:ring-copper aria-[current=page]:ring-offset-2 aria-[current=page]:ring-offset-deep text-sm font-semibold text-on-primary hover:brightness-110 max-[900px]:justify-center max-[900px]:px-0"
      >
        <span className="inline-flex items-center gap-2">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" stroke="currentColor" strokeWidth="1.8">
            <line x1="7" y1="1" x2="7" y2="13" />
            <line x1="1" y1="7" x2="13" y2="7" />
          </svg>
          <span className={NARROW_HIDDEN}>Ajouter un mot</span>
        </span>
        <kbd className={`text-[11px] font-medium opacity-80 ${NARROW_HIDDEN}`}>Ctrl N</kbd>
      </button>

      <ul className="flex flex-col gap-0.5">
        {PAGES.map((p) => {
          const current = p.id === page;
          const isPaused = paused.includes(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onNavigate(p.id)}
                aria-current={current ? "page" : undefined}
                data-tip={narrow ? (isPaused ? `${p.label} - en pause` : p.label) : undefined}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-xs px-2.5 text-left text-[15px] hover:bg-raised max-[900px]:justify-center max-[900px]:px-0 ${
                  current ? "bg-raised font-semibold" : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`relative w-6 text-center font-mincho text-lg ${current ? "text-copper" : "text-muted"}`}
                >
                  <UiText text={p.kanji} />
                  {/* Pastille de pause, visible même quand la barre est réduite. */}
                  {isPaused && (
                    <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-copper" />
                  )}
                </span>
                <span className={`flex flex-col ${NARROW_HIDDEN}`}>
                  {p.label}
                  {isPaused && (
                    <span className="text-xs font-medium text-copper">En pause · Reprendre</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {streak === undefined && (
        <Loading
          label="Chargement de la série"
          className="mt-auto flex items-center gap-3 border-t border-line-soft px-2 pt-3.5 max-[900px]:justify-center max-[900px]:px-0"
        >
          <Skeleton className="h-10 w-10 shrink-0" />
          <span className={`flex flex-1 flex-col gap-1.5 ${NARROW_HIDDEN}`}>
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-20" />
          </span>
        </Loading>
      )}
      {streak && (
        <div className="mt-auto flex items-center gap-3 border-t border-line-soft px-2 pt-3.5 max-[900px]:justify-center max-[900px]:px-0">
          <Seal kanji="続" />
          <span className={`flex flex-col gap-0.5 ${NARROW_HIDDEN}`}>
            <span className="text-sm font-semibold">
              {streak.days} {streak.days > 1 ? "jours" : "jour"} d'affilée
            </span>
            <span className="text-xs text-muted">
              {streak.due} {streak.due > 1 ? "cartes" : "carte"} à réviser
            </span>
          </span>
        </div>
      )}
    </nav>
  );
}

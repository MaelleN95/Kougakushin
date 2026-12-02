// Feuille de nuit (D85) : ce qui est à étudier (carte, phrase à traduire, détail d'un mot).
// Un cadre intérieur cuivre discret et quatre coins repères, comme une fiche posée sur la table.

import type { ReactNode } from "react";

// Les quatre coins : position et côtés de bordure de chacun.
const CORNERS = [
  "left-3 top-3 border-l-2 border-t-2",
  "right-3 top-3 border-r-2 border-t-2",
  "bottom-3 left-3 border-b-2 border-l-2",
  "bottom-3 right-3 border-b-2 border-r-2",
];

type Props = {
  children: ReactNode;
  className?: string; // marges internes, alignement... propres à chaque écran
};

export default function Sheet({ children, className = "" }: Props) {
  return (
    <div
      className={`relative rounded-[3px] border border-line bg-sheet shadow-[0_18px_40px_rgb(8_6_20/0.35)] outline outline-1 -outline-offset-[10px] outline-copper/25 ${className}`}
    >
      {CORNERS.map((c) => (
        <span key={c} aria-hidden="true" className={`absolute h-4 w-4 border-copper ${c}`} />
      ))}
      {children}
    </div>
  );
}

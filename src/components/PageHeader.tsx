// En-tête commun à tous les écrans : un grand kanji de décor en mincho (D86) à côté du titre.
// Le kanji est masqué aux lecteurs d'écran (aria-hidden) : c'est un ornement, le titre suffit.
// Furigana et sens au survol selon les réglages (UiText).

import type { ReactNode } from "react";
import UiText from "./UiText";

type Props = {
  kanji: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode; // boutons à droite (ex. "Terminer la session")
};

export default function PageHeader({ kanji, title, subtitle, actions }: Props) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line-soft pb-4">
      <div className="flex items-end gap-4">
        <span aria-hidden="true" className="whitespace-nowrap font-mincho text-4xl leading-none text-copper">
          <UiText text={kanji} />
        </span>
        <div className="flex flex-col gap-0.5">
          <h2 className="text-2xl font-semibold">{title}</h2>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {/* Sur mobile, la ligne d'actions prend toute la largeur (ses enfants extensibles la
          remplissent). */}
      {actions && <div className="flex flex-wrap items-center gap-3 max-sm:w-full">{actions}</div>}
    </header>
  );
}

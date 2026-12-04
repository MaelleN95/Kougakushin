// Sceau vermillon (D87) : un kanji crème en mincho sur un carré légèrement penché, comme un tampon.
// Sert aux récompenses (carnet de sceaux, D91), aux verdicts et à la série de jours.
// Furigana activés : la lecture est écrite au-dessus du tampon (dans le tampon, elle serait
// illisible). Sens au survol : info-bulle commune aux kanji de l'interface (UiText).

import { useDisplay } from "../displaySettings";
import { uiKanji } from "../uiKanji";
import { useHint } from "./UiText";

type Props = {
  kanji: string;
  size?: number; // côté du carré, en pixels
  label?: string; // texte pour les lecteurs d'écran ; sans label, le sceau est décoratif
  pending?: boolean; // sceau pas encore gagné : contour en pointillés, sans encre
};

export default function Seal({ kanji, size = 34, label, pending = false }: Props) {
  const { furigana } = useDisplay();
  const entry = uiKanji(kanji);
  const hover = useHint(kanji, entry);
  const stamp = pending
    ? "rounded-xs border border-dashed border-muted font-bold text-muted"
    : "-rotate-3 rounded-xs bg-seal font-bold text-on-seal";
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-flex shrink-0 flex-col items-center gap-0.5 ${hover.onMouseEnter ? "cursor-help" : ""}`}
      {...hover}
    >
      {furigana && entry && (
        <span className="whitespace-nowrap font-jp text-[10px] leading-none text-muted">{entry.kana}</span>
      )}
      <span
        className={`inline-flex items-center justify-center font-mincho ${stamp}`}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.56) }}
      >
        {kanji}
      </span>
    </span>
  );
}

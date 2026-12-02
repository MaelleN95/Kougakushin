// Mot japonais avec sa lecture au-dessus des kanji (balise <ruby>, D84 et D99 A).
// show = false : le mot seul, sans lecture (touche F dans Réviser).

import { splitFurigana } from "../furigana";

type Props = {
  kanji: string;
  kana: string;
  show: boolean;
};

export default function Furigana({ kanji, kana, show }: Props) {
  if (!show) return <>{kanji}</>;
  return (
    <>
      {splitFurigana(kanji, kana).map((part, i) =>
        part.reading === null ? (
          <span key={i}>{part.text}</span>
        ) : (
          // <rt> : texte posé au-dessus, à la moitié de la taille du mot ; couleur dans App.css.
          <ruby key={i}>
            {part.text}
            <rt>{part.reading}</rt>
          </ruby>
        ),
      )}
    </>
  );
}

// Kanji de l'interface (titres, barre latérale, sceaux, grades) : furigana si le réglage est
// actif, et au survol une info-bulle avec le sens (et le romaji s'il est activé). Les mots
// reconnus sont ceux de uiKanji.ts ; le reste du texte s'affiche tel quel.
// Une seule info-bulle pour toute l'application (HintLayer, posé par App) : en position fixe,
// elle n'est jamais rognée par un conteneur qui défile (barre latérale, tableau).

import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useDisplay } from "../displaySettings";
import { toRomaji } from "../romaji";
import { splitUiText, uiKanji, type UiKanji } from "../uiKanji";
import Furigana from "./Furigana";

// --- Info-bulle partagée ---

type Hint = { word: string; entry: UiKanji; x: number; top: number; bottom: number };
let hint: Hint | null = null;
const listeners = new Set<() => void>();

function setHint(next: Hint | null) {
  hint = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Gestionnaires de survol d'un mot ; rien si le réglage "sens au survol" est coupé.
export function useHint(word: string, entry: UiKanji | undefined) {
  const { hints } = useDisplay();
  if (!hints || entry === undefined) return {};
  return {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      const r = event.currentTarget.getBoundingClientRect();
      setHint({ word, entry, x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
    },
    onMouseLeave: () => setHint(null),
  };
}

// Posé une fois dans App. Sous le mot, ou au-dessus s'il est en bas de l'écran.
export function HintLayer() {
  const current = useSyncExternalStore(subscribe, () => hint);
  const { furigana, romaji } = useDisplay();
  // Clic ou défilement : la bulle disparaît (le mot survolé a pu bouger ou disparaître).
  useEffect(() => {
    const clear = () => setHint(null);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("mousedown", clear);
    return () => {
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("mousedown", clear);
    };
  }, []);
  if (current === null) return null;
  const below = current.bottom < window.innerHeight - 120;
  // Ni trop à gauche ni trop à droite : la bulle (240 px au plus) reste dans la fenêtre.
  const x = Math.min(Math.max(current.x, 130), window.innerWidth - 130);
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-[60] flex max-w-60 -translate-x-1/2 flex-col gap-0.5 rounded-[2px] border border-line bg-sheet px-3 py-2 text-left shadow-[0_8px_24px_rgb(8_6_20/0.35)]"
      style={below ? { left: x, top: current.bottom + 6 } : { left: x, bottom: window.innerHeight - current.top + 6 }}
    >
      <span className="flex items-baseline gap-2">
        <span className="font-jp text-base text-ink">{current.word}</span>
        {!furigana && <span className="font-jp text-xs text-muted">{current.entry.kana}</span>}
        {romaji && <span className="text-xs italic text-muted">{toRomaji(current.entry.kana)}</span>}
      </span>
      <span className="text-xs leading-snug text-muted">{current.entry.meaning}</span>
    </div>
  );
}

// --- Mots et textes ---

// Un mot du dictionnaire : ruby si les furigana sont actifs, info-bulle au survol.
function UiWord({ word, entry }: { word: string; entry: UiKanji }) {
  const { furigana } = useDisplay();
  const hover = useHint(word, entry);
  return (
    <span {...hover} className={hover.onMouseEnter ? "cursor-help" : undefined}>
      <Furigana kanji={word} kana={entry.kana} show={furigana} />
    </span>
  );
}

type Props = { text: string };

// Texte d'interface : chaque mot connu de uiKanji.ts reçoit ses furigana et son info-bulle.
export default function UiText({ text }: Props): ReactNode {
  return splitUiText(text).map((piece, i) =>
    piece.entry === null ? <span key={i}>{piece.text}</span> : <UiWord key={i} word={piece.text} entry={piece.entry} />,
  );
}

// Lecture d'un kanji d'interface, pour les sceaux (furigana posés au-dessus du tampon).
export function uiReading(word: string): string | undefined {
  return uiKanji(word)?.kana;
}

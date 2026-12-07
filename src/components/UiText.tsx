// Kanji de l'interface (titres, barre latérale, sceaux, grades) : furigana si le réglage est
// actif, et au survol une info-bulle avec le sens (et le romaji s'il est activé). Les mots
// reconnus sont ceux de uiKanji.ts ; le reste du texte s'affiche tel quel.
// Une seule info-bulle pour toute l'application (HintLayer, posé par App) : en position fixe,
// elle n'est jamais rognée par un conteneur qui défile (barre latérale, tableau).
// Elle sert aussi d'info-bulle générale (D159 A) : tout élément qui porte data-tip="..." la
// montre au survol (après un court délai) et au focus clavier. Elle remplace l'attribut
// HTML title, dont la bulle est dessinée par Windows et ne peut pas être stylée.
// Les kanji du contenu (tes mots, le carnet de règles) passent par JpText.tsx (D164 A).

import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useDisplay } from "../displaySettings";
import { toRomaji } from "../romaji";
import type { ContentEntry } from "../contentKanji";
import { splitUiText, uiKanji, type UiKanji } from "../uiKanji";
import Furigana from "./Furigana";

// --- Info-bulle partagée ---

// Union discriminée par "kind" (comme un enum Rust à variantes) : un kanji d'interface, un
// mot du contenu, ou un texte libre venu de data-tip. TypeScript sait, après un test sur kind,
// quels champs existent.
type Place = { x: number; top: number; bottom: number };
type Hint = (
  | { kind: "kanji"; word: string; entry: UiKanji }
  | { kind: "content"; entry: ContentEntry }
  | { kind: "text"; text: string }
) &
  Place;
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

function placeOf(el: Element): Place {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom };
}

// Délai avant l'info-bulle générale : assez long pour ne pas clignoter quand la souris
// traverse l'écran, assez court pour ne pas faire attendre.
const TIP_DELAY = 350;

// Info-bulles data-tip : une seule écoute sur le document (délégation d'événements), au lieu
// d'un gestionnaire par élément. closest() remonte jusqu'à l'ancêtre qui porte data-tip.
function useTextTips() {
  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    const tipOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null;
    const show = (el: HTMLElement) => {
      const text = el.dataset.tip;
      if (text) setHint({ kind: "text", text, ...placeOf(el) });
    };
    const hide = () => {
      window.clearTimeout(timer);
      current = null;
      if (hint?.kind === "text") setHint(null);
    };
    const over = (event: PointerEvent) => {
      const el = tipOf(event.target);
      if (el === current) return;
      hide();
      if (el === null) return;
      current = el;
      timer = window.setTimeout(() => show(el), TIP_DELAY);
    };
    // Souris sortie de la fenêtre : relatedTarget est null.
    const out = (event: PointerEvent) => {
      if (event.relatedTarget === null) hide();
    };
    // Focus au clavier seulement (:focus-visible) : un clic ne doit pas laisser de bulle.
    const focusIn = (event: FocusEvent) => {
      const el = tipOf(event.target);
      if (el !== null && el.matches(":focus-visible")) {
        hide();
        current = el;
        show(el);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", hide);
    document.addEventListener("keydown", key);
    return () => {
      hide();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("keydown", key);
    };
  }, []);
}

// Gestionnaires de survol d'un mot ; rien si le réglage "sens au survol" est coupé.
export function useHint(word: string, entry: UiKanji | undefined) {
  const { hints } = useDisplay();
  if (!hints || entry === undefined) return {};
  return {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      setHint({ kind: "kanji", word, entry, ...placeOf(event.currentTarget) });
    },
    onMouseLeave: () => setHint(null),
  };
}

// Même chose pour un mot du contenu (JpText.tsx) ; le réglage est vérifié par l'appelant.
export function contentHover(entry: ContentEntry) {
  return {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => {
      setHint({ kind: "content", entry, ...placeOf(event.currentTarget) });
    },
    onMouseLeave: () => setHint(null),
  };
}

// Posé une fois dans App. Sous le mot, ou au-dessus s'il est en bas de l'écran.
export function HintLayer() {
  const current = useSyncExternalStore(subscribe, () => hint);
  const { furigana, romaji } = useDisplay();
  useTextTips();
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
  // Ni trop à gauche ni trop à droite : la bulle (256 px au plus) reste dans la fenêtre.
  const x = Math.min(Math.max(current.x, 136), window.innerWidth - 136);
  return (
    <div
      role="tooltip"
      className="tip pointer-events-none fixed z-[60] flex w-max max-w-64 -translate-x-1/2 flex-col gap-0.5 rounded-[3px] border border-line bg-sheet px-3 py-2 text-left shadow-[0_8px_24px_rgb(8_6_20/0.35)]"
      style={below ? { left: x, top: current.bottom + 6 } : { left: x, bottom: window.innerHeight - current.top + 6 }}
    >
      {current.kind === "text" ? (
        // pre-line : un "\n" dans le texte passe à la ligne (compétences d'un mot).
        <span className="whitespace-pre-line text-xs leading-snug text-ink">{current.text}</span>
      ) : current.kind === "content" ? (
        // Pas de furigana sur le contenu : la lecture est toujours dans la bulle.
        <KanjiHint
          word={current.entry.word}
          entry={current.entry}
          furigana={false}
          romaji={romaji && current.entry.romaji}
        />
      ) : (
        <KanjiHint word={current.word} entry={current.entry} furigana={furigana} romaji={romaji} />
      )}
    </div>
  );
}

function KanjiHint({ word, entry, furigana, romaji }: { word: string; entry: UiKanji; furigana: boolean; romaji: boolean }) {
  return (
    <>
      <span className="flex items-baseline gap-2">
        <span className="font-jp text-base text-ink">{word}</span>
        {!furigana && <span className="font-jp text-xs text-muted">{entry.kana}</span>}
        {romaji && <span className="text-xs italic text-muted">{toRomaji(entry.kana)}</span>}
      </span>
      <span className="text-xs leading-snug text-muted">{entry.meaning}</span>
    </>
  );
}

// --- Mots et textes ---

// Un mot du dictionnaire : ruby si les furigana sont actifs, info-bulle au survol.
function UiWord({ word, entry }: { word: string; entry: UiKanji }) {
  const { furigana } = useDisplay();
  const hover = useHint(word, entry);
  return (
    <span {...hover} className={hover.onMouseEnter ? "hint" : undefined}>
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

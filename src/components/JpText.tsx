// Texte japonais du contenu (D164 A) : chaque mot connu (tes mots, tes fiches kanji, le
// carnet de règles, à défaut les kanji de l'interface) montre sa lecture et son sens au survol.
// Contrairement à UiText, aucun furigana n'est ajouté : la mise en page du contenu ne change pas.
//
// Exception : une question en cours. Dans <ContentHints off>, rien ne s'affiche au survol,
// sinon l'info-bulle donnerait la réponse (recto d'une carte, phrase à traduire, question d'un
// défi). Le contexte React (createContext) sert ici de "variable de zone" : tout composant
// placé dedans, même loin, lit la valeur sans qu'on la passe de parent en enfant.

import { createContext, useContext, type ReactNode } from "react";
import { contentAt, contentEntry, useContentVersion, type ContentEntry } from "../contentKanji";
import { useDisplay } from "../displaySettings";
import { uiAt, uiKanji } from "../uiKanji";
import { contentHover } from "./UiText";

const HintsOn = createContext(true);

// Zone sans info-bulle de contenu : off = true tant que la question n'a pas de réponse.
export function ContentHints({ off, children }: { off: boolean; children: ReactNode }) {
  return <HintsOn.Provider value={!off}>{children}</HintsOn.Provider>;
}

// Vrai si les info-bulles de contenu s'affichent ici (réglage actif, hors question en cours).
function useContentHintsOn(): boolean {
  const { hints } = useDisplay();
  return useContext(HintsOn) && hints;
}

type Piece = { text: string; entry: ContentEntry | null };

// Découpe : à chaque position, le plus long mot connu, du contenu ou de l'interface (le
// contenu gagne à longueur égale). Les autres caractères restent du texte ordinaire.
function split(text: string): Piece[] {
  const pieces: Piece[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const content = contentAt(text, i);
    const ui = uiAt(text, i);
    let found: { length: number; entry: ContentEntry } | null = content;
    if (ui !== undefined && (content === null || ui.length > content.length)) {
      const e = uiKanji(ui);
      if (e !== undefined) found = { length: ui.length, entry: { word: ui, kana: e.kana, meaning: e.meaning, romaji: true } };
    }
    if (found === null) {
      plain += text[i];
      i += 1;
      continue;
    }
    if (plain) pieces.push({ text: plain, entry: null });
    plain = "";
    pieces.push({ text: text.slice(i, i + found.length), entry: found.entry });
    i += found.length;
  }
  if (plain) pieces.push({ text: plain, entry: null });
  return pieces;
}

function Hinted({ entry, children }: { entry: ContentEntry; children: ReactNode }) {
  return (
    <span className="hint" {...contentHover(entry)}>
      {children}
    </span>
  );
}

// Phrase ou mot japonais : les mots connus reçoivent leur info-bulle.
export default function JpText({ text }: { text: string }): ReactNode {
  useContentVersion(); // redessine quand le dictionnaire est rechargé
  const on = useContentHintsOn();
  if (!on) return text;
  return split(text).map((piece, i) =>
    piece.entry === null ? (
      <span key={i}>{piece.text}</span>
    ) : (
      <Hinted key={i} entry={piece.entry}>
        {piece.text}
      </Hinted>
    ),
  );
}

// Mot affiché autrement que par du texte brut (avec ses furigana en <ruby>, ou une seule
// lettre d'un mot) : l'info-bulle couvre tout le bloc si le dictionnaire connaît le mot tel
// quel, ou à défaut par son début (forme conjuguée : 食べます renvoie à 食べる).
// entry : lecture et sens déjà connus de l'écran (date du jour), sans dictionnaire.
type WordProps = { word: string; entry?: ContentEntry; children: ReactNode };
export function ContentWord({ word, entry: given, children }: WordProps): ReactNode {
  useContentVersion();
  const on = useContentHintsOn();
  const entry = on ? (given ?? contentEntry(word) ?? contentAt(word, 0)?.entry) : undefined;
  if (entry === undefined) return children;
  return <Hinted entry={entry}>{children}</Hinted>;
}

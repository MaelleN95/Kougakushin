// Kanji de l'interface (titres, barre latérale, sceaux, grades, verdicts) : leur lecture et leur
// sens, pour les furigana et l'info-bulle au survol. Ce ne sont pas des mots de cours : ils
// n'ont pas de carte. Le romaji n'est pas écrit ici, il est calculé depuis le kana (romaji.ts).
// Lecture choisie : celle du mot dont le kanji est tiré (課 か comme dans 第一課).

import { GRADES, GRADE_ORDER } from "./grades";

export type UiKanji = { kana: string; meaning: string };

const ENTRIES: Record<string, UiKanji> = {
  // En-têtes des écrans (pages.ts).
  復習: { kana: "ふくしゅう", meaning: "révision" },
  翻訳: { kana: "ほんやく", meaning: "traduction" },
  会話: { kana: "かいわ", meaning: "conversation" },
  語彙: { kana: "ごい", meaning: "vocabulaire" },
  文法: { kana: "ぶんぽう", meaning: "grammaire" },
  漢字: { kana: "かんじ", meaning: "kanji, caractères chinois" },
  成長: { kana: "せいちょう", meaning: "croissance, progrès" },
  課: { kana: "か", meaning: "leçon" },
  設定: { kana: "せってい", meaning: "réglages" },
  新語: { kana: "しんご", meaning: "mot nouveau" },
  // Barre latérale : un kanji par écran, tiré du mot de l'en-tête.
  復: { kana: "ふく", meaning: "revenir, refaire (de 復習, révision)" },
  訳: { kana: "やく", meaning: "traduction" },
  話: { kana: "はなし", meaning: "parole, conversation" },
  語: { kana: "ご", meaning: "mot, langue" },
  文: { kana: "ぶん", meaning: "phrase, écrit" },
  漢: { kana: "かん", meaning: "la Chine ancienne (de 漢字, kanji)" },
  績: { kana: "せき", meaning: "résultats" },
  設: { kana: "せつ", meaning: "installer (de 設定, réglages)" },
  日本語: { kana: "にほんご", meaning: "langue japonaise" },
  // Sceaux.
  例: { kana: "れい", meaning: "exemple, exception : lecture irrégulière à retenir" },
  済: { kana: "ずみ", meaning: "terminé" },
  続: { kana: "ぞく", meaning: "continuer : jours d'affilée" },
  暦: { kana: "こよみ", meaning: "calendrier" },
  数: { kana: "かず", meaning: "nombre" },
  指: { kana: "ゆび", meaning: "doigt : montrer du doigt" },
  形: { kana: "かたち", meaning: "forme" },
  誤: { kana: "ご", meaning: "erreur" },
  初: { kana: "はつ", meaning: "première fois" },
  三: { kana: "さん", meaning: "trois" },
  七: { kana: "なな", meaning: "sept" },
  月: { kana: "つき", meaning: "lune, mois" },
  百: { kana: "ひゃく", meaning: "cent" },
  千: { kana: "せん", meaning: "mille" },
  御朱印帳: { kana: "ごしゅいんちょう", meaning: "carnet de sceaux des temples" },
  // Verdicts de traduction.
  正: { kana: "せい", meaning: "correct" },
  惜: { kana: "おし", meaning: "presque (de 惜しい, dommage)" },
  // Formulaire d'ajout.
  字: { kana: "じ", meaning: "caractère, écriture" },
  既: { kana: "き", meaning: "déjà" },
  食べる: { kana: "たべる", meaning: "manger" },
  // Carnet de règles.
  こそあど言葉: { kana: "こそあどことば", meaning: "les mots こそあど (ceci, cela, lequel...)" },
  言葉: { kana: "ことば", meaning: "mot, mots" },
  万: { kana: "まん", meaning: "dix mille" },
  十: { kana: "じゅう", meaning: "dix" },
  円: { kana: "えん", meaning: "yen" },
};

// Grades : lecture et traduction déjà dans grades.ts.
for (const grade of GRADE_ORDER) {
  const g = GRADES[grade];
  ENTRIES[g.kanji] = { kana: g.kana, meaning: `${g.label} (grade)` };
}

export function uiKanji(word: string): UiKanji | undefined {
  return ENTRIES[word];
}

// Mots du dictionnaire, du plus long au plus court : dans un texte, 日本語 passe avant 語.
const WORDS = Object.keys(ENTRIES).sort((a, b) => b.length - a.length);

// Mot du dictionnaire qui commence à la position i du texte (le plus long), ou rien.
export function uiAt(text: string, i: number): string | undefined {
  return WORDS.find((w) => text.startsWith(w, i));
}

// Texte découpé en morceaux : un mot du dictionnaire, ou du texte ordinaire.
export type UiPiece = { text: string; entry: UiKanji | null };

export function splitUiText(text: string): UiPiece[] {
  const pieces: UiPiece[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const word = WORDS.find((w) => text.startsWith(w, i));
    if (word === undefined) {
      plain += text[i];
      i += 1;
      continue;
    }
    if (plain) pieces.push({ text: plain, entry: null });
    plain = "";
    pieces.push({ text: word, entry: ENTRIES[word] });
    i += word.length;
  }
  if (plain) pieces.push({ text: plain, entry: null });
  return pieces;
}

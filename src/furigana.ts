// Furigana au niveau du mot (D99 A) : la lecture en kana se pose au-dessus des seuls kanji,
// pas des kana déjà écrits. 食べる / たべる => 食 (た) + べる ; お茶 / おちゃ => お + 茶 (ちゃ).
// Affichage seulement : la base ne stocke que le mot en kanji et sa lecture complète.

// Un morceau du mot : du texte, avec sa lecture s'il s'agit de kanji.
export type FuriganaPart = { text: string; reading: string | null };

// Kanji (CJK unifiés et extension A), plus 々 (répétition) et ヶ (compteur, lu か ou が).
const KANJI = /[㐀-䶿一-鿿々〆ヵヶ]/;

// Caractère spécial d'expression régulière => échappé pour être cherché tel quel.
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function splitFurigana(kanji: string, kana: string): FuriganaPart[] {
  // Le mot découpé en blocs : une suite de kanji, ou une suite d'autres caractères.
  const blocks = kanji.match(/[㐀-䶿一-鿿々〆ヵヶ]+|[^㐀-䶿一-鿿々〆ヵヶ]+/g) ?? [];
  const whole: FuriganaPart[] = [{ text: kanji, reading: kana }];
  if (blocks.length <= 1) return KANJI.test(kanji) ? whole : [{ text: kanji, reading: null }];

  // Chaque bloc de kanji devient un groupe "(.+?)" ; les kana du mot doivent se retrouver
  // tels quels dans la lecture. 買い物 => ^(.+?)い(.+?)$, appliqué à かいもの => か, もの.
  const pattern = blocks.map((b) => (KANJI.test(b) ? "(.+?)" : escapeRegExp(b))).join("");
  const match = new RegExp(`^${pattern}$`).exec(kana);
  // Pas de correspondance (lecture irrégulière, katakana d'un côté et hiragana de l'autre...) :
  // la lecture couvre tout le mot, ce qui reste juste.
  if (match === null) return whole;

  let group = 1;
  return blocks.map((b) => (KANJI.test(b) ? { text: b, reading: match[group++] } : { text: b, reading: null }));
}

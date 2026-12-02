// Kana => romaji (D32), avec les sons étrangers corrigés.
// wanakana 5.3.1 lit les petites voyelles comme des voyelles pleines : ティ => "tei",
// フィ => "fyi", ファ => "fua". On lui donne l'écriture Hepburn de ces sons.
// Clés en hiragana : wanakana passe les katakana en hiragana avant de chercher dans la table.
// Vérifié avec wanakana 5.3.1 : パーティー => paatii, ソファ => sofa, コメディ => komedi.

import { toRomaji as wanakanaToRomaji } from "wanakana";

const FOREIGN_SOUNDS: Record<string, string> = {
  てぃ: "ti",
  でぃ: "di",
  とぅ: "tu",
  どぅ: "du",
  てゅ: "tyu",
  でゅ: "dyu",
  ふぁ: "fa",
  ふぃ: "fi",
  ふぇ: "fe",
  ふぉ: "fo",
  ふゅ: "fyu",
  うぃ: "wi",
  うぇ: "we",
  うぉ: "wo",
  ゔぁ: "va",
  ゔぃ: "vi",
  ゔぇ: "ve",
  ゔぉ: "vo",
  つぁ: "tsa",
  つぃ: "tsi",
  つぇ: "tse",
  つぉ: "tso",
  いぇ: "ye",
  くぁ: "kwa",
  ぐぁ: "gwa",
};

export function toRomaji(kana: string): string {
  return wanakanaToRomaji(kana, { customRomajiMapping: FOREIGN_SOUNDS });
}

// Kanji du contenu (D164 A) : les mots de ta base, tes fiches kanji et le carnet de règles,
// pour l'info-bulle au survol (lecture et sens), comme les kanji de l'interface (uiKanji.ts).
//
// Les données viennent des commandes existantes (list_items, list_rule_parts) : rien de neuf
// côté Rust. Un petit magasin hors de React, comme displaySettings.ts : chargé au démarrage,
// rechargé par api.ts après chaque ajout, modification ou suppression d'élément.
//
// Dans une phrase (exemple, traduction, conversation), on cherche le plus long mot connu à
// chaque position. Un verbe ou un adjectif en -i est aussi reconnu conjugué : 住んで et
// 高くない renvoient à 住む et 高い. Un kanji qui n'est dans aucune de ces sources n'a pas
// d'info-bulle : l'appli n'a pas de dictionnaire général.

import { useSyncExternalStore } from "react";
import { api } from "./api";
import type { Item, RuleModule } from "./types";

// Ce que montre l'info-bulle : le mot de référence (食べる, même si le texte dit 食べた),
// sa lecture et son sens. romaji = false pour une fiche kanji : ses lectures en texte libre
// ("ショク、ジキ / た.べる") ne se transcrivent pas proprement.
export type ContentEntry = { word: string; kana: string; meaning: string; romaji: boolean };

// Une clé du dictionnaire. kanaAfter : la clé est un radical (住, 高) ; elle n'est reconnue
// que suivie d'un hiragana (terminaison), sinon 高 de 高校 renverrait à 高い.
type Key = { text: string; entry: ContentEntry; kanaAfter: boolean };

const KANJI = /[㐀-䶿一-鿿々〆ヵヶ]/;
const HIRAGANA = /[ぁ-ゖ]/;

// Clés rangées par premier caractère, de la plus longue à la plus courte.
let index = new Map<string, Key[]>();
let version = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Les composants qui découpent du texte se redessinent quand le dictionnaire change.
export function useContentVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

function keysOfItem(item: Item): Key[] {
  const c = item.content;
  if (c.kind === "vocab") {
    if (c.kanji === null || !KANJI.test(c.kanji)) return [];
    const entry = { word: c.kanji, kana: c.kana, meaning: c.meanings.join(", "), romaji: true };
    const keys: Key[] = [{ text: c.kanji, entry, kanaAfter: false }];
    // Verbe ou adjectif en -i : le mot sans sa dernière lettre (食べる => 食べ, 住む => 住,
    // 高い => 高). する et くる changent de radical : leurs formes ne sont pas reconnues.
    const conjugates = c.word_type === "ru_verb" || c.word_type === "u_verb" || c.word_type === "i_adjective";
    const stem = c.kanji.slice(0, -1);
    if (conjugates && HIRAGANA.test(c.kanji.slice(-1)) && KANJI.test(stem)) {
      keys.push({ text: stem, entry, kanaAfter: KANJI.test(stem.slice(-1)) });
    }
    return keys;
  }
  if (c.kind === "kanji") {
    const readings = [c.on_readings, c.kun_readings].filter((r) => r !== null && r !== "").join(" / ");
    const entry = { word: c.character, kana: readings, meaning: c.meanings.join(", "), romaji: false };
    return [{ text: c.character, entry, kanaAfter: false }];
  }
  return [];
}

const MODULES: RuleModule[] = ["calendar", "numbers", "tools", "adjectives"];

async function load(): Promise<Key[]> {
  const [items, ...modules] = await Promise.all([api.listItems(), ...MODULES.map((m) => api.listRuleParts(m))]);
  const keys = items.flatMap(keysOfItem);
  // Le symbole d'un compteur seul (本) n'y est pas : dans une phrase, 本 est souvent "livre".
  // Sa case de l'onglet Compter donne elle-même sa lecture et son sens.
  for (const part of modules.flat()) {
    for (const e of part.elements) {
      if (!KANJI.test(e.written)) continue;
      keys.push({ text: e.written, entry: { word: e.written, kana: e.kana, meaning: e.prompt, romaji: true }, kanaAfter: false });
    }
  }
  return keys;
}

function publish(keys: Key[]) {
  // Tri : plus longue d'abord ; à longueur égale, le mot entier passe avant un radical, et
  // le premier venu (mots, puis fiches kanji, puis carnet) garde la place.
  const sorted = [...keys].sort((a, b) => b.text.length - a.text.length || Number(a.kanaAfter) - Number(b.kanaAfter));
  const next = new Map<string, Key[]>();
  for (const key of sorted) {
    const list = next.get(key.text[0]) ?? [];
    if (!list.some((k) => k.text === key.text && k.kanaAfter === key.kanaAfter)) list.push(key);
    next.set(key.text[0], list);
  }
  index = next;
  version += 1;
  listeners.forEach((l) => l());
}

// Rechargement : appelé au démarrage et par api.ts après un changement d'élément. Un échec
// laisse le dictionnaire précédent : on perd des info-bulles, rien de plus.
let pending: Promise<void> | null = null;
export function reloadContent(): Promise<void> {
  pending ??= load()
    .then(publish)
    .catch((e) => console.error("Dictionnaire des info-bulles non rechargé :", e))
    .finally(() => {
      pending = null;
    });
  return pending;
}

// Mot connu qui commence à la position i du texte, ou rien.
export function contentAt(text: string, i: number): { length: number; entry: ContentEntry } | null {
  const keys = index.get(text[i]);
  if (keys === undefined) return null;
  for (const key of keys) {
    if (!text.startsWith(key.text, i)) continue;
    if (key.kanaAfter && !HIRAGANA.test(text.charAt(i + key.text.length))) continue;
    return { length: key.text.length, entry: key.entry };
  }
  return null;
}

// Entrée d'un mot écrit tel quel (titre de carte, case de tableau), sans radical.
export function contentEntry(word: string): ContentEntry | undefined {
  return index.get(word[0])?.find((k) => k.text === word && !k.kanaAfter)?.entry;
}

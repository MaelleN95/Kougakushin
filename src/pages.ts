// Liste des écrans de l'application, partagée par la coque (App) et la barre latérale (D83).

// "add" : page d'ajout (D94), ouverte par Ctrl N ou le bouton de la barre latérale ;
// ce n'est pas un onglet, elle n'est donc pas dans PAGES.
export type Page =
  | "add"
  | "review"
  | "translation"
  | "conversation"
  | "items"
  | "grammar"
  | "kanji"
  | "stats"
  | "lessons"
  | "settings";

// Écrans à session (D95) : quittés en pleine session, ils restent montés mais cachés.
export type SessionPage = "review" | "kanji" | "translation";

// kanji : un caractère par onglet dans la barre latérale ; title : celui de l'en-tête de l'écran.
export const PAGES: { id: Page; label: string; kanji: string; title: string }[] = [
  { id: "review", label: "Réviser", kanji: "復", title: "復習" },
  { id: "translation", label: "Traduction", kanji: "訳", title: "翻訳" },
  { id: "conversation", label: "Conversation", kanji: "話", title: "会話" },
  { id: "items", label: "Éléments", kanji: "語", title: "語彙" },
  { id: "grammar", label: "Grammaire", kanji: "文", title: "文法" },
  { id: "kanji", label: "Kanji", kanji: "漢", title: "漢字" },
  { id: "stats", label: "Statistiques", kanji: "績", title: "成長" },
  { id: "lessons", label: "Leçons", kanji: "課", title: "課" },
  { id: "settings", label: "Réglages", kanji: "設", title: "設定" },
];

// Kanji de l'en-tête d'un écran (PageHeader).
export function pageKanji(id: Page): string {
  return PAGES.find((p) => p.id === id)?.title ?? "";
}

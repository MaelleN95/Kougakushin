// Coque de l'application : en-tête et navigation entre les écrans.

import { useState } from "react";
import ConversationPage from "./components/ConversationPage";
import ItemsPage from "./components/ItemsPage";
import LessonsPage from "./components/LessonsPage";
import GrammarPage from "./components/GrammarPage";
import ReviewPage from "./components/ReviewPage";
import SettingsPage from "./components/SettingsPage";
import StatsPage from "./components/StatsPage";
import TranslationPage from "./components/TranslationPage";
import "./App.css";

type Page =
  | "review"
  | "translation"
  | "conversation"
  | "items"
  | "grammar"
  | "kanji"
  | "stats"
  | "lessons"
  | "settings";

const PAGES: { id: Page; label: string }[] = [
  { id: "review", label: "Réviser" },
  { id: "translation", label: "Traduction" },
  { id: "conversation", label: "Conversation" },
  { id: "items", label: "Éléments" },
  { id: "grammar", label: "Grammaire" },
  { id: "kanji", label: "Kanji" },
  { id: "stats", label: "Statistiques" },
  { id: "lessons", label: "Leçons" },
  { id: "settings", label: "Réglages" },
];

export default function App() {
  const [page, setPage] = useState<Page>("review");

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-6 px-6 py-3">
          <h1 className="text-lg font-bold">Kōgakushin</h1>
          <nav className="flex flex-wrap gap-1">
            {PAGES.map((p) => (
              <button
                key={p.id}
                className={page === p.id ? "btn-primary" : "btn"}
                onClick={() => setPage(p.id)}
              >
                {p.label}
              </button>
            ))}
          </nav>
        </div>
      </header>
      {/* Chaque écran recharge ses données à l'ouverture. */}
      <main className="mx-auto max-w-4xl p-6">
        {page === "review" && <ReviewPage />}
        {page === "translation" && <TranslationPage />}
        {page === "conversation" && <ConversationPage />}
        {page === "items" && <ItemsPage />}
        {page === "grammar" && <GrammarPage />}
        {/* Onglet Kanji (D70 B) : même écran de révision, limité aux fiches kanji. */}
        {page === "kanji" && <ReviewPage kanjiOnly key="kanji" />}
        {page === "stats" && <StatsPage />}
        {page === "lessons" && <LessonsPage />}
        {page === "settings" && <SettingsPage />}
      </main>
    </div>
  );
}

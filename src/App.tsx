// Coque de l'application : barre latérale (D83) et écran courant.

import { useEffect, useState } from "react";
import ConversationPage from "./components/ConversationPage";
import ItemsPage from "./components/ItemsPage";
import LessonsPage from "./components/LessonsPage";
import GrammarPage from "./components/GrammarPage";
import ReviewPage from "./components/ReviewPage";
import SettingsPage from "./components/SettingsPage";
import Sidebar from "./components/Sidebar";
import StatsPage from "./components/StatsPage";
import TranslationPage from "./components/TranslationPage";
import { api } from "./api";
import type { Page } from "./pages";
import { applyTheme } from "./theme";
import "./App.css";

export default function App() {
  const [page, setPage] = useState<Page>("review");

  // Thème enregistré (D82), appliqué au démarrage. En cas d'erreur, le thème sombre
  // par défaut d'App.css reste en place : rien à afficher.
  useEffect(() => {
    api
      .getSettings()
      .then((s) => applyTheme(s.theme))
      .catch(() => {});
  }, []);

  // Ctrl N : ajouter un mot depuis n'importe quel écran (D88). Tant que la page d'ajout dédiée
  // (D94) n'existe pas, le formulaire d'ajout est celui de l'écran Éléments.
  // preventDefault : sinon WebView2 ouvrirait une nouvelle fenêtre.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setPage("items");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex min-h-screen">
      <Sidebar page={page} onNavigate={setPage} onAdd={() => setPage("items")} paused={[]} />
      {/* Chaque écran recharge ses données à l'ouverture. */}
      <main className="min-w-0 flex-1 px-12 py-9 max-[900px]:px-6">
        <div className="mx-auto max-w-5xl">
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
        </div>
      </main>
    </div>
  );
}

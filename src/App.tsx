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

// Écrans à session (D95) : quittés en pleine session, ils restent montés mais cachés,
// et on les retrouve tels quels. Hors session, ils se démontent comme les autres.
type SessionPage = "review" | "kanji" | "translation";
const NO_SESSION: Record<SessionPage, boolean> = { review: false, kanji: false, translation: false };

export default function App() {
  const [page, setPage] = useState<Page>("review");
  const [running, setRunning] = useState<Record<SessionPage, boolean>>(NO_SESSION);

  // Thème enregistré (D82), appliqué au démarrage. En cas d'erreur, le thème sombre
  // par défaut d'App.css reste en place : rien à afficher.
  useEffect(() => {
    api
      .getSettings()
      .then((s) => applyTheme(s.theme))
      .catch(() => {});
  }, []);

  // Ctrl N : ajouter un mot depuis n'importe quel écran, même en pleine session (D88, D95).
  // Tant que la page d'ajout dédiée (D94) n'existe pas, le formulaire est celui d'Éléments.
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

  // Un écran à session est rendu s'il est affiché, ou si sa session tourne (alors caché).
  const mounted = (id: SessionPage) => page === id || running[id];
  const report = (id: SessionPage) => (isRunning: boolean) =>
    setRunning((r) => (r[id] === isRunning ? r : { ...r, [id]: isRunning }));
  const paused = (Object.keys(running) as SessionPage[]).filter((id) => running[id] && page !== id);

  return (
    <div className="flex min-h-screen">
      <Sidebar
        page={page}
        onNavigate={setPage}
        onAdd={() => setPage("items")}
        paused={paused}
      />
      {/* Les autres écrans rechargent leurs données à chaque ouverture. */}
      <main className="min-w-0 flex-1 px-12 py-9 max-[900px]:px-6">
        <div className="mx-auto max-w-5xl">
          {mounted("review") && (
            <div hidden={page !== "review"}>
              <ReviewPage
                active={page === "review"}
                onRunningChange={report("review")}
                onShowStats={() => setPage("stats")}
              />
            </div>
          )}
          {/* Onglet Kanji (D70 B) : même écran de révision, limité aux fiches kanji. */}
          {mounted("kanji") && (
            <div hidden={page !== "kanji"}>
              <ReviewPage
                kanjiOnly
                key="kanji"
                active={page === "kanji"}
                onRunningChange={report("kanji")}
                onShowStats={() => setPage("stats")}
              />
            </div>
          )}
          {mounted("translation") && (
            <div hidden={page !== "translation"}>
              <TranslationPage
                active={page === "translation"}
                onRunningChange={report("translation")}
              />
            </div>
          )}
          {page === "conversation" && <ConversationPage />}
          {page === "items" && <ItemsPage />}
          {page === "grammar" && <GrammarPage />}
          {page === "stats" && <StatsPage />}
          {page === "lessons" && <LessonsPage />}
          {page === "settings" && <SettingsPage />}
        </div>
      </main>
    </div>
  );
}

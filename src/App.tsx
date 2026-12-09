// Coque de l'application : barre latérale (D83) et écran courant.

import { useCallback, useEffect, useRef, useState } from "react";
import AddPage from "./components/AddPage";
import ConversationPage from "./components/ConversationPage";
import ItemsPage from "./components/ItemsPage";
import LessonsPage from "./components/LessonsPage";
import GrammarPage from "./components/GrammarPage";
import LeaveChallengeDialog from "./components/LeaveChallengeDialog";
import { HintLayer } from "./components/UiText";
import { reloadContent } from "./contentKanji";
import ReviewPage from "./components/ReviewPage";
import SettingsPage from "./components/SettingsPage";
import Sidebar from "./components/Sidebar";
import StatsPage from "./components/StatsPage";
import TranslationPage from "./components/TranslationPage";
import { api } from "./api";
import type { Page, SessionPage } from "./pages";
import type { ItemFilter } from "./types";
import { applyTheme } from "./theme";
import "./App.css";

// Écrans à session (D95) : quittés en pleine session, ils restent montés mais cachés,
// et on les retrouve tels quels. Hors session, ils se démontent comme les autres.
const NO_SESSION: Record<SessionPage, boolean> = { review: false, kanji: false, translation: false };

export default function App() {
  const [page, setPage] = useState<Page>("review");
  const [running, setRunning] = useState<Record<SessionPage, boolean>>(NO_SESSION);
  // Écran courant lu par Ctrl N (écouteur posé une seule fois) et écran où revenir après
  // l'ajout. Des refs : les changer ne doit pas redessiner l'application.
  const currentPage = useRef<Page>(page);
  currentPage.current = page;
  const returnTo = useRef<Page>("review");
  // Filtre de départ d'Éléments quand on y arrive depuis un autre écran ("Voir ses éléments"
  // dans Leçons, points de grammaire dans Grammaire). La barre latérale l'efface.
  const [itemsFilter, setItemsFilter] = useState<ItemFilter | undefined>(undefined);

  // Défi du carnet en cours (D149 A) : tout changement d'écran ou d'onglet du carnet passe
  // d'abord par une confirmation. leaving : l'action en attente de la réponse.
  const challengeRunning = useRef(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const guard = useCallback((action: () => void) => {
    if (challengeRunning.current) setLeaving(() => action); // forme fonction : on range action, sans l'appeler
    else action();
  }, []);
  const setChallengeRunning = useCallback((running: boolean) => {
    challengeRunning.current = running;
  }, []);
  const stayInChallenge = useCallback(() => setLeaving(null), []);

  const navigate = useCallback(
    (next: Page) => {
      // Même écran : rien ne change, sauf le filtre d'Éléments effacé ; pas de confirmation.
      if (next === currentPage.current) return setItemsFilter(undefined);
      guard(() => {
        setItemsFilter(undefined);
        setPage(next);
      });
    },
    [guard],
  );
  const showItems = (filter: ItemFilter) =>
    guard(() => {
      setItemsFilter(filter);
      setPage("items");
    });

  const openAdd = useCallback(() => {
    guard(() => {
      if (currentPage.current !== "add") returnTo.current = currentPage.current;
      setPage("add");
    });
  }, [guard]);
  const closeAdd = useCallback(() => setPage(returnTo.current), []);

  // Thème enregistré (D82), appliqué au démarrage. En cas d'erreur, le thème sombre
  // par défaut d'App.css reste en place : rien à afficher, mais l'erreur est journalisée.
  useEffect(() => {
    api
      .getSettings()
      .then((s) => applyTheme(s.theme))
      .catch((e) => console.error("Thème non lu :", e));
  }, []);

  // Dictionnaire des info-bulles du contenu (D164 A) : tes mots et le carnet de règles.
  useEffect(() => {
    void reloadContent();
  }, []);

  // Ctrl N : page d'ajout (D94) depuis n'importe quel écran, même en pleine session (D88, D95).
  // preventDefault : sinon WebView2 ouvrirait une nouvelle fenêtre.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openAdd();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openAdd]);

  // Un écran à session est rendu s'il est affiché, ou si sa session tourne (alors caché).
  const mounted = (id: SessionPage) => page === id || running[id];
  const report = (id: SessionPage) => (isRunning: boolean) =>
    setRunning((r) => (r[id] === isRunning ? r : { ...r, [id]: isRunning }));
  const paused = (Object.keys(running) as SessionPage[]).filter((id) => running[id] && page !== id);

  return (
    <div className="flex min-h-screen">
      <Sidebar
        page={page}
        onNavigate={navigate}
        onAdd={openAdd}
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
          {page === "add" && <AddPage paused={paused} onResume={setPage} onClose={closeAdd} />}
          {page === "conversation" && <ConversationPage />}
          {page === "items" && <ItemsPage onAdd={openAdd} initialFilter={itemsFilter} />}
          {page === "grammar" && (
            <GrammarPage
              onShowGrammarItems={() => showItems({ active: true, kind: "grammar" })}
              guard={guard}
              onChallengeRunning={setChallengeRunning}
            />
          )}
          {page === "stats" && <StatsPage onTranslate={() => setPage("translation")} onShowItems={() => setPage("items")} />}
          {page === "lessons" && (
            <LessonsPage onShowItems={(id) => showItems({ active: true, lesson_id: id })} />
          )}
          {page === "settings" && <SettingsPage />}
        </div>
      </main>
      <HintLayer />
      {leaving !== null && (
        <LeaveChallengeDialog
          onStay={stayInChallenge}
          onLeave={() => {
            setLeaving(null);
            leaving();
          }}
        />
      )}
    </div>
  );
}

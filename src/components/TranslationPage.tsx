// Écran de l'exercice de traduction (SPEC.md 3.4) : l'IA propose une phrase, je traduis, l'IA corrige.
// Les 10 phrases de la série sont préparées dès le lancement, en arrière-plan : la première
// s'affiche dès qu'elle est prête, les suivantes arrivent pendant que je travaille.
// Clavier : Entrée valide ma traduction, puis Entrée passe à la phrase suivante (ou au bilan).

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { useJapaneseDisplay } from "../japaneseDisplay";
import { groupLessons } from "../lessonGroups";
import LessonPicker from "./LessonPicker";
import type {
  Book,
  Correction,
  Lesson,
  Topic,
  TranslationDirection,
  TranslationExercise,
  Verdict,
} from "../types";
import PageHeader from "./PageHeader";
import { pageKanji } from "../pages";

const VERDICTS: Record<Verdict, { label: string; className: string }> = {
  correct: { label: "Correct", className: "bg-ok-soft text-ok" },
  almost: { label: "Presque", className: "bg-warn-soft text-warn" },
  wrong: { label: "Faux", className: "bg-danger-soft text-danger" },
};

// Une série compte ce nombre de phrases, puis affiche un bilan.
const SERIES_LENGTH = 10;
// Phrases récentes transmises à l'IA pour éviter les répétitions (Rust en garde 5 aussi).
const PREVIOUS_SENT = 5;

// Une phrase traitée, gardée pour le bilan.
type Done = { exercise: TranslationExercise; answer: string; correction: Correction };

type Phase = "setup" | "running" | "summary";

const DIRECTIONS: { id: TranslationDirection; label: string }[] = [
  { id: "fr_jp", label: "Français vers japonais" },
  { id: "jp_fr", label: "Japonais vers français" },
];

// Indication de touche, affichée à côté des boutons.
function Key({ children }: { children: string }) {
  return (
    <kbd className="ml-2 rounded border border-current/30 px-1.5 py-0.5 text-xs opacity-70">
      {children}
    </kbd>
  );
}

type Props = {
  // D95 : comme Réviser, la page reste montée et cachée pendant une série en cours.
  active?: boolean;
  onRunningChange?: (running: boolean) => void;
};

export default function TranslationPage({ active = true, onRunningChange }: Props) {
  // Phrases de l'IA avec ou sans espaces, selon le réglage (D59).
  const jp = useJapaneseDisplay();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]); // D62
  const [selectedLessons, setSelectedLessons] = useState<number[]>([]); // vide = toutes
  const [direction, setDirection] = useState<TranslationDirection>("fr_jp");

  const [phase, setPhase] = useState<Phase>("setup");
  const [queue, setQueue] = useState<TranslationExercise[]>([]); // phrases déjà préparées
  const [preparing, setPreparing] = useState(false); // préparation en arrière-plan en cours
  const [index, setIndex] = useState(0); // phrase affichée (0 à 9)
  const [answer, setAnswer] = useState("");
  const [correction, setCorrection] = useState<Correction | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [done, setDone] = useState<Done[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Numéro de la série en cours : une préparation lancée pour une ancienne série s'arrête d'elle-même.
  const seriesId = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.listLessons().then(setLessons).catch((e) => setError(errorMessage(e)));
    api.listBooks().then(setBooks).catch((e) => setError(errorMessage(e)));
    api.listTopics().then(setTopics).catch((e) => setError(errorMessage(e)));
    // En quittant l'écran, toute préparation en cours est abandonnée.
    return () => {
      seriesId.current += 1;
    };
  }, []);

  const current: TranslationExercise | undefined = queue[index];

  // Série en cours (D95) : la coque garde l'écran monté et l'affiche "en pause".
  const running = phase === "running";
  useEffect(() => {
    onRunningChange?.(running);
  }, [running]); // pas onRunningChange : la coque recrée la fonction à chaque rendu

  // Curseur dans le champ de réponse à chaque nouvelle phrase, et au retour sur l'écran (D95).
  useEffect(() => {
    if (active && phase === "running" && current && correction === null) input.current?.focus();
  }, [active, phase, current, correction]);

  // Prépare les phrases une par une ; chacune s'ajoute à la file dès qu'elle est prête.
  // `already` : phrases déjà prêtes (bouton Réessayer après une erreur), conservées.
  async function prepareSeries(id: number, already: TranslationExercise[] = []) {
    const prepared = [...already];
    setPreparing(true);
    try {
      while (prepared.length < SERIES_LENGTH) {
        const previous = prepared.map((e) => e.japanese).slice(-PREVIOUS_SENT);
        const next = await api.generateTranslation(selectedLessons, direction, previous);
        if (seriesId.current !== id) return; // série abandonnée entre-temps
        prepared.push(next);
        setQueue([...prepared]);
      }
    } catch (e) {
      if (seriesId.current === id) setError(errorMessage(e));
    } finally {
      if (seriesId.current === id) setPreparing(false);
    }
  }

  function startSeries() {
    seriesId.current += 1;
    setQueue([]);
    setIndex(0);
    setAnswer("");
    setCorrection(null);
    setDone([]);
    setError(null);
    setPhase("running");
    prepareSeries(seriesId.current);
  }

  function backToSetup() {
    seriesId.current += 1; // arrête la préparation
    setPreparing(false);
    setPhase("setup");
  }

  async function submitAnswer(event?: FormEvent) {
    event?.preventDefault();
    if (!current || correcting || correction !== null || answer.trim() === "") return;
    setCorrecting(true);
    setError(null);
    try {
      const result = await api.correctTranslation(current, answer);
      setCorrection(result);
      setDone((d) => [...d, { exercise: current, answer, correction: result }]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setCorrecting(false);
    }
  }

  function goNext() {
    if (index + 1 >= SERIES_LENGTH) {
      setPhase("summary");
      return;
    }
    setIndex(index + 1);
    setAnswer("");
    setCorrection(null);
    setError(null);
  }

  // Entrée hors du champ de réponse : passer à la suite (correction lue) ou relancer (bilan).
  // Écran caché (série en pause, D95) : aucune écoute.
  useEffect(() => {
    if (!active) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "Enter" || event.repeat || event.isComposing) return;
      if (phase === "running" && correction !== null) {
        event.preventDefault();
        goNext();
      } else if (phase === "summary") {
        event.preventDefault();
        startSeries();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Entrée dans le champ : valide, sauf pendant la conversion des kana (clavier japonais).
  function onAnswerKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
  }

  // --- Choix de l'exercice ---
  if (phase === "setup") {
    return (
      <section className="space-y-6">
        <PageHeader kanji={pageKanji("translation")} title="Traduction" />
        <div className="card space-y-4">
          <div className="flex gap-1">
            {DIRECTIONS.map((d) => (
              <button
                key={d.id}
                className={direction === d.id ? "btn-primary" : "btn"}
                onClick={() => setDirection(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <LessonPicker
            groups={groupLessons(lessons, books, topics)}
            selected={selectedLessons}
            onChange={setSelectedLessons}
          />
          <button className="btn-primary" onClick={startSeries}>
            Commencer une série de {SERIES_LENGTH} phrases
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </section>
    );
  }

  // --- Bilan de fin de série ---
  if (phase === "summary") {
    const count = (verdict: Verdict) => done.filter((d) => d.correction.verdict === verdict).length;
    return (
      <section className="space-y-6">
        <PageHeader kanji={pageKanji("translation")} title="Bilan de la série" />
        <div className="card flex gap-6 text-sm">
          {(Object.keys(VERDICTS) as Verdict[]).map((v) => (
            <p key={v}>
              {VERDICTS[v].label} : <span className="font-semibold">{count(v)}</span>
            </p>
          ))}
        </div>
        <ul className="space-y-2">
          {done.map((d, i) => (
            <li key={i} className="card space-y-1 text-sm">
              <p className="text-muted">
                {d.exercise.direction === "fr_jp" ? d.exercise.french : jp(d.exercise.japanese)}
              </p>
              <p>
                <span
                  className={`mr-2 rounded px-1.5 py-0.5 text-xs ${VERDICTS[d.correction.verdict].className}`}
                >
                  {VERDICTS[d.correction.verdict].label}
                </span>
                {d.answer}
              </p>
              {d.correction.verdict !== "correct" && (
                <p className="text-muted">Correction : {jp(d.correction.correction)}</p>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={startSeries}>
            Nouvelle série
            <Key>Entrée</Key>
          </button>
          <button className="btn" onClick={backToSetup}>
            Changer de réglages
          </button>
        </div>
      </section>
    );
  }

  // --- Exercice en cours ---
  const isLast = index + 1 >= SERIES_LENGTH;

  return (
    <section className="space-y-6">
      <PageHeader
        kanji={pageKanji("translation")}
        title="Traduction"
        actions={
          <button className="btn" onClick={backToSetup}>
            Changer de réglages
          </button>
        }
      />

      {/* Progression : phrase en cours, et phrases déjà préparées (plus clair). */}
      <div className="space-y-1">
        <div className="flex h-2 gap-1">
          {Array.from({ length: SERIES_LENGTH }, (_, i) => (
            <div
              key={i}
              className={`flex-1 rounded-full ${
                i < index || (i === index && correction !== null)
                  ? "bg-primary"
                  : i < queue.length
                    ? "bg-line"
                    : "bg-raised"
              }`}
            />
          ))}
        </div>
        <p className="text-xs text-muted">
          Phrase {index + 1} / {SERIES_LENGTH}
          {preparing && ` - préparation des suivantes (${queue.length} / ${SERIES_LENGTH} prêtes)`}
        </p>
      </div>

      {current === undefined ? (
        <div className="card py-10 text-center text-muted">
          {preparing ? "L'IA prépare la phrase..." : "Aucune phrase disponible."}
        </div>
      ) : (
        <>
          <div className="card space-y-2 py-8 text-center">
            <p className="text-xs uppercase tracking-wide text-muted">
              {current.direction === "fr_jp" ? "Traduis en japonais" : "Traduis en français"}
            </p>
            <p className="text-3xl">
              {current.direction === "fr_jp" ? current.french : jp(current.japanese)}
            </p>
            {current.unknown_words.length > 0 && (
              <p className="text-sm text-warn">
                Hors de ta base : {current.unknown_words.join(", ")}
              </p>
            )}
          </div>

          <form onSubmit={submitAnswer} className="flex gap-2">
            <input
              ref={input}
              className="field flex-1 text-lg"
              placeholder={
                current.direction === "fr_jp" ? "Ta traduction en japonais" : "Ta traduction"
              }
              value={answer}
              disabled={correction !== null || correcting}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={onAnswerKeyDown}
            />
            {correction === null && (
              <button
                type="submit"
                className="btn-primary"
                disabled={correcting || answer.trim() === ""}
              >
                {correcting ? "Correction..." : "Corriger"}
                {!correcting && <Key>Entrée</Key>}
              </button>
            )}
          </form>

          {correction && (
            <div className="card space-y-2">
              <p
                className={`inline-block rounded-xs px-2 py-0.5 text-sm font-medium ${VERDICTS[correction.verdict].className}`}
              >
                {VERDICTS[correction.verdict].label}
              </p>
              <p className="text-lg">{jp(correction.correction)}</p>
              <p className="text-sm">{correction.explanation}</p>
              <p className="text-xs text-muted">
                Phrase de référence :{" "}
                {current.direction === "fr_jp" ? jp(current.japanese) : current.french}
              </p>
            </div>
          )}

          {correction && (
            <button className="btn-primary w-full" onClick={goNext}>
              {isLast ? "Voir le bilan" : "Phrase suivante"}
              <Key>Entrée</Key>
            </button>
          )}
        </>
      )}

      {error && (
        <div className="error flex items-center justify-between gap-4">
          <span>{error}</span>
          {!preparing && queue.length < SERIES_LENGTH && (
            <button className="btn" onClick={() => prepareSeries(seriesId.current, queue)}>
              Réessayer
            </button>
          )}
        </div>
      )}
    </section>
  );
}

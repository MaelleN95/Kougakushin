// Écran de révision : session de flashcards, révélation de la réponse, note FSRS.
// Clavier : Espace ou Entrée = révéler ; 1 à 4 = noter ; F = furigana ; R = romaji.

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../api";
import { groupLessons } from "../lessonGroups";
import { GRADES, gradeText } from "../grades";
import { useDisplay } from "../displaySettings";
import type {
  Book,
  GradeChange,
  ItemGrade,
  Lesson,
  ReviewCard,
  ReviewRating,
  ReviewScope,
  ReviewState,
  Settings,
  Topic,
} from "../types";
import Furigana from "./Furigana";
import MarkedReading from "./MarkedReading";
import GradeChanges from "./GradeChanges";
import KanjiGrid from "./KanjiGrid";
import KanjiWords from "./KanjiWords";
import LessonOptions from "./LessonOptions";
import MeaningTags from "./MeaningTags";
import { digitKey, plural, shuffled } from "../utils";
import { formName } from "../adjectiveForms";
import PageHeader from "./PageHeader";
import Seal from "./Seal";
import Sheet from "./Sheet";
import { pageKanji } from "../pages";
import TodayBanner from "./TodayBanner";
import Select from "./Select";
import JpText, { ContentHints, ContentWord } from "./JpText";

// Valeur du menu de leçons pour le carnet de règles seul (D140 A).
const RULES_CHOICE = "rules";

// Boutons de notation : sans durée (la date suivante dépend de FSRS), avec ce que la note veut dire.
// tone : "Bien" est la note la plus courante, mise en avant ; "À revoir" en rouge.
const RATINGS: {
  rating: ReviewRating;
  label: string;
  hint: string;
  key: string;
  tone: "again" | "plain" | "main";
}[] = [
  { rating: "again", label: "À revoir", hint: "pas retrouvé", key: "1", tone: "again" },
  { rating: "hard", label: "Difficile", hint: "avec effort", key: "2", tone: "plain" },
  { rating: "good", label: "Bien", hint: "retrouvé", key: "3", tone: "main" },
  { rating: "easy", label: "Facile", hint: "sans hésiter", key: "4", tone: "plain" },
];

const RATING_TONES = {
  again: "border border-danger text-danger hover:bg-danger-soft",
  plain: "border border-field text-ink hover:bg-raised",
  main: "bg-primary text-on-primary hover:brightness-110",
} as const;

// Compteurs sous la carte : cartes restantes selon leur état (D100 A).
const STATE_COUNTERS: { state: ReviewState; label: string; mark: string }[] = [
  { state: "new", label: "Nouvelles", mark: "bg-ink" },
  { state: "learning", label: "En apprentissage", mark: "bg-copper" },
  { state: "review", label: "À réviser", mark: "bg-muted" },
];

// Nombre de notes par type, pour le bilan de fin de session.
type Tally = Record<ReviewRating, number>;
const EMPTY_TALLY: Tally = { again: 0, hard: 0, good: 0, easy: 0 };

// Nouvelles cartes ajoutées par le bouton "de plus" quand la limite du jour est à 0.
const DEFAULT_EXTRA_STEP = 10;
// D73 A : au-delà, une carte "À revoir" ne revient plus dans la session en cours.
const MAX_AGAIN_PER_SESSION = 3;

// Question selon le sens de la carte (SPEC.md 3.3). compact : carte retournée, la question
// rapetisse pour laisser la place à la réponse.
function Question({
  card,
  compact,
  showFurigana,
}: {
  card: ReviewCard;
  compact: boolean;
  showFurigana: boolean;
}) {
  const big = compact ? "text-3xl" : "text-5xl";
  switch (card.direction) {
    case "fr_jp":
      return <MeaningTags meanings={card.meanings} size={compact ? "md" : "lg"} centered />;
    case "jp_fr":
      return <p className={`font-jp ${big}`}>{card.kana}</p>;
    case "kanji_read":
      return (
        <p className={`font-jp ${compact ? "text-4xl" : "text-6xl"}`}>
          <JpText text={card.kanji ?? ""} />
        </p>
      );
    // Fiche kanji (D67 A) : le caractère seul, on demande son sens ou ses lectures.
    case "kanji_meaning":
    case "kanji_readings":
      return (
        <div className="space-y-2">
          <p className={`font-jp ${compact ? "text-5xl" : "text-7xl"}`}>
            <JpText text={card.kanji ?? ""} />
          </p>
          <p className="text-lg text-muted">
            {card.direction === "kanji_meaning" ? "Sens ?" : "Lectures on et kun ?"}
          </p>
        </div>
      );
    case "conjugation": {
      // "食べる - Forme en -te ?" ; pour la forme du dictionnaire, la question part de ます.
      if (card.conjugation === null) return null;
      const { question_kana, question_kanji } = card.conjugation;
      return (
        <div className="space-y-2">
          <p className={`font-jp leading-[1.6] ${big}`}>
            {question_kanji === null ? (
              question_kana
            ) : (
              <ContentWord word={question_kanji}>
                <Furigana kanji={question_kanji} kana={question_kana} show={showFurigana} />
              </ContentWord>
            )}
          </p>
          <p className="text-lg text-muted">{formName(card.conjugation.form)} ?</p>
        </div>
      );
    }
    // Carnet de règles (D136 B) : "avril" => en japonais ? ; 四月 => sens et lecture ?
    case "rule_produce":
      if (card.rule === null) return null;
      return (
        <div className="space-y-2">
          <p className={compact ? "text-2xl" : "text-4xl"}>{card.rule.prompt}</p>
          <p className="text-lg text-muted">{card.rule.part_name} : en japonais ?</p>
        </div>
      );
    case "rule_recognize":
      if (card.rule === null) return null;
      return (
        <div className="space-y-2">
          <p className={`font-jp ${big}`}>
            <JpText text={card.rule.written} />
          </p>
          <p className="text-lg text-muted">{card.rule.part_name} : lecture et sens ?</p>
        </div>
      );
    case "usage":
      return null; // jamais dans Réviser (D108 A)
  }
}

// Le mot en grand : furigana au-dessus des kanji (D99 A), ou les kana seuls.
function Word({
  kanji,
  kana,
  showFurigana,
}: {
  kanji: string | null;
  kana: string;
  showFurigana: boolean;
}) {
  return (
    <p className="font-jp text-6xl font-medium leading-[1.6]">
      {kanji !== null && kanji !== kana ? (
        <ContentWord word={kanji}>
          <Furigana kanji={kanji} kana={kana} show={showFurigana} />
        </ContentWord>
      ) : (
        kana
      )}
    </p>
  );
}

// Réponse complète : la même pour les trois premiers sens ; la forme demandée pour la conjugaison.
function Answer({
  card,
  showRomaji,
  showFurigana,
}: {
  card: ReviewCard;
  showRomaji: boolean;
  showFurigana: boolean;
}) {
  // Carnet : l'écriture et la lecture, le sens, le sceau 例 et la règle d'une irrégularité.
  if (card.rule !== null) {
    const { written, kana, marked, prompt, irregular, rule, example_jp, example_fr } = card.rule;
    return (
      <div className="flex w-full flex-col items-center gap-3">
        {card.direction === "rule_produce" && (
          <p className="font-jp text-5xl font-medium leading-[1.4]">
            <JpText text={written} />
          </p>
        )}
        <p className="flex items-center gap-3 font-jp text-3xl">
          <MarkedReading text={marked ?? kana} />
          {irregular && <Seal kanji="例" size={28} label="Lecture irrégulière" />}
        </p>
        {card.direction === "rule_recognize" && <p className="text-xl">{prompt}</p>}
        {rule && (
          <p className="mt-2 w-full border-t border-dashed border-line pt-3.5 text-left text-[15px] leading-relaxed text-muted">
            {rule}
          </p>
        )}
        {example_jp && (
          <div className="flex w-full flex-col gap-1 border-t border-dashed border-line pt-3.5 text-left">
            <span className="text-xs text-muted">Exemple</span>
            <p className="font-jp text-xl leading-relaxed">
              <JpText text={example_jp} />
            </p>
            {example_fr && <span className="text-sm text-muted">{example_fr}</span>}
          </div>
        )}
      </div>
    );
  }
  if (card.conjugation !== null) {
    const { answer_kana, answer_kanji } = card.conjugation;
    return (
      <div className="flex flex-col items-center gap-3">
        <Word kanji={answer_kanji} kana={answer_kana} showFurigana={showFurigana} />
        <MeaningTags meanings={card.meanings} size="md" centered />
      </div>
    );
  }
  // Fiche kanji : sens, lectures et mots de la base qui l'utilisent.
  if (card.direction === "kanji_meaning" || card.direction === "kanji_readings") {
    return (
      <div className="w-full space-y-2 border-t border-dashed border-line pt-4">
        <MeaningTags meanings={card.meanings} size="md" centered />
        {card.on_readings && (
          <p className="font-jp text-xl">
            <span className="font-sans text-sm text-muted">On : </span>
            {card.on_readings}
          </p>
        )}
        {card.kun_readings && (
          <p className="font-jp text-xl">
            <span className="font-sans text-sm text-muted">Kun : </span>
            {card.kun_readings}
          </p>
        )}
        {card.kanji && (
          <div className="mx-auto max-w-sm text-left">
            <KanjiWords character={card.kanji} />
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <Word kanji={card.kanji} kana={card.kana ?? ""} showFurigana={showFurigana} />
      {showRomaji && card.romaji && <p className="text-[15px] italic text-muted">{card.romaji}</p>}
      {/* Français => japonais : les sens sont déjà dans la question, au-dessus. */}
      {card.direction !== "fr_jp" && <MeaningTags meanings={card.meanings} size="md" centered />}
      {card.example_jp && (
        // Pas de furigana sur l'exemple : la base n'a pas sa lecture (D99 A).
        <div className="mt-2 flex w-full flex-col gap-1 border-t border-dashed border-line pt-3.5 text-left">
          <span className="text-xs text-muted">Exemple</span>
          <p className="font-jp text-xl leading-relaxed">
            <JpText text={card.example_jp} />
          </p>
          {card.example_fr && <span className="text-sm text-muted">{card.example_fr}</span>}
        </div>
      )}
    </div>
  );
}

// Bouton à bascule de l'en-tête (Furigana, Romaji) : enfoncé = affiché.
function Toggle({
  on,
  label,
  shortcut,
  onClick,
}: {
  on: boolean;
  label: string;
  shortcut: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex min-h-10 items-center gap-2 rounded-xs border px-3.5 text-sm font-medium ${
        on ? "border-ink bg-ink text-night" : "border-field text-muted hover:bg-raised"
      }`}
    >
      {label}
      <kbd className="text-[11px] opacity-75">{shortcut}</kbd>
    </button>
  );
}

const DIRECTION_LABELS = {
  fr_jp: "Français → japonais",
  jp_fr: "Japonais → français",
  kanji_read: "Lecture du kanji",
  conjugation: "Conjugaison",
  kanji_meaning: "Kanji : sens",
  kanji_readings: "Kanji : lectures",
  usage: "Utilisation", // jamais dans Réviser (D108 A) : présent pour couvrir tous les sens
  rule_produce: "Carnet de règles · français → japonais",
  rule_recognize: "Carnet de règles · japonais → français",
} as const; // as const : objet en lecture seule, valeurs gardées comme littéraux

// Valeur du menu de leçons => portée de la session envoyée à Rust.
function toScope(choice: string): ReviewScope {
  if (choice === "") return {};
  if (choice === RULES_CHOICE) return { rulesOnly: true };
  if (choice.startsWith("book:")) return { bookId: Number(choice.slice(5)) };
  if (choice.startsWith("topic:")) return { topicId: Number(choice.slice(6)) };
  return { lessonId: Number(choice) };
}

// Valeur du menu de leçons => texte du sous-titre ("Topic 2 - Ma famille").
function scopeLabel(choice: string, lessons: Lesson[], books: Book[], topics: Topic[]): string {
  if (choice === "") return "Toutes les leçons";
  if (choice === RULES_CHOICE) return "Carnet de règles";
  if (choice.startsWith("book:")) {
    return books.find((b) => b.id === Number(choice.slice(5)))?.title ?? "Manuel";
  }
  if (choice.startsWith("topic:")) {
    const topic = topics.find((t) => t.id === Number(choice.slice(6)));
    return topic ? `Topic ${topic.number} - ${topic.title}` : "Topic";
  }
  return lessons.find((l) => l.id === Number(choice))?.title ?? "Leçon";
}

type Props = {
  // Onglet Kanji (D70 B) : seulement les cartes des fiches kanji, et la grille des kanji.
  kanjiOnly?: boolean;
  // D95 : la page reste montée, cachée, quand on change d'écran pendant une session.
  // active = false : écran caché, les raccourcis clavier sont coupés.
  active?: boolean;
  // Prévient la coque qu'une session est en cours (pour l'afficher "en pause").
  onRunningChange?: (running: boolean) => void;
  // Bouton "Voir les statistiques" du bilan.
  onShowStats?: () => void;
};

export default function ReviewPage({
  kanjiOnly = false,
  active = true,
  onRunningChange,
  onShowStats,
}: Props) {
  const title = kanjiOnly ? "Kanji" : "Réviser";
  const headerKanji = pageKanji(kanjiOnly ? "kanji" : "review");
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]); // D62
  // Valeur du menu : "" = tout, "rules" = le carnet de règles, "12" = une leçon, "book:3" = un manuel entier,
  // "topic:5" = un topic entier (D62).
  const [choice, setChoice] = useState("");
  // Réglages : romaji, furigana (modifiables ici par R et F, D84) et pas des nouvelles cartes.
  const [settings, setSettings] = useState<Settings | null>(null);
  // null = session pas encore lancée.
  const display = useDisplay(); // furigana et sens au survol des kanji d'interface
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false); // évite une double note pendant l'appel à Rust
  const [tally, setTally] = useState<Tally>(EMPTY_TALLY);
  // Session arrêtée avant la fin : file et position gardées pour "Reprendre" (audit F6).
  const [interrupted, setInterrupted] = useState<{ queue: ReviewCard[]; index: number } | null>(
    null,
  );
  // Cartes dues toutes leçons confondues, affichées sur l'accueil (même compte que la barre
  // latérale). null : pas encore lu, ou lecture échouée (la ligne est alors masquée).
  const [dueNow, setDueNow] = useState<number | null>(null);
  // Nombre de "À revoir" reçus par carte pendant la session (D73 : limite anti-boucle).
  const [againCounts, setAgainCounts] = useState<Record<number, number>>({});
  // Grades pris au début de la session, comparés à la fin (D78 A : annonce des montées).
  // Servent aussi au sceau de grade de la carte en cours (D100 A).
  const [gradesBefore, setGradesBefore] = useState<ItemGrade[] | null>(null);
  const [gradeChanges, setGradeChanges] = useState<GradeChange[]>([]);
  // Nouvelles cartes demandées en plus de la limite du jour, cumulées pendant la visite.
  const [extraNew, setExtraNew] = useState(0);
  const [moreNewAvailable, setMoreNewAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listLessons().then(setLessons).catch((e) => setError(errorMessage(e)));
    api.listBooks().then(setBooks).catch((e) => setError(errorMessage(e)));
    api.listTopics().then(setTopics).catch((e) => setError(errorMessage(e)));
    api
      .getSettings()
      .then(setSettings)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const showRomaji = settings?.show_romaji ?? false;
  const showFurigana = settings?.show_furigana ?? true;
  const extraStep =
    settings !== null && settings.new_cards_per_day > 0
      ? settings.new_cards_per_day
      : DEFAULT_EXTRA_STEP;

  // Grade de chaque élément au début de la session.
  const gradeOf = useMemo(
    () => new Map((gradesBefore ?? []).map((g) => [g.item_id, g.grade])),
    [gradesBefore],
  );

  const current = queue !== null && index < queue.length ? queue[index] : null;

  // F et R : le choix est enregistré dans les réglages, retrouvé à la session suivante (D84).
  function toggleSetting(key: "show_furigana" | "show_romaji") {
    if (settings === null) return;
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    api.updateSettings(next).catch((e) => setError(errorMessage(e)));
  }

  async function startSession(extra: number) {
    try {
      // Instantané des grades avant la moindre note (une erreur ici n'empêche pas de réviser).
      setGradeChanges([]);
      setGradesBefore(await api.getGradeSnapshot().catch(() => null));
      const session = await api.getReviewSession({ ...toScope(choice), kanjiOnly }, extra);
      setQueue(shuffled(session.cards));
      setMoreNewAvailable(session.more_new_available);
      setExtraNew(extra);
      setIndex(0);
      setRevealed(false);
      setTally(EMPTY_TALLY);
      setAgainCounts({});
      setInterrupted(null);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function rate(rating: ReviewRating) {
    if (current === null || busy) return;
    setBusy(true);
    try {
      await api.reviewCard(current.card_id, rating);
      setTally((t) => ({ ...t, [rating]: t[rating] + 1 }));
      // "À revoir" : la carte revient en fin de session (FSRS la reprogramme dans quelques minutes).
      // D73 A : au 3e "À revoir" de la session, elle n'y revient plus. FSRS l'a déjà
      // reprogrammée, elle ressortira à sa prochaine échéance.
      if (rating === "again") {
        const count = (againCounts[current.card_id] ?? 0) + 1;
        setAgainCounts((c) => ({ ...c, [current.card_id]: count }));
        if (count < MAX_AGAIN_PER_SESSION) {
          // Ratée, elle est désormais en (ré)apprentissage : c'est ce que comptent les compteurs.
          setQueue((q) => (q === null ? q : [...q, { ...current, state: "learning" }]));
        }
      }
      setIndex((i) => i + 1);
      setRevealed(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // D73 B : arrêter la session en cours. Sans note donnée, on revient au choix de leçon ;
  // sinon on coupe la file à la carte en cours pour afficher le bilan.
  function endSession() {
    const total = Object.values(tally).reduce((sum, n) => sum + n, 0);
    if (total === 0 || queue === null) {
      setQueue(null);
      return;
    }
    setInterrupted({ queue, index });
    setQueue(queue.slice(0, index));
  }

  // Reprise après "Terminer la session" : même file, même position, même bilan cumulé.
  function resumeSession() {
    if (interrupted === null) return;
    setQueue(interrupted.queue);
    setIndex(interrupted.index);
    setRevealed(false);
    setInterrupted(null);
  }

  // Retour au choix des leçons : la session arrêtée est abandonnée.
  function backToChoice() {
    setInterrupted(null);
    setQueue(null);
  }

  // Raccourcis clavier, réinstallés à chaque carte pour lire l'état à jour.
  // Écran caché (session en pause) : aucune écoute, sinon Espace ou 1 à 4 noteraient
  // une carte pendant qu'on tape ailleurs.
  useEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      if (current === null || event.ctrlKey || event.altKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key === "f") return toggleSetting("show_furigana");
      if (key === "r") return toggleSetting("show_romaji");
      if (!revealed && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        setRevealed(true);
        return;
      }
      const digit = digitKey(event); // touche physique : marche aussi en AZERTY (D145 A)
      const match = RATINGS.find((r) => Number(r.key) === digit);
      if (revealed && match) rate(match.rating);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey); // nettoyage avant la prochaine pose
  }, [current, revealed, busy, againCounts, active, settings]);

  // Accueil : compte des cartes dues relu à chaque retour sur le choix des leçons.
  const choosing = queue === null;
  useEffect(() => {
    if (!choosing || kanjiOnly) return;
    api
      .getStatsOverview()
      .then((o) => setDueNow(o.due_now))
      .catch((e) => {
        console.error("Compte des cartes dues non lu :", e);
        setDueNow(null);
      });
  }, [choosing, kanjiOnly, active]);

  // Fin de session : grades qui ont monté depuis l'instantané (calcul en Rust, D52).
  const finished = queue !== null && current === null;

  // Session en cours = lancée et pas encore au bilan (D95).
  const running = queue !== null && current !== null;
  useEffect(() => {
    onRunningChange?.(running);
  }, [running]); // pas onRunningChange : la coque recrée la fonction à chaque rendu
  useEffect(() => {
    if (!finished || gradesBefore === null) return;
    api
      .listGradeChanges(gradesBefore)
      .then(setGradeChanges)
      .catch((e) => setError(errorMessage(e)));
  }, [finished, gradesBefore]);

  // --- Avant la session ---
  if (queue === null && kanjiOnly) {
    // Onglet Kanji : choix de la leçon et lancement dans l'en-tête (D119 A), grille dessous.
    return (
      <section className="space-y-7">
        <KanjiGrid
          headerKanji={headerKanji}
          title={title}
          lessonGroups={groupLessons(lessons, books, topics)}
          actions={
            <>
              <Select
                aria-label="Leçons à réviser"
                className="field min-h-11 min-w-0 flex-[1_1_200px] sm:w-60 sm:flex-none"
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option value="">Toutes les leçons</option>
                <LessonOptions groups={groupLessons(lessons, books, topics)} withScopes />
              </Select>
              <button
                className="btn-primary min-h-11 flex-[1_1_auto] whitespace-nowrap px-6 text-[15px] sm:flex-none"
                onClick={() => startSession(extraNew)}
              >
                Réviser les kanji
              </button>
            </>
          }
        />
        {error && <p className="error">{error}</p>}
      </section>
    );
  }
  if (queue === null) {
    return (
      <section className="space-y-7">
        <PageHeader kanji={headerKanji} title={title} />
        <TodayBanner className="mx-auto w-full max-w-xl" />
        <div className="card mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Leçons à réviser</span>
            <Select className="field" value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Toutes les leçons</option>
              <option value={RULES_CHOICE}>Carnet de règles</option>
              <LessonOptions groups={groupLessons(lessons, books, topics)} withScopes />
            </Select>
          </label>
          {dueNow !== null && (
            <p className="text-sm text-muted">
              {dueNow === 0
                ? "Aucune carte à revoir pour l'instant, toutes leçons confondues."
                : `${plural(dueNow, "carte", "cartes")} à réviser, toutes leçons confondues.`}
            </p>
          )}
          <button
            className="btn-primary min-h-11 text-[15px]"
            onClick={() => startSession(extraNew)}
          >
            Commencer
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </section>
    );
  }

  // --- Fin de session (ou rien à réviser) ---
  if (current === null) {
    const total = Object.values(tally).reduce((sum, n) => sum + n, 0);
    const found = tally.hard + tally.good + tally.easy;
    const left = interrupted === null ? 0 : interrupted.queue.length - interrupted.index;
    return (
      <section className="space-y-7">
        <PageHeader kanji={headerKanji} title={title} />
        <Sheet className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-12 py-12">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h3 className="text-2xl font-semibold">
                {total === 0
                  ? "Rien à réviser pour l'instant"
                  : left > 0
                    ? "Session en pause"
                    : "Session terminée"}
              </h3>
              {total > 0 && (
                <p className="text-sm text-muted">
                  {plural(total, "carte revue", "cartes revues")} ·{" "}
                  {plural(found, "retrouvée", "retrouvées")} · {tally.again} à revoir
                </p>
              )}
              {left > 0 && (
                <p className="text-sm font-medium">
                  {left > 1
                    ? `${plural(left, "carte", "cartes")} restent dans cette session.`
                    : "1 carte reste dans cette session."}
                </p>
              )}
            </div>
            <Seal kanji="済" size={56} label="Session terminée" />
          </div>

          {/* Montées et descentes (D115 A, remplace D52 : les baisses aussi). */}
          <GradeChanges changes={gradeChanges} />

          <div className="flex flex-wrap gap-2">
            {left > 0 && (
              <button className="btn-primary min-h-10" onClick={resumeSession}>
                Reprendre
              </button>
            )}
            {moreNewAvailable && left === 0 && (
              <button
                className="btn-primary min-h-10"
                onClick={() => startSession(extraNew + extraStep)}
              >
                Apprendre {extraStep} nouvelles de plus
              </button>
            )}
            {/* En pause, "Nouvelle session" referait la même file : "Reprendre" la remplace. */}
            {left === 0 && (
              <button
                className={`${moreNewAvailable ? "btn" : "btn-primary"} min-h-10`}
                onClick={() => startSession(extraNew)}
              >
                Nouvelle session
              </button>
            )}
            {onShowStats && (
              <button className="btn min-h-10" onClick={onShowStats}>
                Voir les statistiques
              </button>
            )}
            <button className="btn min-h-10" onClick={backToChoice}>
              Changer de leçons
            </button>
          </div>
        </Sheet>
        {error && <p className="error">{error}</p>}
      </section>
    );
  }

  // --- Carte en cours ---
  // Carte du carnet : pas d'élément, donc pas de grade (D141 A).
  const grade = current.item_id === null ? undefined : gradeOf.get(current.item_id);
  const remaining = queue.slice(index);
  return (
    <section className="space-y-7">
      <PageHeader
        kanji={headerKanji}
        title={title}
        subtitle={`${scopeLabel(choice, lessons, books, topics)} · ${plural(queue.length, "carte", "cartes")}`}
        actions={
          <>
            <Toggle
              on={showFurigana}
              label="Furigana"
              shortcut="F"
              onClick={() => toggleSetting("show_furigana")}
            />
            <Toggle
              on={showRomaji}
              label="Romaji"
              shortcut="R"
              onClick={() => toggleSetting("show_romaji")}
            />
            <span className="px-2 text-sm text-muted">
              Carte {index + 1} / {queue.length}
            </span>
            <button className="btn min-h-10" disabled={busy} onClick={endSession}>
              Terminer la session
            </button>
          </>
        }
      />

      {/* Progression de la session (la file s'allonge quand une carte "À revoir" revient). */}
      <div
        role="progressbar"
        aria-label="Avancement de la session"
        aria-valuemin={0}
        aria-valuemax={queue.length}
        aria-valuenow={index}
        className="h-1 bg-line-soft"
      >
        <div
          className="h-full bg-copper transition-all"
          style={{ width: `${(index / queue.length) * 100}%` }}
        />
      </div>

      {/* Carte retournée : hauteur minimale commune (celle d'une carte avec exemple), pour
          que les boutons de notation restent au même endroit d'une carte à l'autre (audit F2). */}
      <Sheet
        className={`mx-auto flex w-full max-w-2xl flex-col items-center gap-6 px-12 pb-12 pt-14 text-center ${
          revealed ? "min-h-[500px]" : ""
        }`}
      >
        {grade && (
          <div className="absolute right-5 top-5 flex flex-col items-center gap-1">
            <Seal kanji={GRADES[grade].kanji} size={40} label={`Grade : ${gradeText(grade)}`} />
            {/* Le sceau porte déjà la lecture (furigana) et le sens (survol) ; sans survol, la
                traduction est écrite dessous. */}
            {!display.hints && (
              <span className="text-[11px] text-muted">
                {!display.furigana && `${GRADES[grade].kana} - `}
                {GRADES[grade].label}
              </span>
            )}
          </div>
        )}
        <p className="text-xs uppercase tracking-[0.08em] text-muted">
          {DIRECTION_LABELS[current.direction]}
          {current.state === "new" && " - nouvelle"}
        </p>
        {/* Pas d'info-bulle sur la question avant la réponse : elle la donnerait (D164 A). */}
        <ContentHints off={!revealed}>
          <Question card={current} compact={revealed} showFurigana={showFurigana} />
        </ContentHints>
        {revealed ? (
          <Answer card={current} showRomaji={showRomaji} showFurigana={showFurigana} />
        ) : (
          <>
            <p className="text-[15px] text-muted">
              Cherche la réponse dans ta tête, puis retourne la carte.
            </p>
            <button
              className="btn-primary inline-flex min-h-[50px] items-center gap-3 px-6 text-[15px]"
              onClick={() => setRevealed(true)}
            >
              Retourner la carte
              <kbd className="rounded-xs border border-on-primary px-1.5 py-0.5 text-xs font-medium">
                Espace
              </kbd>
            </button>
          </>
        )}
      </Sheet>

      {revealed && (
        <div
          role="group"
          aria-label="Noter la carte"
          className="mx-auto grid w-full max-w-2xl grid-cols-4 gap-2 max-sm:grid-cols-2"
        >
          {RATINGS.map((r) => (
            <button
              key={r.rating}
              disabled={busy}
              onClick={() => rate(r.rating)}
              className={`flex min-h-16 items-center gap-3 rounded-xs px-3.5 text-left disabled:opacity-50 ${RATING_TONES[r.tone]}`}
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-xs border border-current text-xs font-semibold">
                {r.key}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] font-semibold">{r.label}</span>
                <span className={`text-xs ${r.tone === "main" ? "text-on-primary" : "text-muted"}`}>
                  {r.hint}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <p className="flex flex-wrap justify-center gap-5 text-sm text-muted">
        {STATE_COUNTERS.map((c) => (
          <span key={c.state} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className={`h-2 w-2 ${c.mark}`} />
            {c.label} {remaining.filter((card) => card.state === c.state).length}
          </span>
        ))}
      </p>

      {error && <p className="error">{error}</p>}
    </section>
  );
}

// Écran de l'exercice de traduction (SPEC.md 3.4) : l'IA propose une phrase, je traduis, l'IA corrige.
// Les phrases de la série sont préparées dès le lancement, en arrière-plan : la première
// s'affiche dès qu'elle est prête, les suivantes arrivent pendant que je travaille.
// Clavier : Entrée valide ma traduction, puis Entrée passe à la phrase suivante (ou au bilan).

import { FormEvent, KeyboardEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { useJapaneseDisplay } from "../japaneseDisplay";
import { groupLessons } from "../lessonGroups";
import LessonPicker from "./LessonPicker";
import type {
  Book,
  Correction,
  CorrectionPart,
  GradeChange,
  ItemGrade,
  Lesson,
  Settings,
  Topic,
  TranslationDirection,
  TranslationExercise,
  Verdict,
} from "../types";
import GradeChanges from "./GradeChanges";
import PageHeader from "./PageHeader";
import Seal from "./Seal";
import Sheet from "./Sheet";
import { AiProgress, Loading, Skeleton, SkeletonLines, useAiWait } from "./Skeleton";
import { pageKanji } from "../pages";
import { useDisplay } from "../displaySettings";
import { uiKanji } from "../uiKanji";
import { useHint } from "./UiText";
import JpText, { ContentHints } from "./JpText";

// Verdict de l'IA : un tampon à l'encre de sa couleur (correct, presque, faux).
const VERDICTS: Record<Verdict, { label: string; kanji: string; color: string }> = {
  correct: { label: "Correct", kanji: "正", color: "border-ok text-ok" },
  almost: { label: "Presque", kanji: "惜", color: "border-warn text-warn" },
  wrong: { label: "Faux", kanji: "誤", color: "border-danger text-danger" },
};
const VERDICT_ORDER: Verdict[] = ["correct", "almost", "wrong"];
// "2 correctes, 1 presque" : formes du sous-titre et du bilan.
const VERDICT_COUNTS: Record<Verdict, [string, string]> = {
  correct: ["correcte", "correctes"],
  almost: ["presque", "presque"],
  wrong: ["fausse", "fausses"],
};

// Bornes du nombre de phrases (vérifiées aussi par Rust) et valeur avant lecture des réglages.
const MIN_LENGTH = 3;
const MAX_LENGTH = 20;
const DEFAULT_LENGTH = 10;
// Phrases récentes transmises à l'IA pour éviter les répétitions (Rust en garde 5 aussi).
const PREVIOUS_SENT = 5;

// Une phrase traitée, gardée pour le bilan.
type Done = { exercise: TranslationExercise; answer: string; correction: Correction };

type Phase = "setup" | "running" | "summary";

const DIRECTIONS: { id: TranslationDirection; label: string }[] = [
  { id: "fr_jp", label: "Français → japonais" },
  { id: "jp_fr", label: "Japonais → français" },
];

const KBD = "text-[11px] font-medium opacity-75";

function countLabel(done: Done[]): string {
  return VERDICT_ORDER.map((v) => {
    const n = done.filter((d) => d.correction.verdict === v).length;
    return n === 0 ? "" : `${n} ${VERDICT_COUNTS[v][n > 1 ? 1 : 0]}`;
  })
    .filter((part) => part)
    .join(", ");
}

// Tampon du verdict, penché comme un coup de tampon. Furigana au-dessus du tampon et sens au
// survol, comme les sceaux (réglages d'affichage).
function VerdictStamp({ verdict, size }: { verdict: Verdict; size: "large" | "small" }) {
  const v = VERDICTS[verdict];
  const { furigana } = useDisplay();
  const entry = uiKanji(v.kanji);
  const hover = useHint(v.kanji, entry);
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 flex-col items-center gap-0.5 ${hover.onMouseEnter ? "hint" : ""}`}
      {...hover}
    >
      {furigana && entry && <span className="font-jp text-[10px] leading-none text-muted">{entry.kana}</span>}
      <span
        className={`inline-flex -rotate-6 items-center justify-center rounded-xs border-2 font-mincho font-bold ${v.color} ${
          size === "large" ? "h-[52px] w-[52px] text-[30px]" : "h-7 w-7 text-base"
        }`}
      >
        {v.kanji}
      </span>
    </span>
  );
}

// Correction (ou ma réponse) avec les mots qui diffèrent de l'autre en rouge (D106).
// `jp` retire les espaces entre deux caractères japonais : pour une espace seule, on lui
// passe aussi le dernier caractère d'avant et le premier d'après, sinon elle ne verrait pas
// qu'elle est entre deux mots japonais.
function MarkedCorrection({ parts, jp }: { parts: CorrectionPart[]; jp: (text: string) => string }) {
  return (
    <>
      {parts.map((part, i) => {
        const before = parts[i - 1]?.text.slice(-1) ?? "";
        const after = parts[i + 1]?.text.charAt(0) ?? "";
        const shown = jp(before + part.text + after).slice(before.length, after.length > 0 ? -1 : undefined);
        return part.changed ? (
          <span key={i} className="font-bold text-danger">
            <JpText text={shown} />
          </span>
        ) : (
          <JpText key={i} text={shown} />
        );
      })}
    </>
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
  const [lessons, setLessons] = useState<Lesson[] | null>(null); // null = pas encore lues
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]); // D62
  const [settings, setSettings] = useState<Settings | null>(null);
  const [selectedLessons, setSelectedLessons] = useState<number[]>([]); // vide = toutes
  const [direction, setDirection] = useState<TranslationDirection>("fr_jp");
  const [lengthOpen, setLengthOpen] = useState(false); // réglage du nombre de phrases déplié

  const [phase, setPhase] = useState<Phase>("setup");
  // Longueur de la série en cours, figée au lancement : changer le réglage n'y touche pas.
  const [seriesLength, setSeriesLength] = useState(DEFAULT_LENGTH);
  const [queue, setQueue] = useState<TranslationExercise[]>([]); // phrases déjà préparées
  const [preparing, setPreparing] = useState(false); // préparation en arrière-plan en cours
  const [index, setIndex] = useState(0); // phrase affichée
  const [answer, setAnswer] = useState("");
  const [correction, setCorrection] = useState<Correction | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [done, setDone] = useState<Done[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Bilan des grades (D115 A) : instantané pris au lancement, comparé à la fin de la série.
  // Une promesse plutôt qu'un état : la première correction l'attend, pour que l'instantané
  // soit toujours pris avant la première note.
  const gradesBefore = useRef<Promise<ItemGrade[] | null>>(Promise.resolve(null));
  const [gradeChanges, setGradeChanges] = useState<GradeChange[]>([]);

  // Numéro de la série en cours : une préparation lancée pour une ancienne série s'arrête d'elle-même.
  const seriesId = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    api.listLessons().then(setLessons).catch((e) => setError(errorMessage(e)));
    api.listBooks().then(setBooks).catch((e) => setError(errorMessage(e)));
    api.listTopics().then(setTopics).catch((e) => setError(errorMessage(e)));
    api
      .getSettings()
      .then(setSettings)
      .catch((e) => setError(errorMessage(e)));
    // En quittant l'écran, toute préparation en cours est abandonnée.
    return () => {
      seriesId.current += 1;
    };
  }, []);

  const length = settings?.translation_series_length ?? DEFAULT_LENGTH;
  const current: TranslationExercise | undefined = queue[index];
  // Attentes de l'IA (audit F5) : l'écran d'attente reste le temps que la barre finisse.
  const sentenceWait = useAiWait(current === undefined && preparing);
  const correctionWait = useAiWait(correcting);

  // Série en cours (D95) : la coque garde l'écran monté et l'affiche "en pause".
  const running = phase === "running";
  useEffect(() => {
    onRunningChange?.(running);
  }, [running]); // pas onRunningChange : la coque recrée la fonction à chaque rendu

  // Curseur dans le champ de réponse à chaque nouvelle phrase, et au retour sur l'écran (D95).
  useEffect(() => {
    if (active && phase === "running" && current && correction === null) input.current?.focus();
  }, [active, phase, current, correction]);

  // Zone de saisie à la hauteur de son texte : une longue phrase agrandit la feuille au lieu
  // d'afficher une barre de défilement. On remet la hauteur à "auto" pour qu'elle puisse aussi
  // rétrécir, puis on prend la hauteur du contenu (scrollHeight). useLayoutEffect : avant
  // l'affichage, donc sans saut visible. Recalculée aussi quand la fenêtre change de largeur
  // (le texte passe alors à la ligne ailleurs).
  useLayoutEffect(() => {
    function fit() {
      const el = input.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [answer, current, phase]);

  // Nombre de phrases : enregistré tout de suite, retrouvé aux prochaines séries.
  function changeLength(delta: number) {
    if (settings === null) return;
    const next = {
      ...settings,
      translation_series_length: Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, length + delta)),
    };
    setSettings(next);
    api.updateSettings(next).catch((e) => setError(errorMessage(e)));
  }

  // Prépare les phrases une par une ; chacune s'ajoute à la file dès qu'elle est prête.
  // `already` : phrases déjà prêtes (bouton Réessayer après une erreur), conservées.
  async function prepareSeries(id: number, total: number, already: TranslationExercise[] = []) {
    const prepared = [...already];
    setPreparing(true);
    try {
      while (prepared.length < total) {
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
    setSeriesLength(length);
    setQueue([]);
    setIndex(0);
    setAnswer("");
    setCorrection(null);
    setDone([]);
    setError(null);
    setGradeChanges([]);
    // Une erreur ici n'empêche pas l'exercice : le bilan des grades est seulement omis.
    gradesBefore.current = api.getGradeSnapshot().catch(() => null);
    setLengthOpen(false);
    setPhase("running");
    prepareSeries(seriesId.current, length);
  }

  function backToSetup() {
    seriesId.current += 1; // arrête la préparation
    setPreparing(false);
    setPhase("setup");
  }

  // "Terminer la session" : bilan des phrases déjà corrigées, ou retour au lancement s'il n'y
  // en a aucune. La préparation en cours est arrêtée dans les deux cas.
  function endSeries() {
    if (done.length === 0) {
      backToSetup();
      return;
    }
    seriesId.current += 1;
    setPreparing(false);
    setPhase("summary");
  }

  async function submitAnswer(event?: FormEvent) {
    event?.preventDefault();
    if (!current || correcting || correction !== null || answer.trim() === "") return;
    setCorrecting(true);
    setError(null);
    try {
      await gradesBefore.current;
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
    if (index + 1 >= seriesLength) {
      setPhase("summary");
      return;
    }
    setIndex(index + 1);
    setAnswer("");
    setCorrection(null);
    setError(null);
  }

  // Fin de série : ce qui a monté ou baissé (carte "utilisation" et grade, D115 A).
  useEffect(() => {
    if (phase !== "summary") return;
    let cancelled = false;
    gradesBefore.current
      .then((before) => (before === null ? [] : api.listGradeChanges(before)))
      .then((changes) => {
        if (!cancelled) setGradeChanges(changes);
      })
      .catch((e) => setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [phase]);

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

  // Champ de réponse sur plusieurs lignes (les longues phrases passent à la ligne) :
  // Entrée valide, Maj Entrée va à la ligne. Pendant la conversion des kana (clavier
  // japonais), Entrée choisit les kanji et ne valide pas.
  function onAnswerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (!event.nativeEvent.isComposing) submitAnswer();
  }

  const header = (subtitle?: string, actions?: ReactNode) => (
    <PageHeader
      kanji={pageKanji("translation")}
      title="Traduction"
      subtitle={subtitle}
      actions={actions}
    />
  );

  // --- Choix de l'exercice ---
  if (phase === "setup") {
    return (
      <section className="space-y-7">
        {header("Des phrases faites uniquement avec ce que tu as appris")}
        <div className="card mx-auto flex w-full max-w-2xl flex-col gap-6 p-6">
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Sens</h3>
            <div
              role="group"
              aria-label="Sens de traduction"
              className="grid grid-cols-2 rounded-xs border border-field"
            >
              {DIRECTIONS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={direction === d.id}
                  onClick={() => setDirection(d.id)}
                  className={`min-h-[46px] text-sm font-medium ${
                    direction === d.id ? "bg-ink text-night" : "text-muted hover:bg-raised hover:text-ink"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <LessonPicker
            groups={lessons === null ? null : groupLessons(lessons, books, topics)}
            selected={selectedLessons}
            onChange={setSelectedLessons}
          />

          <div className="flex flex-col gap-2 border-t border-line-soft pt-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-primary min-h-11 px-5 text-[15px]"
                onClick={startSeries}
              >
                Lancer la série
              </button>
              {lengthOpen ? (
                <div className="inline-flex min-h-11 items-center gap-2 rounded-xs border border-field px-2 text-sm">
                  <span id="length-label" className="px-1 text-muted">
                    Phrases par série
                  </span>
                  <button
                    type="button"
                    aria-label="Une phrase de moins"
                    disabled={length <= MIN_LENGTH}
                    onClick={() => changeLength(-1)}
                    className="h-8 w-8 rounded-xs border border-field hover:bg-raised disabled:opacity-40"
                  >
                    -
                  </button>
                  <output aria-labelledby="length-label" className="w-6 text-center font-semibold">
                    {length}
                  </output>
                  <button
                    type="button"
                    aria-label="Une phrase de plus"
                    disabled={length >= MAX_LENGTH}
                    onClick={() => changeLength(1)}
                    className="h-8 w-8 rounded-xs border border-field hover:bg-raised disabled:opacity-40"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => setLengthOpen(false)}
                    className="px-2 font-medium text-copper hover:underline"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-expanded={false}
                  disabled={settings === null}
                  onClick={() => setLengthOpen(true)}
                  className="btn inline-flex min-h-11 items-center gap-2"
                >
                  {length} phrases
                  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <polyline points="1,3 5,7 9,3" />
                  </svg>
                </button>
              )}
            </div>
            <p className="text-xs text-muted">
              Le nombre de phrases est retenu pour les prochaines séries. Entre {MIN_LENGTH} et{" "}
              {MAX_LENGTH}.
            </p>
          </div>
        </div>
        {error && <p className="error">{error}</p>}
      </section>
    );
  }

  const directionLabel = DIRECTIONS.find((d) => d.id === direction)?.label ?? "";
  const lessonsLabel =
    selectedLessons.length === 0
      ? "toutes les leçons"
      : selectedLessons.length === 1
        ? (lessons?.find((l) => l.id === selectedLessons[0])?.title ?? "1 leçon")
        : `${selectedLessons.length} leçons`;
  const subtitle = [directionLabel, lessonsLabel, countLabel(done)].filter((p) => p).join(" · ");

  // --- Bilan de fin de série ---
  if (phase === "summary") {
    return (
      <section className="space-y-7">
        {header(subtitle)}
        <Sheet className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-12 py-12 max-[900px]:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h3 className="text-2xl font-semibold">Série terminée</h3>
              <p className="text-sm text-muted">
                {done.length} {done.length > 1 ? "phrases" : "phrase"} · {countLabel(done)}
              </p>
            </div>
            <Seal kanji="済" size={56} label="Série terminée" />
          </div>

          <ul className="flex flex-col border-t border-dashed border-line">
            {done.map((d, i) => (
              <li key={i} className="flex gap-3 border-b border-line-soft py-3">
                <VerdictStamp verdict={d.correction.verdict} size="small" />
                <div className="flex min-w-0 flex-col gap-0.5 text-sm">
                  <span className="sr-only">{VERDICTS[d.correction.verdict].label} : </span>
                  <span className="text-muted">
                    {d.exercise.direction === "fr_jp" ? d.exercise.french : <JpText text={jp(d.exercise.japanese)} />}
                  </span>
                  <span className="font-jp">
                    <MarkedCorrection parts={d.correction.answer_parts} jp={(t) => t} />
                  </span>
                  {d.correction.verdict !== "correct" && (
                    <span className="font-jp text-copper">
                      <MarkedCorrection parts={d.correction.parts} jp={jp} />
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {/* Mots employés : utilisation et grade qui montent ou baissent (D115 A). */}
          <GradeChanges changes={gradeChanges} />

          <div className="flex flex-wrap gap-2">
            <button className="btn-primary inline-flex min-h-10 items-center gap-2.5" onClick={startSeries}>
              Nouvelle série <kbd className={KBD}>Entrée</kbd>
            </button>
            <button className="btn min-h-10" onClick={backToSetup}>
              Changer de réglages
            </button>
          </div>
        </Sheet>
      </section>
    );
  }

  // --- Exercice en cours ---
  const isLast = index + 1 >= seriesLength;
  const answered = done.length;
  const toJapanese = current?.direction === "fr_jp";

  return (
    <section className="space-y-7">
      {header(
        subtitle,
        <>
          <span className="px-2 text-sm text-muted">
            Phrase {index + 1} / {seriesLength}
          </span>
          <button className="btn min-h-10" onClick={endSeries}>
            Terminer la session
          </button>
        </>,
      )}

      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-label="Avancement de la série"
          aria-valuemin={0}
          aria-valuemax={seriesLength}
          aria-valuenow={answered}
          className="h-1 bg-line-soft"
        >
          <div
            className="h-full bg-copper transition-all"
            style={{ width: `${(answered / seriesLength) * 100}%` }}
          />
        </div>
        {preparing && (
          <p className="text-xs text-muted">
            Préparation des phrases suivantes : {queue.length} / {seriesLength} prêtes
          </p>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-[18px]">
        {sentenceWait.visible || current === undefined ? (
          sentenceWait.visible ? (
            // Forme de la feuille à venir : consigne, phrase sur deux lignes, champ de réponse.
            <Sheet className="px-9 py-8 max-[900px]:px-6">
              <Loading label="L'IA prépare la phrase" className="flex flex-col gap-3">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-2/3" />
                <Skeleton className="mt-6 h-3 w-24" />
                <Skeleton className="h-10 w-full" />
                {/* Durées habituelles mesurées pendant l'audit : 25 s par phrase, 40 s par correction. */}
                <div className="mt-4">
                  <AiProgress expectedSeconds={25} done={sentenceWait.done} />
                </div>
              </Loading>
            </Sheet>
          ) : (
            <Sheet className="px-9 py-12 text-center text-muted">Aucune phrase disponible.</Sheet>
          )
        ) : (
          <>
            <Sheet className="px-9 py-8 max-[900px]:px-6">
              <form onSubmit={submitAnswer} className="flex flex-col gap-2">
                <span className="text-xs uppercase tracking-[0.08em] text-muted">
                  {toJapanese ? "À traduire en japonais" : "À traduire en français"}
                </span>
                <p className={`text-[26px] font-semibold leading-snug ${toJapanese ? "" : "font-jp"}`}>
                  {/* Phrase à traduire : pas d'info-bulle avant la correction (D164 A). */}
                  {toJapanese ? (
                    current.french
                  ) : (
                    <ContentHints off={correction === null}>
                      <JpText text={jp(current.japanese)} />
                    </ContentHints>
                  )}
                </p>
                {current.unknown_words.length > 0 && (
                  <p className="text-sm text-warn">
                    Hors de ta base : {current.unknown_words.join(", ")}
                  </p>
                )}
                <label htmlFor="translation-answer" className="mt-3.5 text-[13px] text-muted">
                  Ta traduction
                </label>
                <textarea
                  id="translation-answer"
                  ref={input}
                  rows={1}
                  className={`w-full resize-none overflow-hidden border-0 border-b-2 border-copper bg-transparent px-0.5 pb-2.5 pt-1.5 text-ink outline-none disabled:opacity-80 ${
                    toJapanese ? "font-jp text-[26px]" : "text-xl"
                  }`}
                  value={answer}
                  disabled={correction !== null || correcting}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={onAnswerKeyDown}
                />
              </form>
            </Sheet>

            {correctionWait.visible ? (
              // Forme du bloc de correction : tampon, phrase corrigée, explication.
              <Loading
                label="Correction en cours"
                className="flex flex-col gap-5 rounded-[3px] border border-line bg-raised px-6 py-5.5"
              >
                <div className="flex items-start gap-5">
                  <Skeleton className="h-[52px] w-[52px] shrink-0 -rotate-6" />
                  <div className="flex flex-1 flex-col gap-3">
                    <Skeleton className="h-10 w-full" />
                    <SkeletonLines lines={2} />
                  </div>
                </div>
                <AiProgress expectedSeconds={40} done={correctionWait.done} />
              </Loading>
            ) : correction === null ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  className="btn-primary inline-flex min-h-12 items-center gap-2.5 px-6 text-[15px]"
                  disabled={correcting || answer.trim() === ""}
                  onClick={() => submitAnswer()}
                >
                  Corriger <kbd className={KBD}>Entrée</kbd>
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-5 rounded-[3px] border border-line bg-raised px-6 py-5.5 max-[560px]:flex-col">
                  <div className="flex flex-none flex-col items-center gap-1.5">
                    <VerdictStamp verdict={correction.verdict} size="large" />
                    <span className={`text-[13px] font-bold ${VERDICTS[correction.verdict].color}`}>
                      {VERDICTS[correction.verdict].label}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-2.5">
                    <p className="rounded-xs bg-sheet px-3.5 py-1 font-jp text-2xl leading-relaxed">
                      <MarkedCorrection parts={correction.parts} jp={jp} />
                    </p>
                    {/* Ma réponse, seulement si elle a des mots en trop ou faux à montrer. */}
                    {correction.answer_parts.some((part) => part.changed) && (
                      <p className="text-sm text-muted">
                        Ta réponse :{" "}
                        <span className={toJapanese ? "font-jp text-ink" : "text-ink"}>
                          <MarkedCorrection parts={correction.answer_parts} jp={(t) => t} />
                        </span>
                      </p>
                    )}
                    <p className="text-[15px] leading-relaxed">{correction.explanation}</p>
                    <p className="text-xs text-muted">
                      Phrase de référence :{" "}
                      {toJapanese ? (
                        <span className="font-jp">
                          <JpText text={jp(current.japanese)} />
                        </span>
                      ) : (
                        current.french
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    className="btn-primary inline-flex min-h-12 items-center gap-2.5 px-6 text-[15px]"
                    onClick={goNext}
                  >
                    {isLast ? "Voir le bilan" : "Phrase suivante"} <kbd className={KBD}>Entrée</kbd>
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {error && (
          <div className="error flex items-center justify-between gap-4">
            <span>{error}</span>
            {!preparing && queue.length < seriesLength && (
              <button
                className="btn"
                onClick={() => prepareSeries(seriesId.current, seriesLength, queue)}
              >
                Réessayer
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

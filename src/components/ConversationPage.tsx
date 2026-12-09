// Écran de conversation (SPEC.md 3.5) : l'IA joue un personnage en japonais, je réponds,
// je peux demander la traduction ou un indice ; "Terminer" affiche le bilan en français.
// Maquette Nuit japonaise : bulles Partenaire / Toi dans une colonne centrée, aides dans
// l'en-tête (D123 A), champ de réponse collé en bas de la fenêtre (D124 A) ; départ et bilan
// au même style (D125 A).

import { FormEvent, KeyboardEvent, useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorMessage } from "../api";
import { useJapaneseDisplay } from "../japaneseDisplay";
import { groupLessons } from "../lessonGroups";
import LessonPicker from "./LessonPicker";
import type {
  AssistantMessage,
  Book,
  ChatTurn,
  ConversationStart,
  ConversationSummary,
  Lesson,
  SummaryError,
  ThemeInfo,
  Topic,
} from "../types";
import PageHeader from "./PageHeader";
import Seal from "./Seal";
import Sheet from "./Sheet";
import { AiProgress, Loading, Skeleton, SkeletonLines, useAiWait } from "./Skeleton";
import { pageKanji } from "../pages";
import JpText from "./JpText";

// Message affiché : celui de l'IA garde sa traduction, chargée à la première demande.
type Entry =
  | {
      role: "assistant";
      message: AssistantMessage;
      french: string | null;
    }
  // unknownKanji : kanji hors de ma base, signalés dès l'envoi (D35).
  | { role: "user"; text: string; unknownKanji: string[] };

// Historique pour Rust : seul le japonais de l'IA est renvoyé (pas ses aides).
function toHistory(entries: Entry[]): ChatTurn[] {
  return entries.map((e) =>
    e.role === "assistant"
      ? { role: "assistant", content: e.message.japanese }
      : { role: "user", content: e.text },
  );
}

export default function ConversationPage() {
  // Phrases de l'IA avec ou sans espaces, selon le réglage (D59).
  const jp = useJapaneseDisplay();
  const [lessons, setLessons] = useState<Lesson[] | null>(null); // null = pas encore lues
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]); // D62
  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const [selectedLessons, setSelectedLessons] = useState<number[]>([]); // vide = toutes
  const [themeId, setThemeId] = useState("surprise");

  const [start, setStart] = useState<ConversationStart | null>(null); // null = pas commencée
  const [entries, setEntries] = useState<Entry[]>([]);
  const [answer, setAnswer] = useState("");
  const [summary, setSummary] = useState<ConversationSummary | null>(null);
  const [waiting, setWaiting] = useState<"start" | "reply" | "end" | null>(null);
  // Attentes de l'IA (audit F5) : l'écran d'attente reste le temps que la barre finisse.
  const startWait = useAiWait(waiting === "start");
  const replyWait = useAiWait(waiting === "reply");
  const endWait = useAiWait(waiting === "end");
  const [error, setError] = useState<string | null>(null);
  // Aides de l'en-tête (D123 A) : traductions de tous les messages du partenaire,
  // indice du dernier seulement (le seul utile pour répondre).
  const [showFrench, setShowFrench] = useState(false);
  const [showHint, setShowHint] = useState(false);
  // Messages dont la traduction est en cours (squelette à sa place en attendant). La ref
  // évite de lancer deux fois la même demande entre deux rendus.
  const [translating, setTranslating] = useState<Set<number>>(new Set());
  const pendingFrench = useRef<Set<number>>(new Set());
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // Corrections de mes messages, lancées en arrière-plan à chaque envoi (D34) ; attendues
  // au moment du bilan. Une ref : leur arrivée ne doit pas redessiner l'écran.
  const reviews = useRef<Promise<SummaryError | null>[]>([]);

  useEffect(() => {
    api.listLessons().then(setLessons).catch((e) => setError(errorMessage(e)));
    api.listBooks().then(setBooks).catch((e) => setError(errorMessage(e)));
    api.listTopics().then(setTopics).catch((e) => setError(errorMessage(e)));
    api.listConversationThemes().then(setThemes).catch((e) => setError(errorMessage(e)));
  }, []);

  // Garde le dernier message visible, y compris quand son indice s'affiche dessous.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries, waiting, showHint]);

  // Curseur dans le champ de réponse dès que l'IA a répondu : on enchaîne au clavier.
  useEffect(() => {
    if (start !== null && summary === null && waiting === null) input.current?.focus();
  }, [start, summary, waiting]);

  // Traductions affichées : chaque message du partenaire encore sans traduction la demande au
  // traducteur dédié (environ 1 à 2 s), y compris ceux qui arrivent ensuite. Gardée ensuite.
  useEffect(() => {
    if (!showFrench) return;
    entries.forEach((entry, index) => {
      if (entry.role !== "assistant" || entry.french !== null || pendingFrench.current.has(index)) return;
      pendingFrench.current.add(index);
      setTranslating((set) => new Set(set).add(index));
      api
        .translateMessage(entry.message.japanese)
        .then((french) =>
          setEntries((list) =>
            list.map((e, i) => (i === index && e.role === "assistant" ? { ...e, french } : e)),
          ),
        )
        .catch((e) => setError(errorMessage(e)))
        .finally(() => {
          pendingFrench.current.delete(index);
          setTranslating((set) => {
            const next = new Set(set);
            next.delete(index);
            return next;
          });
        });
    });
  }, [showFrench, entries]);

  function assistantEntry(message: AssistantMessage): Entry {
    return { role: "assistant", message, french: null };
  }

  async function startConversation() {
    setWaiting("start");
    setError(null);
    try {
      const started = await api.startConversation(selectedLessons, themeId);
      setStart(started);
      setEntries([assistantEntry(started.message)]);
      reviews.current = [];
      pendingFrench.current = new Set();
      setShowHint(false);
      setSummary(null);
      setAnswer("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWaiting(null);
    }
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (start === null || waiting !== null || answer.trim() === "") return;
    const text = answer.trim();
    const mineIndex = entries.length;
    const withMine: Entry[] = [...entries, { role: "user", text, unknownKanji: [] }];
    const history = toHistory(withMine);
    setEntries(withMine);
    setAnswer("");
    setWaiting("reply");
    setError(null);

    // Kanji hors de ma base : contrôle immédiat par le code, affiché sous mon message.
    api
      .checkMyMessage(text)
      .then((unknownKanji) =>
        setEntries((list) =>
          list.map((e, i) => (i === mineIndex && e.role === "user" ? { ...e, unknownKanji } : e)),
        ),
      )
      .catch((e) => setError(errorMessage(e)));

    try {
      // On renvoie le thème tiré au départ (et pas "surprise", qui en tirerait un autre).
      const replyCall = api.replyConversation(selectedLessons, start.theme_id, history);
      // Correction lancée après la réponse, pour qu'Ollama traite la réponse en premier.
      // Échec : message non corrigé, sans bloquer la conversation.
      reviews.current.push(
        api
          .reviewConversationMessage(selectedLessons, start.theme_id, history)
          .catch(() => null),
      );
      const reply = await replyCall;
      setEntries((list) => [...list, assistantEntry(reply)]);
      setShowHint(false); // l'indice suit le dernier message : nouveau message, indice replié
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWaiting(null);
    }
  }

  async function finish() {
    if (start === null || waiting !== null) return;
    setWaiting("end");
    setError(null);
    try {
      // Attend les corrections encore en cours, puis garde les vraies erreurs.
      const errors = (await Promise.all(reviews.current)).filter(
        (e): e is SummaryError => e !== null,
      );
      setSummary(
        await api.endConversation(selectedLessons, start.theme_id, toHistory(entries), errors),
      );
    } catch (e) {
      setError(errorMessage(e)); // ex. aucune réponse de ma part
    } finally {
      setWaiting(null);
    }
  }


  // Entrée envoie, sauf pendant la conversion des kana (clavier japonais).
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
  }

  // "toutes les leçons", "Leçon 3" ou "4 leçons" : les leçons dont l'IA se sert.
  const lessonsText =
    selectedLessons.length === 0
      ? "toutes les leçons"
      : selectedLessons.length === 1
        ? (lessons?.find((l) => l.id === selectedLessons[0])?.title ?? "1 leçon")
        : `${selectedLessons.length} leçons`;
  const kanji = pageKanji("conversation");

  // --- L'IA prépare la situation : forme de la conversation à venir ---
  if (startWait.visible) {
    return (
      <section className="space-y-6">
        <PageHeader kanji={kanji} title="Conversation" subtitle={`Leçons : ${lessonsText}`} />
        <Loading label="L'IA prépare la situation" className={`${COLUMN} gap-4`}>
          <SkeletonLines lines={2} />
          <PartnerSkeleton />
          {/* Durées de Conversation estimées sur celles de Traduction, pas encore mesurées. */}
          <AiProgress expectedSeconds={25} done={startWait.done} />
        </Loading>
      </section>
    );
  }

  // --- Choix de la conversation ---
  if (start === null) {
    return (
      <section className="space-y-6">
        <PageHeader kanji={kanji} title="Conversation" subtitle="L'IA joue un personnage ; tu réponds en japonais." />
        <Sheet className={`${COLUMN} gap-6 p-6 sm:p-8`}>
          <fieldset className="flex flex-col gap-2.5">
            <legend className="mb-2.5 text-sm font-medium">Situation</legend>
            <div className="flex flex-wrap gap-2">
              {[{ id: "surprise", label: "Surprise" }, ...themes].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={themeId === t.id}
                  className={`min-h-10 flex-[1_1_auto] border px-3.5 text-sm transition-colors sm:flex-none ${
                    themeId === t.id
                      ? "border-copper bg-copper/15 text-ink"
                      : "border-field text-muted hover:bg-raised hover:text-ink"
                  }`}
                  onClick={() => setThemeId(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>
          <LessonPicker
            groups={lessons === null ? null : groupLessons(lessons, books, topics)}
            selected={selectedLessons}
            onChange={setSelectedLessons}
          />
          <button
            className="btn-primary min-h-12 px-6 text-[15px] sm:self-start"
            disabled={waiting !== null}
            onClick={startConversation}
          >
            Commencer
          </button>
        </Sheet>
        {error && <p className={`${COLUMN} error`}>{error}</p>}
      </section>
    );
  }

  const header = (actions?: ReactNode) => (
    <PageHeader
      kanji={kanji}
      title="Conversation"
      subtitle={`Thème : ${start.theme_label} · ${lessonsText}`}
      actions={actions}
    />
  );

  // --- Bilan en préparation : forme des trois feuilles du bilan ---
  if (endWait.visible) {
    return (
      <section className="space-y-6">
        {header()}
        <Loading label="Bilan en cours" className={`${COLUMN} gap-5`}>
          {[3, 2, 2].map((lines, i) => (
            <div key={i} className="card space-y-3 p-6">
              <Skeleton className="h-4 w-36" />
              <SkeletonLines lines={lines} />
            </div>
          ))}
          <AiProgress expectedSeconds={40} done={endWait.done} />
        </Loading>
      </section>
    );
  }

  // --- Bilan ---
  if (summary !== null) {
    return (
      <section className="space-y-6">
        {header(
          <button className="btn-primary min-h-10 flex-[1_1_auto] px-5 sm:flex-none" onClick={() => setStart(null)}>
            Nouvelle conversation
          </button>,
        )}
        <div className={`${COLUMN} gap-5`}>
          <Sheet className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">Erreurs corrigées</h3>
              <Seal kanji="話" size={36} />
            </div>
            {summary.errors.length === 0 ? (
              <p className="text-sm text-muted">Aucune erreur relevée.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {summary.errors.map((err, i) => (
                  <li key={i} className="flex flex-col gap-1 border-t border-dashed border-line pt-3 first:border-0 first:pt-0">
                    <p className="font-jp text-danger line-through">
                      <JpText text={err.student} />
                    </p>
                    <p className="font-jp text-xl">
                      <JpText text={jp(err.correction)} />
                    </p>
                    <p className="text-sm text-muted">{err.explanation}</p>
                  </li>
                ))}
              </ul>
            )}
          </Sheet>
          <SummaryList title="Ce qui était bien" items={summary.strengths} />
          <SummaryList title="À revoir" items={summary.to_review} />
        </div>
      </section>
    );
  }

  // --- Conversation en cours ---
  const lastPartner = entries.map((e) => e.role).lastIndexOf("assistant");
  const lastMessage = lastPartner >= 0 ? entries[lastPartner] : null;
  // Pendant que la barre finit, la réponse qui vient d'arriver reste masquée (audit F5).
  const shownEntries =
    replyWait.visible && replyWait.done && entries[entries.length - 1]?.role === "assistant"
      ? entries.slice(0, -1)
      : entries;
  return (
    <section className="flex min-h-[calc(100vh-4.5rem)] flex-col gap-6">
      {header(
        <>
          {/* preventDefault au mousedown : le curseur reste dans le champ de réponse. */}
          <HeaderToggle
            label="Indice"
            pressed={showHint}
            disabled={lastMessage === null}
            onClick={() => setShowHint(!showHint)}
          />
          <HeaderToggle label="Traductions" pressed={showFrench} onClick={() => setShowFrench(!showFrench)} />
          <button
            type="button"
            className="btn min-h-10 flex-[1_1_auto] px-4 sm:flex-none"
            disabled={waiting !== null}
            onClick={finish}
          >
            Terminer
          </button>
        </>,
      )}

      <div className={`${COLUMN} gap-3`}>
        <p className="text-sm text-muted">{start.scenario}</p>
        {start.limited_vocabulary && (
          <p className="bg-warn-soft px-3 py-2 text-sm text-warn">
            Vocabulaire encore limité (moins de 30 mots actifs) : la conversation restera très
            simple, et l'IA adaptera la situation à ce que tu sais dire.
          </p>
        )}
      </div>

      <section aria-label="Échanges" className={`${COLUMN} gap-4`}>
        {shownEntries.map((entry, i) =>
          entry.role === "assistant" ? (
            <div key={i} className="flex max-w-[92%] flex-col gap-1.5 self-start sm:max-w-[80%]">
              <span className="text-xs text-muted">Partenaire</span>
              <div className="flex flex-col gap-2 bg-raised px-5 py-4">
                <p className="font-jp text-xl leading-[1.9] sm:text-[22px]">
                  <JpText text={jp(entry.message.japanese)} />
                </p>
                {entry.message.unknown_words.length > 0 && (
                  <p className="text-xs text-warn">Hors de ta base : {entry.message.unknown_words.join(", ")}</p>
                )}
                {showFrench &&
                  (entry.french !== null ? (
                    <p className="text-sm text-muted">{entry.french}</p>
                  ) : (
                    translating.has(i) && (
                      <Loading label="Traduction en cours">
                        <Skeleton className="h-3.5 w-2/3" />
                      </Loading>
                    )
                  ))}
                {showHint && i === lastPartner && (
                  <p className="border-t border-dashed border-line pt-2 text-sm text-muted">
                    Indice :{" "}
                    <span className="font-jp text-ink">
                      <JpText text={jp(entry.message.hint)} />
                    </span>
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div key={i} className="flex max-w-[92%] flex-col items-end gap-1.5 self-end sm:max-w-[80%]">
              <span className="text-xs text-muted">Toi</span>
              <div className="flex flex-col gap-1 bg-primary px-5 py-4 text-on-primary">
                <p className="font-jp text-xl leading-[1.9] sm:text-[22px]">
                  <JpText text={entry.text} />
                </p>
                {entry.unknownKanji.length > 0 && (
                  <p className="text-xs text-on-primary/80">
                    Kanji hors de ta base : {entry.unknownKanji.join(", ")}. Vérifie la conversion du clavier.
                  </p>
                )}
              </div>
            </div>
          ),
        )}
        {replyWait.visible && (
          <Loading label="L'IA répond" className="flex w-full flex-col gap-3">
            <PartnerSkeleton />
            <AiProgress expectedSeconds={25} done={replyWait.done} />
          </Loading>
        )}
        {/* Marge de défilement : le dernier message s'arrête au-dessus du champ collé en bas. */}
        <div ref={bottom} className="scroll-mb-28" />
      </section>

      {error && <p className={`${COLUMN} error`}>{error}</p>}

      {/* Champ collé en bas de la fenêtre (D124 A) : la conversation défile au-dessus. Le fond
          masque les messages qui passent dessous. */}
      <div className="sticky bottom-0 -mb-9 mt-auto bg-night pb-6 pt-3">
        <form onSubmit={send} className="mx-auto flex w-full max-w-[760px] gap-2.5">
          <label htmlFor="conversation-reply" className="sr-only">
            Ta réponse en japonais
          </label>
          <input
            id="conversation-reply"
            className="field min-h-[52px] min-w-0 flex-1 px-4 font-jp text-lg"
            ref={input}
            placeholder="Réponds en japonais…"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <button type="submit" className="btn-primary min-h-[52px] px-6 text-[15px]" disabled={waiting !== null}>
            Envoyer
          </button>
        </form>
      </div>
    </section>
  );
}

// Colonne de lecture centrée (760 px, maquette) : départ, échanges, saisie et bilan.
const COLUMN = "mx-auto flex w-full max-w-[760px] flex-col";

// Bouton à bascule de l'en-tête (Indice, Traductions) : plein quand l'aide est affichée.
function HeaderToggle({
  label,
  pressed,
  disabled = false,
  onClick,
}: {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`min-h-10 flex-[1_1_auto] border px-3.5 text-sm font-medium transition-colors disabled:opacity-50 sm:flex-none ${
        pressed ? "border-ink bg-ink text-night" : "border-field text-muted hover:bg-raised hover:text-ink"
      }`}
    >
      {label}
    </button>
  );
}

// Liste simple du bilan ("Ce qui était bien", "À revoir").
function SummaryList({ title, items }: { title: string; items: string[] }) {
  return (
    <Sheet className="flex flex-col gap-3 p-6">
      <h3 className="text-lg font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted">Rien à signaler.</p>
      ) : (
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

// Bulle du partenaire en attente : même forme qu'un vrai message.
function PartnerSkeleton() {
  return (
    <div className="flex w-4/5 max-w-[608px] flex-col gap-1.5 self-start">
      <Skeleton className="h-3 w-20" />
      <div className="flex flex-col gap-3 bg-raised px-5 py-4">
        <Skeleton className="h-6 w-4/5" />
        <Skeleton className="h-6 w-1/2" />
      </div>
    </div>
  );
}

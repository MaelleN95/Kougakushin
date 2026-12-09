// Écran des leçons (D127 A) : arborescence manuel > topic > leçon, et un panneau de formulaire.
// Grand écran : le panneau est à droite ; vide, il invite à choisir une leçon (le formulaire
// "Nouvelle leçon" ne s'ouvre que par son bouton, audit F16). Écran étroit : il s'ouvre sous
// la ligne cliquée, comme dans Éléments et Kanji.
// Ordre des topics et des leçons : celui de groupLessons (le plus récent d'abord), commun à
// tous les écrans.

import { FormEvent, useEffect, useState, type ReactNode } from "react";
import { api, errorMessage } from "../api";
import { groupLabel, groupLessons, type LessonGroup, type TopicSection } from "../lessonGroups";
import { pageKanji } from "../pages";
import type { Book, Item, Lesson, Topic } from "../types";
import { WIDE_QUERY, useMediaQuery } from "../useMediaQuery";
import { emptyToNull, plural, shortDate, todayLocal } from "../utils";
import DatePicker from "./DatePicker";
import PageHeader from "./PageHeader";
import Sheet from "./Sheet";
import { Loading, Skeleton } from "./Skeleton";
import Select from "./Select";
import JpText from "./JpText";

// Ce qu'affiche le panneau ; id null = création.
type Panel =
  | { kind: "lesson"; id: number | null }
  | { kind: "topic"; id: number | null; bookId: number }
  | { kind: "book"; id: number | null };

type Props = {
  onShowItems: (lessonId: number) => void; // "Voir ses éléments" : ouvre Éléments filtré
};

// "30 mots · 6 kanji · 4 points de grammaire" ; null si la leçon est vide.
function countsText(items: Item[]): string | null {
  const n = (kind: Item["content"]["kind"]) => items.filter((i) => i.content.kind === kind).length;
  const count = (total: number, word: string, words: string) =>
    total > 0 ? plural(total, word, words) : null;
  const parts = [
    count(n("vocab"), "mot", "mots"),
    count(n("kanji"), "kanji", "kanji"),
    count(n("grammar"), "point de grammaire", "points de grammaire"),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

// Lien discret (Renommer, Modifier) : texte cuivre, zone de clic confortable.
const LINK = "min-h-9 px-2.5 text-[13px] font-medium text-copper hover:text-ink";
// Bouton d'ajout en pointillés (+ Ajouter un topic, + Nouveau manuel).
const ADD = "min-h-10 rounded-[2px] border border-dashed border-line px-3.5 text-sm font-medium text-muted hover:border-copper hover:text-ink";

export default function LessonsPage({ onShowItems }: Props) {
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  // Panneau ouvert : rien au départ, sur grand écran comme sur écran étroit.
  const [chosen, setChosen] = useState<Panel | null>(null);
  const panel: Panel | null = chosen;
  // Sections repliées : clé "t<id>" pour un topic, "b<id>" pour les leçons hors topic.
  const [folded, setFolded] = useState<Set<string>>(new Set());

  async function reload() {
    try {
      // Promise.all : les quatre appels partent en même temps.
      const [b, t, l, i] = await Promise.all([api.listBooks(), api.listTopics(), api.listLessons(), api.listItems()]);
      setBooks(b);
      setTopics(t);
      setLessons(l);
      setItems(i);
      setLoaded(true);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    reload();
  }, []);

  // Écran de gestion : les topics vides restent visibles (on vient peut-être de les créer).
  const groups = groupLessons(lessons, books, topics, { keepEmptyTopics: true });
  const sectionKey = (group: LessonGroup, section: TopicSection) =>
    section.topic ? `t${section.topic.id}` : `b${group.book?.id ?? "none"}`;

  // Écran étroit : un clic sur l'élément déjà ouvert le referme.
  function open(next: Panel) {
    const same = !wide && panel && panel.kind === next.kind && panel.id === next.id && next.id !== null;
    setChosen(same ? null : next);
  }
  const close = () => setChosen(null);
  const isOpen = (kind: Panel["kind"], id: number | null) => panel?.kind === kind && panel.id === id;

  function toggleFold(key: string) {
    setFolded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Nouvelle leçon : dans le topic le plus récent du premier manuel (là où on ajoute d'habitude).
  const defaultBook = groups[0]?.book ?? books[0] ?? null;
  const defaultTopic = groups[0]?.sections.find((s) => s.topic)?.topic ?? null;

  function panelContent(p: Panel): ReactNode {
    const done = async (next: Panel | null) => {
      await reload();
      setChosen(next);
    };
    if (p.kind === "lesson") {
      const lesson = lessons.find((l) => l.id === p.id) ?? null;
      return (
        <LessonForm
          key={`lesson-${p.id}`}
          lesson={lesson}
          defaultBookId={defaultBook?.id ?? null}
          defaultTopicId={defaultTopic?.id ?? null}
          books={books}
          topics={topics}
          counts={lesson ? countsText(items.filter((i) => i.lesson_id === lesson.id)) : null}
          canCancel
          focus
          onSaved={(id) => done({ kind: "lesson", id })}
          onDeleted={() => done(null)}
          onCancel={close}
          onShowItems={onShowItems}
        />
      );
    }
    if (p.kind === "topic") {
      const topic = topics.find((t) => t.id === p.id) ?? null;
      const next = Math.max(0, ...topics.filter((t) => t.book_id === p.bookId).map((t) => t.number)) + 1;
      return (
        <TopicForm
          key={`topic-${p.id}-${p.bookId}`}
          topic={topic}
          bookId={p.bookId}
          bookTitle={books.find((b) => b.id === p.bookId)?.title ?? ""}
          nextNumber={next}
          onDone={() => done(null)}
          onCancel={close}
        />
      );
    }
    const book = books.find((b) => b.id === p.id) ?? null;
    return <BookForm key={`book-${p.id}`} book={book} onDone={() => done(null)} onCancel={close} />;
  }

  // Écran étroit : le panneau s'insère à l'endroit de l'élément ouvert.
  const inline = (kind: Panel["kind"], id: number | null, bookId?: number) =>
    !wide && panel && panel.kind === kind && panel.id === id && (panel.kind !== "topic" || panel.bookId === bookId) ? (
      <div className="py-3">{panelContent(panel)}</div>
    ) : null;

  const topicCount = topics.length;
  const subtitle = loaded
    ? [plural(books.length, "manuel", "manuels"), plural(topicCount, "topic", "topics"), plural(lessons.length, "leçon", "leçons")].join(" · ")
    : undefined;

  const header = (
    <PageHeader
      kanji={pageKanji("lessons")}
      title="Leçons"
      subtitle={subtitle}
      actions={
        <button
          type="button"
          className="btn-primary inline-flex min-h-11 flex-auto items-center justify-center gap-2.5 px-5 text-[15px] sm:flex-none"
          onClick={() => setChosen({ kind: "lesson", id: null })}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" stroke="currentColor" strokeWidth="1.8">
            <line x1="7" y1="1" x2="7" y2="13" />
            <line x1="1" y1="7" x2="13" y2="7" />
          </svg>
          Nouvelle leçon
        </button>
      }
    />
  );

  if (!loaded) {
    return (
      <section className="flex flex-col gap-6">
        {header}
        {error ? (
          <p className="error">{error}</p>
        ) : (
          <Loading label="Chargement des leçons" className="flex flex-col gap-2">
            <Skeleton className="mb-2 h-5 w-48" />
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </Loading>
        )}
      </section>
    );
  }

  const tree = (
    <section aria-label="Manuels, topics et leçons" className={`flex w-full min-w-0 flex-col gap-7 ${wide ? "flex-[3_1_520px]" : ""}`}>
      {!wide && panel?.kind === "lesson" && panel.id === null && panelContent(panel)}
      {lessons.length === 0 && books.length === 0 && (
        <p className="text-muted">Aucune leçon pour l'instant : crée ta première leçon avec "Nouvelle leçon".</p>
      )}
      {groups.map((group) => {
        const keys = group.sections.map((s) => sectionKey(group, s));
        const allFolded = keys.every((k) => folded.has(k));
        return (
          <div key={group.book?.id ?? "none"} className="flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2">
              <h3 className="text-lg font-semibold">
                {groupLabel(group)}
                {group.book && <span className="text-[13px] font-normal text-muted"> · manuel</span>}
              </h3>
              <div className="flex gap-1.5">
                {group.book && (
                  <button type="button" className={LINK} aria-pressed={isOpen("book", group.book.id)} onClick={() => group.book && open({ kind: "book", id: group.book.id })}>
                    Renommer
                  </button>
                )}
                <button
                  type="button"
                  className={LINK}
                  onClick={() =>
                    setFolded((current) => {
                      const next = new Set(current);
                      for (const k of keys) {
                        if (allFolded) next.delete(k);
                        else next.add(k);
                      }
                      return next;
                    })
                  }
                >
                  {allFolded ? "Tout déplier" : "Tout replier"}
                </button>
              </div>
            </div>
            {group.book && inline("book", group.book.id)}

            {group.sections.map((section) => {
              const key = sectionKey(group, section);
              const isFolded = folded.has(key);
              const topic = section.topic;
              return (
                <div key={key} className="flex flex-col">
                  <div className="flex items-center gap-2 border-b border-line">
                    <button
                      type="button"
                      aria-expanded={!isFolded}
                      onClick={() => toggleFold(key)}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-1 text-left text-sm font-semibold"
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 12 12"
                        aria-hidden="true"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className={`flex-none text-muted transition-transform ${isFolded ? "" : "rotate-90"}`}
                      >
                        <polyline points="4,2 8,6 4,10" />
                      </svg>
                      <span className="min-w-0">
                        {topic ? (
                          <>
                            Topic {topic.number} ·{" "}
                            <span className="font-jp font-medium">
                              <JpText text={topic.title} />
                            </span>
                          </>
                        ) : (
                          "Hors topic"
                        )}
                        <span className="font-normal text-muted"> · {section.lessons.length === 0 ? "aucune leçon" : plural(section.lessons.length, "leçon", "leçons")}</span>
                      </span>
                    </button>
                    {topic && (
                      <button type="button" className={LINK} aria-pressed={isOpen("topic", topic.id)} onClick={() => open({ kind: "topic", id: topic.id, bookId: topic.book_id })}>
                        Modifier
                      </button>
                    )}
                  </div>
                  {topic && inline("topic", topic.id, topic.book_id)}
                  {!isFolded && (
                    <ul className="flex flex-col">
                      {section.lessons.map((lesson) => {
                        const on = isOpen("lesson", lesson.id);
                        const counts = countsText(items.filter((i) => i.lesson_id === lesson.id));
                        return (
                          <li key={lesson.id}>
                            <button
                              type="button"
                              aria-pressed={on}
                              onClick={() => open({ kind: "lesson", id: lesson.id })}
                              className={`flex min-h-[58px] w-full items-center justify-between gap-3 border-b border-line-soft py-2 pl-6 pr-3 text-left ${
                                on ? "bg-sheet shadow-[inset_3px_0_0_var(--color-copper)]" : "hover:bg-raised"
                              }`}
                            >
                              <span className="flex min-w-0 flex-col gap-0.5">
                                <span className="font-jp text-base">
                                  <JpText text={lesson.title} />
                                </span>
                                <span className="text-xs text-muted">{counts ?? "Aucun élément"}</span>
                              </span>
                              <span className="whitespace-nowrap text-[13px] text-muted">{shortDate(lesson.date)}</span>
                            </button>
                            {inline("lesson", lesson.id)}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
            {group.book && (
              <div className="flex flex-col pt-3">
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={ADD} aria-pressed={isOpen("topic", null)} onClick={() => group.book && open({ kind: "topic", id: null, bookId: group.book.id })}>
                    + Ajouter un topic
                  </button>
                </div>
                {inline("topic", null, group.book.id)}
              </div>
            )}
          </div>
        );
      })}
      <div className="flex flex-col">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ADD} onClick={() => open({ kind: "book", id: null })}>
            + Nouveau manuel
          </button>
        </div>
        {inline("book", null)}
      </div>
    </section>
  );

  return (
    <section className="flex flex-col gap-6">
      {header}
      {error && <p className="error">{error}</p>}
      <div className={`flex items-start gap-6 ${wide ? "" : "flex-col"}`}>
        {tree}
        {wide && (
          <aside aria-label="Formulaire" className="side-panel flex-[2_1_300px]">
            {panel ? (
              panelContent(panel)
            ) : (
              <p className="text-sm text-muted">
                Choisis une leçon pour voir son contenu ou la modifier, ou crée-en une avec
                "Nouvelle leçon".
              </p>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}

// --- Formulaires du panneau ---

// Champ avec son libellé au-dessus.
function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`flex flex-col gap-1.5 text-[13px] text-muted ${className}`}>
      {label}
      {children}
    </label>
  );
}

// Boutons du bas : action principale, Annuler, et Supprimer en deux clics (à droite).
function FormButtons({
  submit,
  busy,
  onCancel,
  onDelete,
  armed,
  disarm,
}: {
  submit: string;
  busy: boolean;
  onCancel?: () => void;
  onDelete?: () => void;
  armed: boolean;
  disarm: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="btn-primary min-h-[42px] px-5 max-sm:flex-auto" disabled={busy}>
        {submit}
      </button>
      {onCancel && (
        <button type="button" className="btn min-h-[42px] px-4 max-sm:flex-auto" onClick={onCancel}>
          Annuler
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          className={`ml-auto min-h-[42px] px-4 max-sm:ml-0 max-sm:flex-auto ${
            armed ? "rounded-[2px] bg-danger text-sm font-semibold text-night" : "btn-danger"
          }`}
          disabled={busy}
          onClick={onDelete}
          onBlur={disarm} // clic ailleurs : on désarme
        >
          {armed ? "Confirmer la suppression ?" : "Supprimer"}
        </button>
      )}
    </div>
  );
}

// Mécanique commune : envoi, erreur affichée dans le formulaire, suppression en deux clics.
function useFormAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      setError(null);
    } catch (e) {
      setError(errorMessage(e)); // message de validation Rust, affiché tel quel
    } finally {
      setBusy(false);
    }
  }
  function remove(action: () => Promise<void>) {
    if (!armed) {
      setArmed(true); // premier clic : on arme le bouton
      return;
    }
    setArmed(false);
    run(action);
  }
  return { busy, error, armed, disarm: () => setArmed(false), run, remove };
}

function LessonForm({
  lesson,
  defaultBookId,
  defaultTopicId,
  books,
  topics,
  counts,
  canCancel,
  focus,
  onSaved,
  onDeleted,
  onCancel,
  onShowItems,
}: {
  lesson: Lesson | null;
  defaultBookId: number | null;
  defaultTopicId: number | null;
  books: Book[];
  topics: Topic[];
  counts: string | null;
  canCancel: boolean;
  focus: boolean;
  onSaved: (id: number) => void;
  onDeleted: () => void;
  onCancel: () => void;
  onShowItems: (id: number) => void;
}) {
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [date, setDate] = useState(lesson?.date ?? todayLocal());
  const [bookId, setBookId] = useState<number | null>(lesson ? lesson.book_id : defaultBookId);
  const [topicId, setTopicId] = useState<number | null>(lesson ? lesson.topic_id : defaultTopicId);
  const [notes, setNotes] = useState(lesson?.notes ?? "");
  const form = useFormAction();
  const bookTopics = topics.filter((t) => t.book_id === bookId).sort((a, b) => b.number - a.number);

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = { book_id: bookId, topic_id: topicId, title: title.trim(), date, notes: emptyToNull(notes) };
    form.run(async () => {
      const saved = lesson ? await api.updateLesson(lesson.id, input) : await api.createLesson(input);
      onSaved(saved.id);
    });
  }

  return (
    <Sheet className="p-6">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold">{lesson ? "Modifier la leçon" : "Nouvelle leçon"}</h3>
        <Field label="Titre">
          <input className="field min-h-[42px] font-jp text-[15px]" placeholder="L12 - …" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={focus && lesson === null} />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Field label="Date du cours" className="flex-[1_1_140px]">
            <DatePicker className="min-h-[42px]" value={date} onChange={setDate} />
          </Field>
          <Field label="Manuel" className="flex-[1_1_160px]">
            <Select
              className="field min-h-[42px]"
              value={bookId ?? ""}
              onChange={(e) => {
                // Changer de manuel retire le topic : un topic appartient à un seul manuel.
                setBookId(e.target.value ? Number(e.target.value) : null);
                setTopicId(null);
              }}
            >
              <option value="">Sans manuel</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Topic">
          <Select
            className="field min-h-[42px]"
            value={topicId ?? ""}
            disabled={bookTopics.length === 0} // sans manuel, ou manuel sans topic
            onChange={(e) => setTopicId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Hors topic</option>
            {bookTopics.map((t) => (
              <option key={t.id} value={t.id}>
                Topic {t.number} · {t.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Notes (facultatif)">
          <textarea className="field resize-y text-sm" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {form.error && <p className="error">{form.error}</p>}
        <FormButtons
          submit={lesson ? "Enregistrer" : "Créer la leçon"}
          busy={form.busy}
          onCancel={canCancel ? onCancel : undefined}
          // Rust refuse de supprimer une leçon qui contient des éléments : le message s'affiche.
          onDelete={lesson ? () => form.remove(async () => { await api.deleteLesson(lesson.id); onDeleted(); }) : undefined}
          armed={form.armed}
          disarm={form.disarm}
        />
        {lesson && (
          <p className="border-t border-dashed border-line pt-3 text-[13px] text-muted">
            {counts ?? "Aucun élément"} ·{" "}
            <button type="button" className="font-medium text-copper underline-offset-2 hover:underline" onClick={() => onShowItems(lesson.id)}>
              Voir ses éléments
            </button>
          </p>
        )}
      </form>
    </Sheet>
  );
}

function TopicForm({
  topic,
  bookId,
  bookTitle,
  nextNumber,
  onDone,
  onCancel,
}: {
  topic: Topic | null;
  bookId: number;
  bookTitle: string;
  nextNumber: number; // numéro proposé pour un nouveau topic
  onDone: () => void;
  onCancel: () => void;
}) {
  const [number, setNumber] = useState(String(topic?.number ?? nextNumber));
  const [title, setTitle] = useState(topic?.title ?? "");
  const form = useFormAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    // Number("") = 0 et Number("abc") = NaN : refusés par Rust (numéro positif).
    const n = Number(number);
    const input = { number: Number.isInteger(n) ? n : 0, title: title.trim() };
    form.run(async () => {
      if (topic) await api.updateTopic(topic.id, input);
      else await api.createTopic({ book_id: bookId, ...input });
      onDone();
    });
  }

  return (
    <Sheet className="p-6">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-lg font-semibold">{topic ? "Modifier le topic" : "Nouveau topic"}</h3>
          <p className="text-[13px] text-muted">{bookTitle}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Field label="Numéro" className="w-24 flex-none">
            <input className="field min-h-[42px]" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} />
          </Field>
          <Field label="Titre" className="min-w-0 flex-[1_1_180px]">
            <input className="field min-h-[42px] font-jp text-[15px]" placeholder="わたし" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={topic === null} />
          </Field>
        </div>
        {form.error && <p className="error">{form.error}</p>}
        <FormButtons
          submit={topic ? "Enregistrer" : "Créer le topic"}
          busy={form.busy}
          onCancel={onCancel}
          // Refusé par Rust si le topic contient des leçons.
          onDelete={topic ? () => form.remove(async () => { await api.deleteTopic(topic.id); onDone(); }) : undefined}
          armed={form.armed}
          disarm={form.disarm}
        />
      </form>
    </Sheet>
  );
}

function BookForm({ book, onDone, onCancel }: { book: Book | null; onDone: () => void; onCancel: () => void }) {
  const [title, setTitle] = useState(book?.title ?? "");
  const form = useFormAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = { title: title.trim() };
    form.run(async () => {
      if (book) await api.updateBook(book.id, input);
      else await api.createBook(input);
      onDone();
    });
  }

  return (
    <Sheet className="p-6">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold">{book ? "Renommer le manuel" : "Nouveau manuel"}</h3>
        <Field label="Titre">
          <input className="field min-h-[42px]" placeholder="Marugoto A1" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        {form.error && <p className="error">{form.error}</p>}
        <FormButtons
          submit={book ? "Renommer" : "Créer le manuel"}
          busy={form.busy}
          onCancel={onCancel}
          // Refusé par Rust si le manuel contient des leçons ou des topics.
          onDelete={book ? () => form.remove(async () => { await api.deleteBook(book.id); onDone(); }) : undefined}
          armed={form.armed}
          disarm={form.disarm}
        />
      </form>
    </Sheet>
  );
}

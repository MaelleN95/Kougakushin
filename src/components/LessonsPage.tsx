// Écran des leçons : manuels et leurs topics (création, modification, suppression), puis
// leçons groupées par manuel et par topic (D62).

import { FormEvent, useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { groupLabel, groupLessons, sectionLabel, topicLabel } from "../lessonGroups";
import type { Book, Lesson, Topic } from "../types";
import { emptyToNull, todayLocal } from "../utils";
import PageHeader from "./PageHeader";
import { Loading, SkeletonList } from "./Skeleton";
import { pageKanji } from "../pages";

export default function LessonsPage() {
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false); // première lecture faite

  // Formulaire des manuels : editingBookId null = création.
  const [editingBookId, setEditingBookId] = useState<number | null>(null);
  const [bookTitle, setBookTitle] = useState("");
  const [pendingBookDeleteId, setPendingBookDeleteId] = useState<number | null>(null);

  // Formulaire des topics : editingTopicId null = création dans le manuel topicBookId.
  const [editingTopicId, setEditingTopicId] = useState<number | null>(null);
  const [topicBookId, setTopicBookId] = useState<number | null>(null);
  const [topicNumber, setTopicNumber] = useState("");
  const [topicTitle, setTopicTitle] = useState("");
  const [pendingTopicDeleteId, setPendingTopicDeleteId] = useState<number | null>(null);

  // Formulaire des leçons : editingId null = création, sinon modification de cette leçon.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [bookId, setBookId] = useState<number | null>(null); // null = sans manuel
  const [topicId, setTopicId] = useState<number | null>(null); // null = hors topic
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [notes, setNotes] = useState("");

  // Suppression en deux clics : le premier arme le bouton, le second confirme.
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  async function reload() {
    try {
      // Promise.all : les trois appels partent en même temps.
      const [b, t, l] = await Promise.all([
        api.listBooks(),
        api.listTopics(),
        api.listLessons(),
      ]);
      setBooks(b);
      setTopics(t);
      setLessons(l);
      setLoaded(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  // [] : une seule fois, à l'ouverture de l'écran.
  useEffect(() => {
    reload();
  }, []);

  // --- Manuels ---

  function resetBookForm() {
    setEditingBookId(null);
    setBookTitle("");
  }

  async function handleBookSubmit(event: FormEvent) {
    event.preventDefault();
    const input = { title: bookTitle.trim() };
    try {
      if (editingBookId === null) {
        const created = await api.createBook(input);
        // La prochaine leçon et le prochain topic iront dans ce manuel.
        chooseLessonBook(created.id);
        setTopicBookId(created.id);
      } else {
        await api.updateBook(editingBookId, input);
      }
      resetBookForm();
      setError(null);
      await reload();
    } catch (e) {
      setError(errorMessage(e)); // ex. titre vide ou déjà pris
    }
  }

  async function handleBookDelete(id: number) {
    if (pendingBookDeleteId !== id) {
      setPendingBookDeleteId(id);
      return;
    }
    setPendingBookDeleteId(null);
    try {
      await api.deleteBook(id);
      if (editingBookId === id) resetBookForm();
      if (bookId === id) chooseLessonBook(null);
      if (topicBookId === id) setTopicBookId(null);
      setError(null);
      await reload();
    } catch (e) {
      setError(errorMessage(e)); // ex. manuel qui contient des leçons ou des topics
    }
  }

  // --- Topics ---

  // Le manuel est gardé : on enchaîne les topics d'un même livre.
  function resetTopicForm() {
    setEditingTopicId(null);
    setTopicNumber("");
    setTopicTitle("");
  }

  function startTopicEdit(topic: Topic) {
    setEditingTopicId(topic.id);
    setTopicBookId(topic.book_id);
    setTopicNumber(String(topic.number));
    setTopicTitle(topic.title);
    setError(null);
  }

  async function handleTopicSubmit(event: FormEvent) {
    event.preventDefault();
    // Number("") = 0 et Number("abc") = NaN : refusés par Rust (numéro positif).
    const number = Number(topicNumber);
    const input = { number: Number.isInteger(number) ? number : 0, title: topicTitle.trim() };
    try {
      if (editingTopicId === null) {
        if (topicBookId === null) {
          setError("Choisis le manuel du topic.");
          return;
        }
        const created = await api.createTopic({ book_id: topicBookId, ...input });
        // La prochaine leçon ira dans ce topic.
        setBookId(created.book_id);
        setTopicId(created.id);
      } else {
        await api.updateTopic(editingTopicId, input);
      }
      resetTopicForm();
      setError(null);
      await reload();
    } catch (e) {
      setError(errorMessage(e)); // ex. numéro déjà pris dans ce manuel
    }
  }

  async function handleTopicDelete(id: number) {
    if (pendingTopicDeleteId !== id) {
      setPendingTopicDeleteId(id);
      return;
    }
    setPendingTopicDeleteId(null);
    try {
      await api.deleteTopic(id);
      if (editingTopicId === id) resetTopicForm();
      if (topicId === id) setTopicId(null);
      setError(null);
      await reload();
    } catch (e) {
      setError(errorMessage(e)); // ex. topic qui contient des leçons
    }
  }

  // --- Leçons ---

  // Changer de manuel retire le topic : un topic appartient à un seul manuel.
  function chooseLessonBook(id: number | null) {
    setBookId(id);
    setTopicId(null);
  }

  // Le manuel et le topic choisis sont gardés : on enchaîne les leçons d'un même topic.
  function resetForm() {
    setEditingId(null);
    setTitle("");
    setDate(todayLocal());
    setNotes("");
  }

  function startEdit(lesson: Lesson) {
    setEditingId(lesson.id);
    setBookId(lesson.book_id);
    setTopicId(lesson.topic_id);
    setTitle(lesson.title);
    setDate(lesson.date);
    setNotes(lesson.notes ?? ""); // ?? : null => ""
    setError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const input = {
      book_id: bookId,
      topic_id: topicId,
      title: title.trim(),
      date,
      notes: emptyToNull(notes),
    };
    try {
      if (editingId === null) {
        await api.createLesson(input);
      } else {
        await api.updateLesson(editingId, input);
      }
      resetForm();
      setError(null);
      await reload();
    } catch (e) {
      setError(errorMessage(e)); // message de validation Rust, affiché tel quel
    }
  }

  async function handleDelete(id: number) {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      return;
    }
    setPendingDeleteId(null);
    try {
      await api.deleteLesson(id);
      if (editingId === id) resetForm();
      setError(null);
      await reload();
    } catch (e) {
      setError(errorMessage(e)); // ex. leçon qui contient des éléments
    }
  }

  // Écran de gestion : les topics vides restent visibles (on vient peut-être de les créer).
  const groups = groupLessons(lessons, books, topics, { keepEmptyTopics: true });
  const bookTopics = (id: number | null) =>
    topics.filter((t) => t.book_id === id).sort((a, b) => a.number - b.number);

  return (
    <section className="space-y-6">
      <PageHeader kanji={pageKanji("lessons")} title="Leçons" />

      <div className="card space-y-3">
        <h3 className="font-medium">Manuels et topics</h3>
        {books.length > 0 && (
          <ul className="space-y-3">
            {books.map((book) => (
              <li key={book.id} className="space-y-1">
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">{book.title}</span>
                  <div className="flex shrink-0 gap-2">
                    <button
                      className="btn"
                      onClick={() => {
                        setEditingBookId(book.id);
                        setBookTitle(book.title);
                      }}
                    >
                      Renommer
                    </button>
                    <button className="btn-danger" onClick={() => handleBookDelete(book.id)}>
                      {pendingBookDeleteId === book.id ? "Confirmer ?" : "Supprimer"}
                    </button>
                  </div>
                </div>
                {bookTopics(book.id).map((topic) => (
                  <div key={topic.id} className="ml-6 flex items-center justify-between gap-4">
                    <span className="text-sm">{topicLabel(topic)}</span>
                    <div className="flex shrink-0 gap-2">
                      <button className="btn" onClick={() => startTopicEdit(topic)}>
                        Modifier
                      </button>
                      <button className="btn-danger" onClick={() => handleTopicDelete(topic.id)}>
                        {pendingTopicDeleteId === topic.id ? "Confirmer ?" : "Supprimer"}
                      </button>
                    </div>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={handleBookSubmit} className="flex flex-wrap gap-2">
          <input
            className="field flex-1"
            placeholder="Nouveau manuel (ex. Marugoto A1)"
            value={bookTitle}
            onChange={(e) => setBookTitle(e.target.value)}
          />
          <button type="submit" className="btn-primary">
            {editingBookId === null ? "Ajouter le manuel" : "Renommer"}
          </button>
          {editingBookId !== null && (
            <button type="button" className="btn" onClick={resetBookForm}>
              Annuler
            </button>
          )}
        </form>
        {books.length > 0 && (
          <form onSubmit={handleTopicSubmit} className="flex flex-wrap gap-2">
            <select
              className="field w-auto"
              value={topicBookId ?? ""}
              // Le manuel d'un topic existant ne change pas.
              disabled={editingTopicId !== null}
              onChange={(e) => setTopicBookId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Manuel du topic</option>
              {books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))}
            </select>
            <input
              className="field w-24"
              type="number"
              min={1}
              placeholder="N°"
              value={topicNumber}
              onChange={(e) => setTopicNumber(e.target.value)}
            />
            <input
              className="field flex-1"
              placeholder="Titre du topic (ex. わたし)"
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
            />
            <button type="submit" className="btn-primary">
              {editingTopicId === null ? "Ajouter le topic" : "Enregistrer"}
            </button>
            {editingTopicId !== null && (
              <button type="button" className="btn" onClick={resetTopicForm}>
                Annuler
              </button>
            )}
          </form>
        )}
      </div>

      <form onSubmit={handleSubmit} className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-[auto_auto_1fr_auto]">
          <select
            className="field"
            value={bookId ?? ""}
            onChange={(e) => chooseLessonBook(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Sans manuel</option>
            {books.map((book) => (
              <option key={book.id} value={book.id}>
                {book.title}
              </option>
            ))}
          </select>
          <select
            className="field"
            value={topicId ?? ""}
            // Sans manuel, ou manuel sans topic : pas de choix possible.
            disabled={bookTopics(bookId).length === 0}
            onChange={(e) => setTopicId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Hors topic</option>
            {bookTopics(bookId).map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topicLabel(topic)}
              </option>
            ))}
          </select>
          <input
            className="field"
            placeholder="Titre (ex. L5 - la famille)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <input
            className="field"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <textarea
          className="field"
          rows={2}
          placeholder="Notes (facultatif)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div className="flex gap-2">
          <button type="submit" className="btn-primary">
            {editingId === null ? "Ajouter la leçon" : "Enregistrer"}
          </button>
          {editingId !== null && (
            <button type="button" className="btn" onClick={resetForm}>
              Annuler
            </button>
          )}
        </div>
      </form>

      {error && <p className="error">{error}</p>}

      {!loaded ? (
        !error && (
          <Loading label="Chargement des leçons">
            <SkeletonList rows={3} />
          </Loading>
        )
      ) : lessons.length === 0 ? (
        <p className="text-muted">Aucune leçon pour l'instant.</p>
      ) : (
        groups.map((group) => (
          <div key={group.book?.id ?? "none"} className="space-y-3">
            <h3 className="font-medium text-muted">{groupLabel(group)}</h3>
            {group.sections.map((section) => (
              <div key={section.topic?.id ?? "none"} className="space-y-2">
                {/* Titre de section seulement si le manuel a des topics. */}
                {group.sections.some((s) => s.topic !== null) && (
                  <h4 className="ml-2 text-sm font-medium text-muted">
                    {sectionLabel(section)}
                  </h4>
                )}
                {section.lessons.length === 0 ? (
                  <p className="ml-2 text-sm text-muted">Aucune leçon dans ce topic.</p>
                ) : (
                  <ul className="space-y-2">
                    {section.lessons.map((lesson) => (
                      <li key={lesson.id} className="card flex items-start justify-between gap-4">
                        <div>
                          <p className="font-medium">{lesson.title}</p>
                          <p className="text-sm text-muted">{lesson.date}</p>
                          {lesson.notes && <p className="mt-1 text-sm">{lesson.notes}</p>}
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button className="btn" onClick={() => startEdit(lesson)}>
                            Modifier
                          </button>
                          <button className="btn-danger" onClick={() => handleDelete(lesson.id)}>
                            {pendingDeleteId === lesson.id ? "Confirmer ?" : "Supprimer"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        ))
      )}
    </section>
  );
}

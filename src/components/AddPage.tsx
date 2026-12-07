// Page d'ajout (D94) : ouverte par Ctrl N ou par le bouton de la barre latérale, depuis
// n'importe quel écran. Le formulaire et les mots ajoutés aujourd'hui dans la leçon choisie
// sont côte à côte, ou l'un sous l'autre sur un écran étroit (flex-wrap).
// Échap ou "Retour" ramène à l'écran d'où l'on vient.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { groupLessons, lessonPath } from "../lessonGroups";
import type { SessionPage } from "../pages";
import type { Book, Item, Lesson, Topic } from "../types";
import ItemForm, { type FormKind } from "./ItemForm";
import PageHeader from "./PageHeader";
import { Loading, Skeleton } from "./Skeleton";
import JpText from "./JpText";

// Sessions qui peuvent être en pause pendant l'ajout (D95).
const SESSION_NAMES: Record<SessionPage, string> = {
  review: "La révision",
  kanji: "La révision des kanji",
  translation: "La traduction",
};

type Props = {
  paused: SessionPage[];
  onResume: (page: SessionPage) => void;
  onClose: () => void; // retour à l'écran précédent
};

export default function AddPage({ paused, onResume, onClose }: Props) {
  const [lessons, setLessons] = useState<Lesson[] | null>(null); // null = pas encore lues
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  // Leçon et mode choisis dans le formulaire, gardés quand il est recréé après une modification.
  const [context, setContext] = useState<{ lessonId: number; kind: FormKind } | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [added, setAdded] = useState<Item[]>([]);
  const [pendingUndoId, setPendingUndoId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listLessons().then(setLessons).catch((e) => setError(errorMessage(e)));
    api.listBooks().then(setBooks).catch((e) => setError(errorMessage(e)));
    api.listTopics().then(setTopics).catch((e) => setError(errorMessage(e)));
  }, []);

  // Échap : retour. Écouté sur la fenêtre, pour marcher quel que soit le champ actif.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Leçon proposée : la dernière choisie (si elle existe encore), sinon la plus récente
  // (Rust renvoie les leçons de la plus récente à la plus ancienne).
  const lessonId =
    lessons?.some((l) => l.id === context?.lessonId) === true
      ? context?.lessonId
      : lessons?.[0]?.id;

  async function reloadAdded() {
    if (lessonId === undefined) return;
    try {
      setAdded(await api.listItemsAddedToday(lessonId));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    reloadAdded();
    setPendingUndoId(null);
  }, [lessonId]);

  // Annuler l'ajout = supprimer le mot (et ses cartes) ; deux clics, comme dans Éléments.
  async function undo(id: number) {
    if (pendingUndoId !== id) {
      setPendingUndoId(id);
      return;
    }
    setPendingUndoId(null);
    try {
      await api.deleteItem(id);
      if (editing?.id === id) setEditing(null);
      setError(null);
      await reloadAdded();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const header = (
    <PageHeader
      kanji="新語"
      title="Ajouter des mots"
      subtitle="Ouvert depuis n'importe quel écran avec Ctrl N"
      actions={
        <button type="button" onClick={onClose} className="btn inline-flex min-h-10 items-center gap-2.5">
          Retour <kbd className="text-[11px] font-medium opacity-75">Échap</kbd>
        </button>
      }
    />
  );

  if (lessons === null || lessonId === undefined) {
    return (
      <section className="space-y-6">
        {header}
        {error && <p className="error">{error}</p>}
        {lessons === null && !error && (
          // Forme du formulaire : types d'élément, leçon, puis la feuille et ses champs.
          <Loading label="Chargement du formulaire" className="max-w-[760px] space-y-4">
            <div className="flex gap-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-24" />
              ))}
            </div>
            <Skeleton className="h-12 w-full" />
            <div className="card space-y-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ))}
            </div>
          </Loading>
        )}
        {lessons !== null && (
          <p className="text-muted">Crée d'abord une leçon dans l'onglet "Leçons".</p>
        )}
      </section>
    );
  }

  const lessonGroups = groupLessons(lessons, books, topics);
  const lessonTitle = lessons.find((l) => l.id === lessonId)?.title ?? "";

  return (
    <section className="space-y-5">
      {header}

      {paused.map((page) => (
        <p
          key={page}
          role="status"
          className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-xs border border-l-[3px] border-line border-l-copper bg-deep px-3.5 py-2.5 text-sm"
        >
          <span>
            {SESSION_NAMES[page]} est en pause : les mots ajoutés maintenant n'entreront que dans
            la session suivante.
          </span>
          <button
            type="button"
            onClick={() => onResume(page)}
            className="font-semibold text-copper hover:underline"
          >
            Reprendre
          </button>
        </p>
      ))}

      {error && <p className="error">{error}</p>}

      <div className="flex flex-wrap items-start gap-6">
        <div className="min-w-0 max-w-[760px] flex-[2_1_420px]">
          <ItemForm
            // key change => formulaire recréé : à chaque mot modifié, puis au retour à l'ajout.
            key={editing ? `edit-${editing.id}` : "new"}
            lessonGroups={lessonGroups}
            defaultLessonId={lessonId}
            defaultKind={context?.kind}
            editing={editing}
            onCreateContextChange={(id, kind) => setContext({ lessonId: id, kind })}
            onSaved={() => {
              setEditing(null);
              reloadAdded();
            }}
            onCancel={() => setEditing(null)}
            onClose={onClose}
          />
        </div>

        <aside
          aria-labelledby="added-title"
          className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5 rounded-[3px] border border-line-soft bg-deep px-5 py-4"
        >
          <h3 id="added-title" className="text-[13px] font-semibold">
            Ajoutés dans {lessonTitle} aujourd'hui{" "}
            <span className="font-normal text-muted">({added.length})</span>
          </h3>
          {added.length === 0 ? (
            <p className="text-[13px] text-muted">
              Rien pour l'instant. Chaque mot ajouté s'affiche ici.
            </p>
          ) : (
            <ul className="flex flex-col">
              {added.map((item, index) => (
                <li
                  key={item.id}
                  className={`flex min-h-[38px] items-center justify-between gap-3 border-b border-line-soft py-1 ${
                    editing?.id === item.id ? "text-copper" : ""
                  }`}
                >
                  <AddedWord item={item} />
                  <span className="flex shrink-0 gap-3 text-[13px] font-medium text-copper">
                    <button type="button" className="hover:underline" onClick={() => setEditing(item)}>
                      Modifier
                    </button>
                    {/* Seul le dernier ajout s'annule ici ; les autres se gèrent dans Éléments. */}
                    {index === 0 && (
                      <button type="button" className="hover:underline" onClick={() => undo(item.id)}>
                        {pendingUndoId === item.id ? "Confirmer ?" : "Annuler l'ajout"}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-xs text-muted">{lessonPath(lessonGroups, lessonId)}</p>
        </aside>
      </div>
    </section>
  );
}

// Un mot de la liste : japonais (kana puis kanji) et premiers sens, ou titre de grammaire.
function AddedWord({ item }: { item: Item }) {
  const c = item.content;
  const jp =
    c.kind === "vocab" ? [c.kana, c.kanji].filter((p) => p).join(" ") : c.kind === "kanji" ? c.character : c.title;
  const fr = c.kind === "grammar" ? "" : c.meanings.join(", ");
  return (
    <span className="flex min-w-0 items-baseline gap-2.5">
      <span className="shrink-0 font-jp text-[17px]">
        <JpText text={jp} />
      </span>
      <span className="truncate text-[13px] text-muted">{fr}</span>
    </span>
  );
}

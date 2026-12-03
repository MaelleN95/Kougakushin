// Écran des éléments : filtres, formulaire rapide et liste.

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../api";
import { GRADE_ORDER, gradeText } from "../grades";
import { groupLessons } from "../lessonGroups";
import type {
  Book,
  Grade,
  Item,
  ItemFilter,
  ItemKind,
  Lesson,
  Topic,
  VerbForm,
  VerbWarning,
  WordProgress,
} from "../types";
import { ItemConjugation } from "./ConjugationTable";
import GradeBadge from "./GradeBadge";
import SkillSegments from "./SkillSegments";
import KanjiWords from "./KanjiWords";
import ItemForm, { WORD_TYPE_LABELS } from "./ItemForm";
import LessonOptions from "./LessonOptions";
import MeaningTags from "./MeaningTags";
import SelectionBar from "./SelectionBar";
import { byFragility } from "./WordProgressList";
import { isAdjectiveType } from "./AdjectiveNegativeField";
import { isVerbType } from "./VerbFields";
import PageHeader from "./PageHeader";
import { Loading, SkeletonList } from "./Skeleton";
import { pageKanji } from "../pages";

// Message affiché sous un mot signalé par Rust (list_verb_warnings).
const VERB_WARNING_LABELS = {
  type_missing: "Type de verbe à préciser ? (le mot ressemble à un verbe)",
  invalid_ending: "Type de verbe incompatible avec la terminaison : pas de conjugaison",
} as const;

type Props = {
  onAdd: () => void; // ouvre la page d'ajout (D94)
};

export default function ItemsPage({ onAdd }: Props) {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]); // D62
  const [items, setItems] = useState<Item[]>([]);
  // Premières lectures faites : avant, squelettes (et pas "aucune leçon" ou "aucun élément").
  const [lessonsLoaded, setLessonsLoaded] = useState(false);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [filter, setFilter] = useState<ItemFilter>({ active: true });
  // Élément en cours de modification ; l'ajout se fait sur sa propre page (D94).
  const [editing, setEditing] = useState<Item | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [showRomaji, setShowRomaji] = useState(true); // réglage
  const [error, setError] = useState<string | null>(null);
  // Éléments cochés ; limités aux éléments affichés, pour ne jamais agir sur un élément caché.
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  // Verbes : formes connues (réglage), mots signalés, tableau de conjugaison déplié.
  const [knownForms, setKnownForms] = useState<VerbForm[]>([]);
  const [verbWarnings, setVerbWarnings] = useState<VerbWarning[]>([]);
  const [openConjugationId, setOpenConjugationId] = useState<number | null>(null);
  // Fiche kanji dont la liste des mots est dépliée (D67 A).
  const [openKanjiId, setOpenKanjiId] = useState<number | null>(null);
  // Grades (D78 A) : calculés en Rust, relus avec la liste. Filtre et tri faits ici.
  const [progress, setProgress] = useState<Map<number, WordProgress>>(new Map());
  const [gradeFilter, setGradeFilter] = useState<Grade | "">("");
  const [fragileFirst, setFragileFirst] = useState(false);

  async function reloadItems() {
    try {
      const list = await api.listItems(filter);
      setItems(list);
      setItemsLoaded(true);
      setSelected((current) => current.filter((id) => list.some((item) => item.id === id)));
      setVerbWarnings(await api.listVerbWarnings());
      const words = await api.listWordProgress();
      setProgress(new Map(words.map((w) => [w.item_id, w])));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    api
      .listConjugationForms()
      .then((forms) => setKnownForms(forms.filter((f) => f.known).map((f) => f.form)))
      .catch((e) => setError(errorMessage(e)));
    api
      .listLessons()
      .then((list) => {
        setLessons(list);
        setLessonsLoaded(true);
      })
      .catch((e) => setError(errorMessage(e)));
    api.listBooks().then(setBooks).catch((e) => setError(errorMessage(e)));
    api.listTopics().then(setTopics).catch((e) => setError(errorMessage(e)));
    api
      .getSettings()
      .then((s) => setShowRomaji(s.show_romaji))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  // Relance la recherche à chaque changement de filtre.
  useEffect(() => {
    reloadItems();
  }, [filter]);

  // Éléments affichés : filtre par grade (la grammaire n'a pas de grade) et tri "les plus
  // fragiles d'abord" (même ordre que l'onglet Statistiques). Sinon, l'ordre de Rust.
  const shown = useMemo(() => {
    let list = items;
    if (gradeFilter !== "") list = list.filter((i) => progress.get(i.id)?.grade === gradeFilter);
    if (fragileFirst) {
      const rank = (i: Item) => progress.get(i.id);
      list = [...list].sort((a, b) => {
        const pa = rank(a);
        const pb = rank(b);
        if (!pa || !pb) return pa ? -1 : pb ? 1 : 0; // sans grade (grammaire) : à la fin
        return byFragility(pa, pb);
      });
    }
    return list;
  }, [items, progress, gradeFilter, fragileFirst]);

  // La sélection reste limitée aux éléments affichés, même quand le filtre de grade change.
  useEffect(() => {
    setSelected((current) => current.filter((id) => shown.some((item) => item.id === id)));
  }, [shown]);

  // Modifie un seul critère ; undefined = critère retiré (absent du JSON envoyé).
  function updateFilter(patch: Partial<ItemFilter>) {
    setFilter((current) => ({ ...current, ...patch }));
  }

  async function toggleActive(item: Item) {
    try {
      await api.setItemActive(item.id, !item.active);
      await reloadItems();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function toggleSelected(id: number) {
    setSelected((current) =>
      current.includes(id) ? current.filter((s) => s !== id) : [...current, id],
    );
  }

  // Lance une action groupée, affiche le nombre d'éléments traités, puis recharge la liste.
  async function runBulk(action: () => Promise<number>, done: string) {
    setBulkBusy(true);
    setBulkMessage(null);
    try {
      const count = await action();
      if (editing !== null && selected.includes(editing.id)) setEditing(null);
      setBulkMessage(`${count} élément(s) ${done}.`);
      setError(null);
      await reloadItems();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleDelete(id: number) {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      return;
    }
    setPendingDeleteId(null);
    try {
      await api.deleteItem(id);
      if (editing?.id === id) setEditing(null);
      await reloadItems();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (!lessonsLoaded) {
    return error ? (
      <p className="error">{error}</p>
    ) : (
      <section className="space-y-6">
        <PageHeader kanji={pageKanji("items")} title="Éléments" />
        <Loading label="Chargement des éléments">
          <SkeletonList />
        </Loading>
      </section>
    );
  }
  if (lessons.length === 0) {
    return <p className="text-muted">Crée d'abord une leçon dans l'onglet "Leçons".</p>;
  }

  const lessonGroups = groupLessons(lessons, books, topics);
  // Leçon affichée sous un élément, précédée de son manuel et de son topic (D62).
  const lessonTitle = (id: number) => {
    const lesson = lessons.find((l) => l.id === id);
    if (!lesson) return "?";
    const book = books.find((b) => b.id === lesson.book_id);
    const topic = topics.find((t) => t.id === lesson.topic_id);
    return [book?.title, topic && `Topic ${topic.number}`, lesson.title]
      .filter((part) => part)
      .join(" - ");
  };


  return (
    <section className="space-y-6">
      <PageHeader
        kanji={pageKanji("items")}
        title="Éléments"
        actions={
          <button type="button" onClick={onAdd} className="btn-primary inline-flex min-h-10 items-center gap-2.5">
            Ajouter un mot <kbd className="text-[11px] font-medium opacity-75">Ctrl N</kbd>
          </button>
        }
      />

      {editing && (
        <ItemForm
          // key : formulaire recréé à chaque élément modifié.
          key={`edit-${editing.id}`}
          lessonGroups={lessonGroups}
          defaultLessonId={editing.lesson_id}
          editing={editing}
          onSaved={() => {
            setEditing(null);
            reloadItems();
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      <div className="flex flex-wrap gap-3">
        <input
          className="field flex-1"
          placeholder="Rechercher..."
          value={filter.search ?? ""}
          onChange={(e) => updateFilter({ search: e.target.value || undefined })}
        />
        <select
          className="field w-auto"
          value={filter.lesson_id ?? ""}
          onChange={(e) =>
            updateFilter({ lesson_id: e.target.value ? Number(e.target.value) : undefined })
          }
        >
          <option value="">Toutes les leçons</option>
          <LessonOptions groups={lessonGroups} />
        </select>
        <select
          className="field w-auto"
          value={filter.kind ?? ""}
          onChange={(e) =>
            updateFilter({ kind: (e.target.value || undefined) as ItemKind | undefined })
          }
        >
          <option value="">Tous les types</option>
          <option value="vocab">Vocabulaire</option>
          <option value="grammar">Grammaire</option>
          <option value="kanji">Kanji</option>
        </select>
        <select
          className="field w-auto"
          value={filter.active === undefined ? "" : String(filter.active)}
          onChange={(e) =>
            updateFilter({ active: e.target.value === "" ? undefined : e.target.value === "true" })
          }
        >
          <option value="true">Actifs</option>
          <option value="false">Inactifs</option>
          <option value="">Actifs et inactifs</option>
        </select>
        <select
          className="field w-auto"
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value as Grade | "")}
        >
          <option value="">Tous les grades</option>
          {GRADE_ORDER.map((g) => (
            <option key={g} value={g}>
              {gradeText(g)}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={fragileFirst}
            onChange={(e) => setFragileFirst(e.target.checked)}
          />
          Les plus fragiles d'abord
        </label>
      </div>

      {shown.length > 0 && (
        <SelectionBar
          count={selected.length}
          visibleCount={shown.length}
          lessonGroups={lessonGroups}
          busy={bulkBusy}
          onSelectAll={() => setSelected(shown.map((item) => item.id))}
          onClear={() => setSelected([])}
          onSetActive={(active) =>
            runBulk(
              () => api.setItemsActive(selected, active),
              active ? "activé(s)" : "désactivé(s)",
            )
          }
          onMove={(lessonId) => runBulk(() => api.moveItems(selected, lessonId), "déplacé(s)")}
          onDelete={() => runBulk(() => api.deleteItems(selected), "supprimé(s)")}
        />
      )}
      {bulkMessage && <p className="text-sm text-muted">{bulkMessage}</p>}
      {error && <p className="error">{error}</p>}

      {!itemsLoaded ? (
        !error && (
          <Loading label="Chargement des éléments">
            <SkeletonList />
          </Loading>
        )
      ) : shown.length === 0 ? (
        <p className="text-muted">Aucun élément ne correspond.</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((item) => (
            <li
              key={item.id}
              // Sélectionné : bordure et fond rouges légers (couleur d'accent de l'app).
              className={`card flex items-start gap-3 ${item.active ? "" : "opacity-50"} ${
                selected.includes(item.id) ? "border-copper bg-raised ring-1 ring-copper" : ""
              }`}
            >
              <input
                type="checkbox"
                className="mt-1.5 shrink-0"
                aria-label="Sélectionner"
                checked={selected.includes(item.id)}
                onChange={() => toggleSelected(item.id)}
              />
              <div className="min-w-0 flex-1">
                <ItemGrade progress={progress.get(item.id)} />
                {/* Narrowing : dans chaque branche, TS connaît les champs disponibles. */}
                {item.content.kind === "vocab" ? (
                  <>
                    <p className="font-medium">
                      {item.content.kanji ?? item.content.kana}
                      {item.content.kanji && (
                        <span className="ml-2 text-muted">{item.content.kana}</span>
                      )}
                      {showRomaji && item.content.romaji && (
                        <span className="ml-2 text-sm text-muted">{item.content.romaji}</span>
                      )}
                    </p>
                    <div className="mt-1">
                      <MeaningTags meanings={item.content.meanings} />
                    </div>
                    {item.content.word_type && (
                      <p className="text-sm text-muted">
                        {WORD_TYPE_LABELS[item.content.word_type]}
                      </p>
                    )}
                    {verbWarnings
                      .filter((w) => w.item_id === item.id)
                      .map((w) => (
                        <p key={w.issue} className="text-sm text-warn">
                          {VERB_WARNING_LABELS[w.issue]}
                        </p>
                      ))}
                    {(isVerbType(item.content.word_type) ||
                      isAdjectiveType(item.content.word_type)) && (
                      <div className="mt-1">
                        <button
                          className="text-sm text-copper underline"
                          onClick={() =>
                            setOpenConjugationId(openConjugationId === item.id ? null : item.id)
                          }
                        >
                          {isAdjectiveType(item.content.word_type)
                            ? openConjugationId === item.id
                              ? "Masquer la forme négative"
                              : "Forme négative"
                            : openConjugationId === item.id
                              ? "Masquer la conjugaison"
                              : "Conjugaison"}
                        </button>
                        {openConjugationId === item.id && (
                          <ItemConjugation
                            // Verbe modifié (kana, type...) : tableau rechargé.
                            key={item.updated_at}
                            itemId={item.id}
                            // Adjectif : sa forme négative n'a pas d'interrupteur "connue".
                            known={isVerbType(item.content.word_type) ? knownForms : undefined}
                          />
                        )}
                      </div>
                    )}
                  </>
                ) : item.content.kind === "kanji" ? (
                  <>
                    <p className="text-3xl">{item.content.character}</p>
                    <div className="mt-1">
                      <MeaningTags meanings={item.content.meanings} />
                    </div>
                    {item.content.on_readings && (
                      <p className="text-sm">
                        <span className="text-muted">On : </span>
                        {item.content.on_readings}
                      </p>
                    )}
                    {item.content.kun_readings && (
                      <p className="text-sm">
                        <span className="text-muted">Kun : </span>
                        {item.content.kun_readings}
                      </p>
                    )}
                    <div className="mt-1">
                      <button
                        className="text-sm text-copper underline"
                        onClick={() =>
                          setOpenKanjiId(openKanjiId === item.id ? null : item.id)
                        }
                      >
                        {openKanjiId === item.id ? "Masquer les mots" : "Mots qui l'utilisent"}
                      </button>
                      {openKanjiId === item.id && (
                        <div className="mt-1">
                          <KanjiWords character={item.content.character} />
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="font-medium">{item.content.title}</p>
                    <p className="whitespace-pre-line">{item.content.explanation}</p>
                  </>
                )}
                {item.example_jp && (
                  <p className="mt-1 text-sm">
                    {item.example_jp}
                    {item.example_fr && <span className="text-muted"> - {item.example_fr}</span>}
                  </p>
                )}
                <p className="mt-1 text-xs text-muted">{lessonTitle(item.lesson_id)}</p>
              </div>
              <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                <button className="btn" onClick={() => setEditing(item)}>
                  Modifier
                </button>
                <button className="btn" onClick={() => toggleActive(item)}>
                  {item.active ? "Désactiver" : "Activer"}
                </button>
                <button className="btn-danger" onClick={() => handleDelete(item.id)}>
                  {pendingDeleteId === item.id ? "Confirmer ?" : "Supprimer"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Grade d'un élément et ses trois compétences (D112 A) ; rien s'il n'a pas de grade.
function ItemGrade({ progress }: { progress: WordProgress | undefined }) {
  if (!progress?.grade) return null;
  return (
    <span className="float-right ml-2 flex flex-col items-end gap-1">
      <GradeBadge grade={progress.grade} />
      <SkillSegments skills={progress.skills} />
    </span>
  );
}

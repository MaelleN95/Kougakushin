// Écran des éléments, au thème Nuit japonaise (maquette "Éléments") : recherche et filtres en
// haut, liste regroupée par leçon à gauche, détail de l'élément choisi à droite (D116 A : le
// détail des mots, compétences et cartes, vit ici et non plus dans Statistiques).
// Clavier : Ctrl F place le curseur dans la recherche.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorMessage } from "../api";
import { GRADES, GRADE_ORDER, byFragility } from "../grades";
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
import ItemDetail from "./ItemDetail";
import ItemForm, { WORD_TYPE_LABELS } from "./ItemForm";
import LessonOptions from "./LessonOptions";
import SelectionBar from "./SelectionBar";
import SkillSegments from "./SkillSegments";
import GradeName from "./GradeName";
import UiText from "./UiText";
import PageHeader from "./PageHeader";
import Sheet from "./Sheet";
import { Loading, SkeletonList } from "./Skeleton";
import { pageKanji } from "../pages";
import { WIDE_QUERY, useMediaQuery } from "../useMediaQuery";
import { shortDate } from "../utils";
import Select from "./Select";
import JpText from "./JpText";

type Props = {
  onAdd: () => void; // ouvre la page d'ajout (D94)
  // Filtre de départ, quand on arrive d'un autre écran ("Voir ses éléments" dans Leçons,
  // points de grammaire dans Grammaire).
  initialFilter?: ItemFilter;
};

// Tri de la liste : par leçon (regroupée, la plus récente d'abord), ou à plat.
type Sort = "lesson" | "fragile" | "kana";

const KINDS: { id: ItemKind | undefined; label: string }[] = [
  { id: undefined, label: "Tout" },
  { id: "vocab", label: "Mots" },
  { id: "kanji", label: "Kanji" },
  { id: "grammar", label: "Grammaire" },
];

// Texte principal, texte secondaire, sens et type d'une ligne de la liste.
function rowParts(item: Item) {
  const c = item.content;
  switch (c.kind) {
    case "vocab":
      return {
        main: c.kana,
        sub: c.kanji,
        meaning: c.meanings.join(", "),
        type: c.word_type ? WORD_TYPE_LABELS[c.word_type] : "Mot",
      };
    case "kanji":
      return { main: c.character, sub: null, meaning: c.meanings.join(", "), type: "Kanji" };
    case "grammar":
      return { main: c.title, sub: null, meaning: c.explanation, type: "Grammaire" };
  }
}

// Clé de l'ordre des kana : kana du mot, caractère du kanji, titre du point de grammaire.
function kanaKey(item: Item): string {
  const c = item.content;
  return c.kind === "vocab" ? c.kana : c.kind === "kanji" ? c.character : c.title;
}

// Colonnes d'une ligne selon le type affiché : la colonne "type" ne sert que s'il y a des mots
// (type de mot) ou plusieurs types mélangés ; la grammaire n'a pas de grade (D49).
// Classes écrites en entier : Tailwind ne repère pas les classes assemblées.
const ROW_GRID = {
  full: "grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_110px_150px]",
  gradeOnly: "grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_150px]",
  bare: "grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
};

// "種 3 · 葉 12" : effectifs par grade d'une liste d'éléments (kanji avec furigana et survol).
function gradeSummary(items: Item[], progress: Map<number, WordProgress>): ReactNode {
  const counts = GRADE_ORDER.map((g) => ({ g, n: items.filter((i) => progress.get(i.id)?.grade === g).length })).filter(
    (c) => c.n > 0,
  );
  return counts.map(({ g, n }, i) => (
    <span key={g}>
      {i > 0 && " · "}
      <UiText text={GRADES[g].kanji} /> {n}
    </span>
  ));
}

export default function ItemsPage({ onAdd, initialFilter }: Props) {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]); // D62
  const [items, setItems] = useState<Item[]>([]);
  // Premières lectures faites : avant, squelettes (et pas "aucune leçon" ou "aucun élément").
  const [lessonsLoaded, setLessonsLoaded] = useState(false);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [filter, setFilter] = useState<ItemFilter>(initialFilter ?? { active: true });
  // Élément en cours de modification ; l'ajout se fait sur sa propre page (D94).
  const [editing, setEditing] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Élément affiché dans le panneau de détail.
  const [openId, setOpenId] = useState<number | null>(null);
  // Fiche kanji ouverte depuis la section "Kanji" d'un mot (from) : affichée à la place du
  // détail de ce mot, avec un retour. Elle peut être hors de la liste filtrée.
  const [kanjiView, setKanjiView] = useState<{ from: number; item: Item } | null>(null);
  // Éléments cochés ; limités aux éléments affichés, pour ne jamais agir sur un élément caché.
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  // Verbes : formes connues (réglage) et mots signalés par Rust.
  const [knownForms, setKnownForms] = useState<VerbForm[]>([]);
  const [verbWarnings, setVerbWarnings] = useState<VerbWarning[]>([]);
  // Grades (D78 A) : calculés en Rust, relus avec la liste. Filtre et tri faits ici.
  const [progress, setProgress] = useState<Map<number, WordProgress>>(new Map());
  const [grammarCount, setGrammarCount] = useState(0); // points de grammaire actifs (en-tête)
  const [gradeFilter, setGradeFilter] = useState<Grade | "">("");
  const [sort, setSort] = useState<Sort>("lesson");
  // Leçons repliées (seulement leur en-tête affiché).
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const wide = useMediaQuery(WIDE_QUERY);
  const search = useRef<HTMLInputElement>(null);

  async function reloadItems() {
    try {
      const list = await api.listItems(filter);
      setItems(list);
      setItemsLoaded(true);
      setSelected((current) => current.filter((id) => list.some((item) => item.id === id)));
      setVerbWarnings(await api.listVerbWarnings());
      const words = await api.listWordProgress();
      setProgress(new Map(words.map((w) => [w.item_id, w])));
      const grammar = await api.listItems({ kind: "grammar", active: true });
      setGrammarCount(grammar.length);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    api
      .listKnownForms()
      .then(setKnownForms)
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
  }, []);

  // Relance la recherche à chaque changement de filtre.
  useEffect(() => {
    reloadItems();
  }, [filter]);

  // Ctrl F : curseur dans la recherche (au lieu de la recherche du navigateur intégré).
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Éléments affichés : filtre par grade (la grammaire n'a pas de grade), puis tri.
  const shown = useMemo(() => {
    let list = items;
    if (gradeFilter !== "") list = list.filter((i) => progress.get(i.id)?.grade === gradeFilter);
    if (sort === "fragile") {
      list = [...list].sort((a, b) => {
        const pa = progress.get(a.id);
        const pb = progress.get(b.id);
        if (!pa || !pb) return pa ? -1 : pb ? 1 : 0; // sans grade (grammaire) : à la fin
        return byFragility(pa, pb);
      });
    } else if (sort === "kana") {
      list = [...list].sort((a, b) => kanaKey(a).localeCompare(kanaKey(b), "ja"));
    }
    return list;
  }, [items, progress, gradeFilter, sort]);

  // La sélection reste limitée aux éléments affichés, même quand le filtre de grade change.
  useEffect(() => {
    setSelected((current) => current.filter((id) => shown.some((item) => item.id === id)));
  }, [shown]);

  // Modifie un seul critère ; undefined = critère retiré (absent du JSON envoyé).
  function updateFilter(patch: Partial<ItemFilter>) {
    setFilter((current) => ({ ...current, ...patch }));
  }

  // Grammaire : pas de grade, donc ni filtre de grade ni tri "les plus fragiles d'abord".
  function chooseKind(kind: ItemKind | undefined) {
    updateFilter({ kind });
    if (kind === "grammar") {
      setGradeFilter("");
      if (sort === "fragile") setSort("lesson");
    }
  }

  function toggleCollapsed(lessonId: number) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(lessonId)) next.delete(lessonId);
      else next.add(lessonId);
      return next;
    });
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
    try {
      await api.deleteItem(id);
      if (editing?.id === id) setEditing(null);
      setOpenId(null);
      await reloadItems();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const header = (subtitle?: string) => (
    <PageHeader
      kanji={pageKanji("items")}
      title="Éléments"
      subtitle={subtitle}
      actions={
        <button
          type="button"
          onClick={onAdd}
          className="btn-primary inline-flex min-h-11 items-center gap-2.5 px-4 text-[15px]"
        >
          <span aria-hidden="true">+</span> Ajouter un mot{" "}
          <kbd className="text-[11px] font-medium opacity-75">Ctrl N</kbd>
        </button>
      }
    />
  );

  if (!lessonsLoaded) {
    return error ? (
      <p className="error">{error}</p>
    ) : (
      <section className="space-y-6">
        {header()}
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
  // Leçon d'un élément, précédée de son manuel et de son topic (D62).
  const lessonLabel = (id: number) => {
    const lesson = lessons.find((l) => l.id === id);
    if (!lesson) return "?";
    const book = books.find((b) => b.id === lesson.book_id);
    const topic = topics.find((t) => t.id === lesson.topic_id);
    return [book?.title, topic && `Topic ${topic.number}`, lesson.title]
      .filter((part) => part)
      .join(" - ");
  };

  // En-tête : "330 mots · 19 kanji · 14 points de grammaire actifs".
  const active = [...progress.values()].filter((w) => w.active);
  const words = active.filter((w) => w.kind === "vocab").length;
  const kanji = active.filter((w) => w.kind === "kanji").length;
  const subtitle = `${words} mots · ${kanji} kanji · ${grammarCount} points de grammaire actifs`;

  // Par leçon : les plus récentes d'abord (date du cours, puis ordre de création).
  const groups =
    sort === "lesson"
      ? [...lessons]
          .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
          .map((lesson) => ({ lesson, rows: shown.filter((i) => i.lesson_id === lesson.id) }))
          .filter((g) => g.rows.length > 0)
      : null;

  const opened = shown.find((i) => i.id === openId) ?? null;

  // Autre élément ouvert (ou détail refermé) : la fiche kanji ouverte depuis un mot se referme.
  if (kanjiView !== null && kanjiView.from !== openId) setKanjiView(null);

  // Fiche kanji ouverte depuis un mot : mêmes actions qu'ailleurs, puis relecture de la fiche
  // (son statut actif) et de la liste.
  async function toggleKanjiActive(kanji: Item, from: number) {
    try {
      const updated = await api.setItemActive(kanji.id, !kanji.active);
      setKanjiView({ from, item: updated });
      await reloadItems();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function deleteKanji(kanji: Item) {
    try {
      await api.deleteItem(kanji.id);
      if (editing?.id === kanji.id) setEditing(null);
      setKanjiView(null);
      await reloadItems();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const isGrammar = filter.kind === "grammar";
  const showType = filter.kind === undefined || filter.kind === "vocab";
  const grid = isGrammar ? ROW_GRID.bare : showType ? ROW_GRID.full : ROW_GRID.gradeOnly;

  const detail = (item: Item) => {
    if (kanjiView !== null && kanjiView.from === item.id) {
      const kanji = kanjiView.item;
      return (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="self-start text-sm text-copper underline"
            onClick={() => setKanjiView(null)}
          >
            ← Retour à {item.content.kind === "vocab" ? item.content.kana : "l'élément"}
          </button>
          <ItemDetail
            item={kanji}
            progress={progress.get(kanji.id)}
            lessonLabel={lessonLabel(kanji.lesson_id)}
            warnings={[]}
            knownForms={knownForms}
            onEdit={() => setEditing(kanji)}
            onToggleActive={() => toggleKanjiActive(kanji, item.id)}
            onDelete={() => deleteKanji(kanji)}
          />
        </div>
      );
    }
    return (
      <ItemDetail
        item={item}
        progress={progress.get(item.id)}
        lessonLabel={lessonLabel(item.lesson_id)}
        warnings={verbWarnings.filter((w) => w.item_id === item.id)}
        knownForms={knownForms}
        onEdit={() => setEditing(item)}
        onToggleActive={() => toggleActive(item)}
        onDelete={() => handleDelete(item.id)}
        onOpenKanji={(kanji) => setKanjiView({ from: item.id, item: kanji })}
      />
    );
  };

  const row = (item: Item) => {
    const parts = rowParts(item);
    const p = progress.get(item.id);
    const isOpen = item.id === openId;
    return (
      <li key={item.id} className="border-b border-line-soft">
        <div
          className={`flex items-center gap-1 pl-2 ${isOpen ? "bg-sheet" : ""} ${
            item.active ? "" : "opacity-50"
          }`}
        >
          <input
            type="checkbox"
            aria-label={`Sélectionner ${parts.main}`}
            checked={selected.includes(item.id)}
            onChange={() => toggleSelected(item.id)}
          />
          <button
            type="button"
            aria-pressed={isOpen}
            onClick={() => setOpenId(isOpen ? null : item.id)}
            className={`grid min-h-[52px] min-w-0 flex-1 items-center gap-3 px-2 text-left text-sm ${grid}`}
          >
            <span className="flex min-w-0 items-baseline gap-2">
              <span
                className={`truncate ${item.content.kind === "grammar" ? "font-medium" : "font-jp text-[19px]"}`}
              >
                <JpText text={parts.main} />
              </span>
              {parts.sub && (
                <span className="truncate font-jp text-[15px] text-muted">
                  <JpText text={parts.sub} />
                </span>
              )}
            </span>
            <span className="truncate">{parts.meaning}</span>
            {showType && <span className="hidden text-xs text-muted md:block">{parts.type}</span>}
            {!isGrammar && (
              <span className="flex items-center gap-2 whitespace-nowrap text-[13px]">
                {p?.grade && (
                  <>
                    <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 ${GRADES[p.grade].bar}`} />
                    <GradeName grade={p.grade} />
                    <SkillSegments skills={p.skills} conjugation={p.conjugation} />
                  </>
                )}
              </span>
            )}
          </button>
        </div>
        {/* Petit écran : le détail s'ouvre juste sous la ligne. */}
        {isOpen && !wide && <div className="pb-4 pt-2">{detail(item)}</div>}
      </li>
    );
  };

  return (
    <section className="space-y-5">
      {header(subtitle)}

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
            // Fiche kanji modifiée depuis un mot : relue, pour afficher ses nouveaux sens.
            if (kanjiView !== null && kanjiView.item.id === editing.id) {
              const { from, item } = kanjiView;
              api
                .listItems({ kind: "kanji" })
                .then((list) => {
                  const fresh = list.find((k) => k.id === item.id);
                  setKanjiView(fresh ? { from, item: fresh } : null);
                })
                .catch((e) => setError(errorMessage(e)));
            }
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      {/* Recherche et type sur une ligne (le type passe dessous si la place manque), puis
          leçon et tri toujours sous la recherche : rien ne bouge d'un écran à l'autre.
          Chaque ligne prend toute la largeur. Astuce flex : sur une même ligne, la recherche
          (facteur 999) prend presque toute la place libre ; seul sur sa ligne, le groupe de
          type s'étire à son tour, et ses boutons se partagent la largeur. */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex min-h-[42px] flex-[999_1_320px] items-center gap-2.5 rounded-[2px] border border-line bg-deep px-3 focus-within:border-copper">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" className="shrink-0 text-muted">
              <circle cx="7" cy="7" r="5" />
              <line x1="11" y1="11" x2="15" y2="15" />
            </svg>
            <span className="sr-only">Rechercher</span>
            <input
              ref={search}
              type="search"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
              placeholder="Kana, kanji, romaji ou sens"
              value={filter.search ?? ""}
              onChange={(e) => updateFilter({ search: e.target.value || undefined })}
            />
            {/* Croix maison (la croix native est masquée dans App.css) ; rend le focus au champ. */}
            {filter.search && (
              <button
                type="button"
                aria-label="Effacer la recherche"
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted hover:bg-raised hover:text-ink"
                onClick={() => {
                  updateFilter({ search: undefined });
                  search.current?.focus();
                }}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <path d="M1 1l8 8M9 1l-8 8" />
                </svg>
              </button>
            )}
            <kbd className="text-[11px] font-medium text-muted">Ctrl F</kbd>
          </label>
          <div role="group" aria-label="Type" className="flex flex-[1_1_auto] rounded-[2px] border border-line">
            {KINDS.map((k) => {
              const on = filter.kind === k.id;
              return (
                <button
                  key={k.label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => chooseKind(k.id)}
                  className={`min-h-10 flex-1 px-3 text-[13px] font-medium ${
                    on ? "bg-ink text-night" : "text-muted hover:text-ink"
                  }`}
                >
                  {k.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex min-h-[42px] flex-[1_1_220px] items-center gap-2 rounded-[2px] border border-line px-3 text-sm">
            Leçon
            <Select
              className="min-w-0 flex-1 bg-transparent font-semibold text-ink outline-none"
              value={filter.lesson_id ?? ""}
              onChange={(e) =>
                updateFilter({ lesson_id: e.target.value ? Number(e.target.value) : undefined })
              }
            >
              <option value="">Toutes</option>
              <LessonOptions groups={lessonGroups} />
            </Select>
          </label>
          <label className="flex min-h-[42px] flex-[1_1_220px] items-center gap-2 rounded-[2px] border border-line px-3 text-sm">
            Tri
            <Select
              className="min-w-0 flex-1 bg-transparent font-semibold text-ink outline-none"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
            >
              <option value="lesson">Leçon la plus récente</option>
              {!isGrammar && <option value="fragile">Les plus fragiles d'abord</option>}
              <option value="kana">Ordre des kana</option>
            </Select>
          </label>
          {/* État : actifs (par défaut), inactifs seuls, ou les deux. Côté Rust, le filtre
              active vaut true, false ou rien (NULL : pas de condition). */}
          <label className="flex min-h-[42px] flex-[1_1_180px] items-center gap-2 rounded-[2px] border border-line px-3 text-sm">
            État
            <Select
              className="min-w-0 flex-1 bg-transparent font-semibold text-ink outline-none"
              value={filter.active === undefined ? "all" : filter.active ? "active" : "inactive"}
              onChange={(e) =>
                updateFilter({ active: e.target.value === "all" ? undefined : e.target.value === "active" })
              }
            >
              <option value="active">Actifs</option>
              <option value="inactive">Inactifs</option>
              <option value="all">Tous</option>
            </Select>
          </label>
        </div>
      </div>

      {/* Grades : barre segmentée sur toute la largeur, une case par grade avec son effectif
          dans la liste en cours (le sens du grade est au survol, ou écrit si le survol est
          coupé : GradeName). Dessous, à droite : repli et sélection. */}
      <div className="flex flex-col gap-2.5">
        {!isGrammar && (
          <div role="group" aria-label="Filtrer par grade" className="grid grid-cols-6 gap-1.5 max-sm:grid-cols-3">
            {[null, ...GRADE_ORDER].map((g) => {
              const on = (g ?? "") === gradeFilter;
              const count = g === null ? items.length : items.filter((i) => progress.get(i.id)?.grade === g).length;
              return (
                <button
                  key={g ?? "all"}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${g === null ? "Tous les grades" : GRADES[g].label} : ${count}`}
                  onClick={() => setGradeFilter(g ?? "")}
                  className={`relative flex min-h-14 items-center justify-center gap-2 overflow-hidden rounded-[2px] border px-2 pt-1 text-sm font-medium ${
                    on ? "border-copper bg-sheet text-ink" : "border-line hover:bg-raised"
                  } ${count === 0 && !on ? "text-muted opacity-60" : ""}`}
                >
                  {/* Liseré de la couleur du grade ; "Tous" : les cinq couleurs. */}
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 flex h-1">
                    {(g === null ? GRADE_ORDER : [g]).map((c) => (
                      <span key={c} className={`flex-1 ${GRADES[c].bar}`} />
                    ))}
                  </span>
                  <span aria-hidden="true" className="font-jp text-base">
                    {g === null ? <span className="font-sans text-sm">Tous</span> : <GradeName grade={g} />}
                  </span>
                  <span aria-hidden="true" className="text-[13px] tabular-nums text-muted">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2 text-[13px] text-muted">
          {groups && (
            <button
              type="button"
              className="hover:text-ink"
              onClick={() =>
                setCollapsed(
                  collapsed.size === groups.length
                    ? new Set()
                    : new Set(groups.map((g) => g.lesson.id)),
                )
              }
            >
              {collapsed.size === groups.length ? "Tout déplier" : "Tout replier"}
            </button>
          )}
          {shown.length > 0 && selected.length < shown.length && (
            <button type="button" className="hover:text-ink" onClick={() => setSelected(shown.map((i) => i.id))}>
              Tout sélectionner ({shown.length})
            </button>
          )}
        </div>
      </div>

      {selected.length > 0 && (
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
              active ? "maintenant actif(s)" : "maintenant inactif(s)",
            )
          }
          onMove={(lessonId) => runBulk(() => api.moveItems(selected, lessonId), "déplacé(s)")}
          onDelete={() => runBulk(() => api.deleteItems(selected), "supprimé(s)")}
        />
      )}
      {bulkMessage && <p className="text-sm text-muted">{bulkMessage}</p>}
      {error && <p className="error">{error}</p>}

      <div className={`flex items-start gap-5 ${wide ? "" : "flex-col"}`}>
        <section aria-label="Liste des éléments" className="flex w-full min-w-0 flex-[3_1_520px] flex-col gap-5">
          {!itemsLoaded ? (
            !error && (
              <Loading label="Chargement des éléments">
                <SkeletonList />
              </Loading>
            )
          ) : shown.length === 0 ? (
            <p className="text-muted">Aucun élément ne correspond.</p>
          ) : groups ? (
            groups.map(({ lesson, rows }) => {
              const folded = collapsed.has(lesson.id);
              return (
                <div key={lesson.id} className="flex flex-col">
                  <h3>
                    <button
                      type="button"
                      aria-expanded={!folded}
                      onClick={() => toggleCollapsed(lesson.id)}
                      className="flex w-full items-baseline justify-between gap-3 border-b border-line px-1 pb-2 text-left hover:text-copper"
                    >
                      <span className="text-sm font-semibold">
                        <span
                          aria-hidden="true"
                          className={`mr-2 inline-block text-xs text-muted transition-transform ${folded ? "-rotate-90" : ""}`}
                        >
                          ▼
                        </span>
                        {lessonLabel(lesson.id)}{" "}
                        <span className="font-normal text-muted">
                          · {rows.length} élément(s) · {shortDate(lesson.date)}
                        </span>
                      </span>
                      {!isGrammar && (
                        <span className="text-xs text-muted">{gradeSummary(rows, progress)}</span>
                      )}
                    </button>
                  </h3>
                  {!folded && <ul>{rows.map(row)}</ul>}
                </div>
              );
            })
          ) : (
            <ul className="border-t border-line">{shown.map(row)}</ul>
          )}
        </section>

        {/* Grand écran : panneau à droite, qui reste visible pendant le défilement. */}
        {wide && (
          <aside aria-label="Détail de l'élément" className="side-panel flex-[1_1_300px]">
            {opened ? (
              detail(opened)
            ) : (
              <Sheet className="p-6 text-sm text-muted">
                Choisis un élément dans la liste pour voir son détail : ses compétences, ce qui lui
                manque pour le grade suivant et ses cartes.
              </Sheet>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}

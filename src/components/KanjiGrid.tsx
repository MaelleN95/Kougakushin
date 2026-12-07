// Écran d'accueil de l'onglet Kanji (D70 B), maquette Nuit japonaise : en-tête avec le compte
// des kanji et le lancement de la session (D119 A), grille d'un carré par fiche avec son grade
// (D120 A), fiche détaillée du kanji choisi (D122 A).
// Grille unique, rangée par leçon puis par ordre de saisie (D121 A, ordre donné par Rust).
// Le grade vient de list_word_progress (calcul en Rust, D77 A) : ici, seulement l'affichage.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { api, errorMessage } from "../api";
import { GRADES, gradeText } from "../grades";
import { lessonPath, type LessonGroup } from "../lessonGroups";
import type { Grade, KanjiProgress, KanjiStatus } from "../types";
import { WIDE_QUERY, useMediaQuery } from "../useMediaQuery";
import { GradeChip } from "./GradeChanges";
import KanjiWords from "./KanjiWords";
import PageHeader from "./PageHeader";
import Sheet from "./Sheet";
import UiText from "./UiText";
import { Loading, Skeleton } from "./Skeleton";
import JpText from "./JpText";

// Où en sont les cartes du kanji, en clair (Record : tsc exige un texte par état).
const STATUS_TEXT: Record<KanjiStatus, string> = {
  new: "jamais révisé",
  due: "à revoir maintenant",
  learning: "révisé, pas encore dû",
};

type Props = {
  headerKanji: string;
  title: string;
  actions: ReactNode; // choix de la leçon et bouton "Réviser les kanji" (D119 A)
  lessonGroups: LessonGroup[]; // pour écrire la leçon de chaque kanji
};

export default function KanjiGrid({ headerKanji, title, actions, lessonGroups }: Props) {
  const [kanji, setKanji] = useState<KanjiProgress[] | null>(null);
  const [grades, setGrades] = useState<Map<number, Grade | null>>(new Map());
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  // Nombre de colonnes de la grille, lu sur le rendu : sur écran étroit, la fiche s'insère
  // juste après la rangée du kanji choisi.
  const grid = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);

  useEffect(() => {
    api
      .listKanjiProgress()
      .then(setKanji)
      .catch((e) => setError(errorMessage(e)));
    api
      .listWordProgress()
      .then((words) =>
        setGrades(new Map(words.filter((w) => w.kind === "kanji").map((w) => [w.item_id, w.grade]))),
      )
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const measure = () =>
      setColumns(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [kanji !== null && kanji.length > 0]);

  const activeCount = kanji?.filter((k) => k.active).length ?? 0;
  const dueCount = kanji?.filter((k) => k.active && k.status === "due").length ?? 0;
  const subtitle =
    kanji === null
      ? undefined
      : `${activeCount} kanji actif${activeCount > 1 ? "s" : ""} · ${
          dueCount === 0 ? "rien à réviser" : `${dueCount} à réviser`
        }`;
  const header = <PageHeader kanji={headerKanji} title={title} subtitle={subtitle} actions={actions} />;

  if (error) {
    return (
      <>
        {header}
        <p className="error">{error}</p>
      </>
    );
  }
  if (kanji === null) {
    // Forme de la grille : des carrés vides.
    return (
      <>
        {header}
        <Loading label="Chargement des kanji" className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-2.5">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </Loading>
      </>
    );
  }
  if (kanji.length === 0) {
    return (
      <>
        {header}
        <p className="text-muted">Aucune fiche kanji : ajoute-en dans l'onglet Éléments (type "Kanji").</p>
      </>
    );
  }

  // Grand écran : la fiche n'est jamais vide, le premier kanji est choisi d'office.
  const selected = kanji.find((k) => k.id === selectedId) ?? (wide ? kanji[0] : null);
  const pick = (id: number) => setSelectedId(!wide && selected?.id === id ? null : id);
  const detail = (k: KanjiProgress) => (
    <KanjiDetail
      kanji={k}
      grade={grades.get(k.id) ?? null}
      lesson={lessonPath(lessonGroups, k.lesson_id) ?? "Leçon inconnue"}
    />
  );
  // Écran étroit : indice du dernier carré de la rangée du kanji choisi.
  const selectedIndex = selected ? kanji.indexOf(selected) : -1;
  const rowEnd =
    selectedIndex < 0 ? -1 : Math.min(kanji.length - 1, (Math.floor(selectedIndex / columns) + 1) * columns - 1);

  return (
    <>
      {header}
      <div className={`flex items-start gap-6 ${wide ? "" : "flex-col"}`}>
        <section aria-label="Grille des kanji" className={`flex w-full min-w-0 flex-col gap-3 ${wide ? "flex-[2_1_420px]" : ""}`}>
          <div ref={grid} className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-2.5">
            {kanji.map((k, i) => {
              const grade = grades.get(k.id) ?? null;
              const isSelected = selected?.id === k.id;
              return (
                <KanjiTile key={k.id} kanji={k} grade={grade} selected={isSelected} onPick={() => pick(k.id)}>
                  {!wide && i === rowEnd && selected && (
                    <div className="col-span-full py-1">{detail(selected)}</div>
                  )}
                </KanjiTile>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-copper" />À revoir maintenant
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-3 border border-line bg-raised opacity-60" />
              Estompé : désactivé (leçon pas encore vue)
            </span>
          </div>
        </section>
        {wide && selected && (
          <aside aria-label="Fiche du kanji" className="sticky top-6 min-w-0 flex-[1_1_300px]">
            {detail(selected)}
          </aside>
        )}
      </div>
    </>
  );
}

// Un carré de la grille, suivi éventuellement de la fiche (écran étroit, fin de rangée).
function KanjiTile({
  kanji: k,
  grade,
  selected,
  onPick,
  children,
}: {
  kanji: KanjiProgress;
  grade: Grade | null;
  selected: boolean;
  onPick: () => void;
  children?: ReactNode;
}) {
  const due = k.active && k.status === "due";
  const description = [
    k.character,
    k.meanings.join(", "),
    k.active ? (grade ? `grade ${gradeText(grade)}` : null) : "désactivé",
    due ? "à revoir maintenant" : null,
  ]
    .filter((part) => part)
    .join(", ");
  return (
    <>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={description}
        data-tip={description}
        onClick={onPick}
        className={`relative flex aspect-square flex-col items-center justify-center gap-1.5 border-2 transition-colors ${
          selected ? "border-copper bg-line" : "border-transparent bg-raised hover:border-line"
        } ${k.active ? "" : "opacity-45"}`}
      >
        {due && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-copper" />}
        <span className="font-jp text-[34px] leading-none">
          <JpText text={k.character} />
        </span>
        {/* Hauteur réservée même sans grade : toutes les cases restent alignées. */}
        <span aria-hidden="true" className={`h-4 font-jp text-xs leading-4 ${grade && k.active ? GRADES[grade].text : ""}`}>
          {grade && k.active ? <UiText text={GRADES[grade].kanji} /> : ""}
        </span>
      </button>
      {children}
    </>
  );
}

// Fiche d'un kanji : le caractère en grand, ses sens, son grade, ses lectures, puis les mots
// de la base qui l'utilisent.
function KanjiDetail({ kanji: k, grade, lesson }: { kanji: KanjiProgress; grade: Grade | null; lesson: string }) {
  return (
    <Sheet className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-5">
        <span className="font-jp text-[80px] leading-none">
          <JpText text={k.character} />
        </span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[22px] font-semibold leading-tight">{k.meanings.join(", ")}</span>
          {grade && k.active && <GradeChip grade={grade} />}
        </div>
      </div>
      <p className="text-[13px] text-muted">
        {[lesson, k.active ? STATUS_TEXT[k.status] : "désactivé (leçon pas encore vue)"].join(" · ")}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-sm text-muted">On</dt>
        <dd className="font-jp text-lg">{k.on_readings || "-"}</dd>
        <dt className="text-sm text-muted">Kun</dt>
        <dd className="font-jp text-lg">{k.kun_readings || "-"}</dd>
      </dl>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] text-muted">Mots qui l'utilisent</span>
        <KanjiWords character={k.character} rows />
      </div>
    </Sheet>
  );
}

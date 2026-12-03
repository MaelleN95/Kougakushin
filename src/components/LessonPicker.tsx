// Cases à cocher des leçons, groupées par manuel puis par topic (Traduction, Conversation).
// La case d'un manuel (D30) ou d'un topic (D62) coche ou décoche toutes ses leçons d'un coup.

import {
  groupLabel,
  groupLessonList,
  sectionLabel,
  type LessonGroup,
} from "../lessonGroups";
import type { Lesson } from "../types";
import { Loading, Skeleton } from "./Skeleton";

type Props = {
  groups: LessonGroup[] | null; // null = leçons pas encore lues (squelette)
  selected: number[]; // vide = toutes
  onChange: (selected: number[]) => void;
};

export default function LessonPicker({ groups, selected, onChange }: Props) {
  function toggleLesson(id: number) {
    onChange(selected.includes(id) ? selected.filter((l) => l !== id) : [...selected, id]);
  }

  // Coche tout si une leçon au moins manque, sinon décoche tout.
  function toggleAll(lessons: Lesson[]) {
    const ids = lessons.map((l) => l.id);
    const allChecked = ids.every((id) => selected.includes(id));
    onChange(
      allChecked
        ? selected.filter((id) => !ids.includes(id))
        : [...selected, ...ids.filter((id) => !selected.includes(id))],
    );
  }

  // Case d'un ensemble de leçons : cochée, vide, ou à moitié cochée.
  // Fonctions qui renvoient du JSX, pas des composants : un composant déclaré dans un autre
  // serait recréé à chaque rendu (case remontée, focus perdu).
  function groupBox(lessons: Lesson[], label: string, className: string) {
    const checkedCount = lessons.filter((l) => selected.includes(l.id)).length;
    return (
      <label className={`flex items-center gap-2 text-sm font-medium ${className}`}>
        <input
          type="checkbox"
          checked={checkedCount === lessons.length}
          ref={(el) => {
            if (el) el.indeterminate = checkedCount > 0 && checkedCount < lessons.length;
          }}
          onChange={() => toggleAll(lessons)}
        />
        {label}
      </label>
    );
  }

  function lessonBox(lesson: Lesson, className: string) {
    return (
      <label key={lesson.id} className={`flex items-center gap-2 text-sm ${className}`}>
        <input
          type="checkbox"
          checked={selected.includes(lesson.id)}
          onChange={() => toggleLesson(lesson.id)}
        />
        {lesson.title}
      </label>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Leçons (aucune cochée = toutes)</p>
      {groups === null && (
        <Loading label="Chargement des leçons" className="flex flex-col gap-2.5 py-1">
          {["w-40", "ml-6 w-32", "ml-12 w-24", "ml-12 w-28"].map((width) => (
            <Skeleton key={width} className={`h-4 ${width}`} />
          ))}
        </Loading>
      )}
      {groups?.map((group) => (
        <div key={group.book?.id ?? "none"} className="space-y-1">
          {groupBox(groupLessonList(group), groupLabel(group), "")}
          {group.sections.map((section) =>
            section.topic ? (
              // Topic : sa case, puis ses leçons un cran plus loin.
              <div key={`topic-${section.topic.id}`} className="space-y-1">
                {groupBox(section.lessons, sectionLabel(section), "ml-6")}
                {section.lessons.map((lesson) => lessonBox(lesson, "ml-12"))}
              </div>
            ) : (
              // Leçons hors topic : directement sous le manuel.
              section.lessons.map((lesson) => lessonBox(lesson, "ml-6"))
            ),
          )}
        </div>
      ))}
    </div>
  );
}

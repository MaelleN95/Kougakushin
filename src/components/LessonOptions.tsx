// Options d'un <select> de leçons, groupées par manuel puis par topic (<optgroup>, D62).
// Valeur d'une option : l'id de la leçon ; avec withScopes, aussi "book:<id>" pour un manuel
// entier et "topic:<id>" pour un topic entier.
// Les <optgroup> ne s'imbriquent pas en HTML : un manuel à topics donne un groupe par topic,
// intitulé "Manuel - Topic 2 - わたし".

import { groupLabel, hasTopics, sectionLabel, type LessonGroup } from "../lessonGroups";

type Props = {
  groups: LessonGroup[];
  withScopes?: boolean; // ajoute "Tout le manuel" et "Tout le topic"
};

export default function LessonOptions({ groups, withScopes = false }: Props) {
  // Aucun manuel : liste simple, sans titre de groupe inutile.
  if (groups.every((g) => g.book === null)) {
    return groups
      .flatMap((g) => g.sections.flatMap((s) => s.lessons))
      .map((lesson) => (
        <option key={lesson.id} value={lesson.id}>
          {lesson.title}
        </option>
      ));
  }
  return groups.flatMap((group) => {
    const book = group.book;
    // Manuel sans topic (ou leçons sans manuel) : un seul groupe, comme avant les topics.
    if (!hasTopics(group)) {
      return [
        <optgroup key={`book-${book?.id ?? "none"}`} label={groupLabel(group)}>
          {withScopes && book && <option value={`book:${book.id}`}>Tout {book.title}</option>}
          {group.sections
            .flatMap((s) => s.lessons)
            .map((lesson) => (
              <option key={lesson.id} value={lesson.id}>
                {lesson.title}
              </option>
            ))}
        </optgroup>,
      ];
    }
    return group.sections.map((section, index) => (
      <optgroup
        key={`book-${book?.id}-topic-${section.topic?.id ?? "none"}`}
        label={`${groupLabel(group)} - ${sectionLabel(section)}`}
      >
        {/* "Tout le manuel" une seule fois, en tête de son premier groupe. */}
        {withScopes && book && index === 0 && (
          <option value={`book:${book.id}`}>Tout {book.title}</option>
        )}
        {withScopes && section.topic && (
          <option value={`topic:${section.topic.id}`}>
            Tout le topic {section.topic.number}
          </option>
        )}
        {section.lessons.map((lesson) => (
          <option key={lesson.id} value={lesson.id}>
            {lesson.title}
          </option>
        ))}
      </optgroup>
    ));
  });
}

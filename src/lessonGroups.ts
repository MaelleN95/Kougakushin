// Regroupement des leçons par manuel puis par topic (D62), partagé par tous les écrans qui
// choisissent une leçon. Hiérarchie : manuel > topic > leçon.

import type { Book, Lesson, Topic } from "./types";

// topic null = leçons du manuel rangées dans aucun topic (ou leçons sans manuel).
export type TopicSection = { topic: Topic | null; lessons: Lesson[] };
// book null = leçons sans manuel.
export type LessonGroup = { book: Book | null; sections: TopicSection[] };

type Options = {
  // Garder les topics sans leçon (écran Leçons, pour les gérer) ; omis ailleurs.
  keepEmptyTopics?: boolean;
};

// Manuels dans l'ordre reçu (alphabétique), puis "sans manuel" à la fin. Dans un manuel :
// les topics du plus récent (numéro le plus haut) au plus ancien, comme les leçons, puis les
// leçons hors topic. Les leçons gardent leur ordre (la plus récente d'abord).
// Les groupes et sections vides sont omis.
export function groupLessons(
  lessons: Lesson[],
  books: Book[],
  topics: Topic[],
  { keepEmptyTopics = false }: Options = {},
): LessonGroup[] {
  const groups: LessonGroup[] = books.map((book) => {
    const sections: TopicSection[] = topics
      .filter((t) => t.book_id === book.id)
      .sort((a, b) => b.number - a.number)
      .map((topic) => ({ topic, lessons: lessons.filter((l) => l.topic_id === topic.id) }));
    sections.push({
      topic: null,
      lessons: lessons.filter((l) => l.book_id === book.id && l.topic_id === null),
    });
    return {
      book,
      sections: sections.filter(
        (s) => s.lessons.length > 0 || (keepEmptyTopics && s.topic !== null),
      ),
    };
  });
  groups.push({
    book: null,
    sections: [{ topic: null, lessons: lessons.filter((l) => l.book_id === null) }],
  });
  return groups.filter((g) => g.sections.some((s) => s.lessons.length > 0 || s.topic !== null));
}

// Toutes les leçons d'un manuel, topics compris, dans l'ordre d'affichage.
export function groupLessonList(group: LessonGroup): Lesson[] {
  return group.sections.flatMap((s) => s.lessons);
}

// Vrai si le manuel a au moins un topic affiché.
export function hasTopics(group: LessonGroup): boolean {
  return group.sections.some((s) => s.topic !== null);
}

// Titre d'un groupe à l'écran.
export function groupLabel(group: LessonGroup): string {
  return group.book?.title ?? "Sans manuel";
}

// "Topic 2 - わたし".
export function topicLabel(topic: Topic): string {
  return `Topic ${topic.number} - ${topic.title}`;
}

// Titre d'une section : son topic, ou "Hors topic".
export function sectionLabel(section: TopicSection): string {
  return section.topic ? topicLabel(section.topic) : "Hors topic";
}

// "Marugoto A1 - Topic 2 - Leçon 3" : une leçon précédée de son manuel et de son topic ;
// null si elle n'est dans aucun groupe.
export function lessonPath(groups: LessonGroup[], lessonId: number): string | null {
  for (const group of groups) {
    for (const section of group.sections) {
      const lesson = section.lessons.find((l) => l.id === lessonId);
      if (lesson) {
        return [group.book?.title, section.topic && `Topic ${section.topic.number}`, lesson.title]
          .filter((part) => part)
          .join(" - ");
      }
    }
  }
  return null;
}

-- Migration : topics (トピック) d'un manuel, qui regroupent des leçons (D62).
-- Hiérarchie : manuel > topic > leçon. Un topic appartient toujours à un manuel.

CREATE TABLE topic (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- Action par défaut (NO ACTION) : impossible de supprimer un manuel qui a des topics.
    book_id INTEGER NOT NULL REFERENCES book (id),
    -- Numéro dans le manuel (Topic 2) : ordre d'affichage, unique dans un manuel.
    number INTEGER NOT NULL CHECK (number > 0),
    title TEXT NOT NULL CHECK (trim(title) <> ''),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (book_id, number)
);

-- NULL = leçon hors topic. Impossible de supprimer un topic qui contient des leçons.
ALTER TABLE lesson ADD COLUMN topic_id INTEGER REFERENCES topic (id);

CREATE INDEX idx_lesson_topic_id ON lesson (topic_id);

-- Une leçon et son topic sont dans le même manuel. Vérifié aussi par le code (message clair) ;
-- les déclencheurs protègent la base d'un import ou d'une requête qui l'oublierait.
CREATE TRIGGER lesson_topic_same_book_insert
BEFORE INSERT ON lesson
WHEN NEW.topic_id IS NOT NULL
 AND NEW.book_id IS NOT (SELECT book_id FROM topic WHERE id = NEW.topic_id)
BEGIN
    SELECT RAISE(ABORT, 'topic_book_mismatch');
END;

CREATE TRIGGER lesson_topic_same_book_update
BEFORE UPDATE OF topic_id, book_id ON lesson
WHEN NEW.topic_id IS NOT NULL
 AND NEW.book_id IS NOT (SELECT book_id FROM topic WHERE id = NEW.topic_id)
BEGIN
    SELECT RAISE(ABORT, 'topic_book_mismatch');
END;

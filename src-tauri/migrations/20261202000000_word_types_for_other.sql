-- Migration : nouveaux types de mots pour séparer "Autre" (D66) : expression, adverbe,
-- conjonction / interjection, démonstratif.
--
-- La liste des types est un CHECK de la table item, que SQLite ne sait pas modifier : on crée la
-- nouvelle table, on copie, on supprime l'ancienne, on renomme (même méthode que pour card).
-- sqlx exécute la migration dans une transaction, où PRAGMA foreign_keys ne peut pas changer :
-- supprimer item supprimerait en cascade les cartes, l'historique, les sens et les corrections.
-- On les met de côté, on vide les tables, puis on les remet. Les id sont conservés.

CREATE TABLE item_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- Action par défaut (NO ACTION) : impossible de supprimer une leçon qui contient des éléments.
    lesson_id INTEGER NOT NULL REFERENCES lesson (id),
    kind TEXT NOT NULL CHECK (kind IN ('vocab', 'grammar')),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),

    -- Vocabulaire
    kana TEXT,
    romaji TEXT,
    kanji TEXT,
    meaning TEXT,
    word_type TEXT CHECK (word_type IN (
        'noun', 'ru_verb', 'u_verb', 'irregular_verb', 'i_adjective', 'na_adjective',
        'expression', 'adverb', 'conjunction', 'demonstrative', 'other'
    )),

    -- Grammaire
    title TEXT,
    explanation TEXT,

    -- Commun
    example_jp TEXT,
    example_fr TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),

    -- Chaque type a ses champs obligatoires, et aucun champ de l'autre type.
    CHECK (
        (kind = 'vocab'
            AND kana IS NOT NULL AND meaning IS NOT NULL
            AND title IS NULL AND explanation IS NULL)
        OR
        (kind = 'grammar'
            AND title IS NOT NULL AND explanation IS NOT NULL
            AND kana IS NULL AND romaji IS NULL AND kanji IS NULL
            AND meaning IS NULL AND word_type IS NULL)
    )
);

INSERT INTO item_new (id, lesson_id, kind, active, kana, romaji, kanji, meaning, word_type,
                      title, explanation, example_jp, example_fr, created_at, updated_at)
SELECT id, lesson_id, kind, active, kana, romaji, kanji, meaning, word_type,
       title, explanation, example_jp, example_fr, created_at, updated_at
FROM item;

-- Compteur AUTOINCREMENT de l'ancienne table gardé : un id supprimé n'est jamais réutilisé.
UPDATE sqlite_sequence
SET seq = (SELECT seq FROM sqlite_sequence WHERE name = 'item')
WHERE name = 'item_new' AND EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'item');
INSERT INTO sqlite_sequence (name, seq)
SELECT 'item_new', seq FROM sqlite_sequence
WHERE name = 'item' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'item_new');

-- Tables qui dépendent de item, mises de côté puis vidées (enfants d'abord).
CREATE TEMP TABLE review_log_backup AS SELECT * FROM review_log;
CREATE TEMP TABLE card_backup AS SELECT * FROM card;
CREATE TEMP TABLE item_meaning_backup AS SELECT * FROM item_meaning;
CREATE TEMP TABLE conjugation_override_backup AS SELECT * FROM conjugation_override;
DELETE FROM review_log;
DELETE FROM card;
DELETE FROM item_meaning;
DELETE FROM conjugation_override;

DROP TABLE item;
-- card, item_meaning et conjugation_override référencent "item" par son nom : après le
-- renommage, ils pointent vers la nouvelle table.
ALTER TABLE item_new RENAME TO item;
CREATE INDEX idx_item_lesson_id ON item (lesson_id);

INSERT INTO card SELECT * FROM card_backup;
INSERT INTO review_log SELECT * FROM review_log_backup;
INSERT INTO item_meaning SELECT * FROM item_meaning_backup;
INSERT INTO conjugation_override SELECT * FROM conjugation_override_backup;
DROP TABLE review_log_backup;
DROP TABLE card_backup;
DROP TABLE item_meaning_backup;
DROP TABLE conjugation_override_backup;

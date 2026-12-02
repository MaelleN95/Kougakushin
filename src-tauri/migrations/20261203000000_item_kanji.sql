-- Migration : fiches kanji (D67 A). Un kanji est un élément d'un troisième type ('kanji'), avec
-- son caractère (colonne kanji), ses sens (item_meaning), ses lectures on et kun. Il profite
-- ainsi des leçons, de l'activation, des cartes FSRS et de la sauvegarde des autres éléments.
--
-- Nouveau type et nouvelles colonnes dans des CHECK : SQLite ne sait pas les modifier, la table
-- item est reconstruite (même méthode que 20261202000000_word_types_for_other).

CREATE TABLE item_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- Action par défaut (NO ACTION) : impossible de supprimer une leçon qui contient des éléments.
    lesson_id INTEGER NOT NULL REFERENCES lesson (id),
    kind TEXT NOT NULL CHECK (kind IN ('vocab', 'grammar', 'kanji')),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),

    -- Vocabulaire (kanji : aussi le caractère d'une fiche kanji ; meaning : aussi ses sens)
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

    -- Fiche kanji : lectures, en texte libre ("ショク、ジキ" / "た.べる、く.う").
    on_readings TEXT,
    kun_readings TEXT,

    -- Commun
    example_jp TEXT,
    example_fr TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),

    -- Chaque type a ses champs obligatoires, et aucun champ des autres types.
    CHECK (
        (kind = 'vocab'
            AND kana IS NOT NULL AND meaning IS NOT NULL
            AND title IS NULL AND explanation IS NULL
            AND on_readings IS NULL AND kun_readings IS NULL)
        OR
        (kind = 'grammar'
            AND title IS NOT NULL AND explanation IS NOT NULL
            AND kana IS NULL AND romaji IS NULL AND kanji IS NULL
            AND meaning IS NULL AND word_type IS NULL
            AND on_readings IS NULL AND kun_readings IS NULL)
        OR
        (kind = 'kanji'
            AND kanji IS NOT NULL AND meaning IS NOT NULL
            AND kana IS NULL AND romaji IS NULL AND word_type IS NULL
            AND title IS NULL AND explanation IS NULL)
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

-- Tables qui dépendent de item, mises de côté puis vidées (enfants d'abord) : sans cela,
-- DROP TABLE item les viderait en cascade.
CREATE TEMP TABLE review_log_backup AS SELECT * FROM review_log;
CREATE TEMP TABLE card_backup AS SELECT * FROM card;
CREATE TEMP TABLE item_meaning_backup AS SELECT * FROM item_meaning;
CREATE TEMP TABLE conjugation_override_backup AS SELECT * FROM conjugation_override;
DELETE FROM review_log;
DELETE FROM card;
DELETE FROM item_meaning;
DELETE FROM conjugation_override;

DROP TABLE item;
ALTER TABLE item_new RENAME TO item;
CREATE INDEX idx_item_lesson_id ON item (lesson_id);
-- Un seul kanji par caractère.
CREATE UNIQUE INDEX idx_item_kanji_character ON item (kanji) WHERE kind = 'kanji';

INSERT INTO card SELECT * FROM card_backup;
INSERT INTO review_log SELECT * FROM review_log_backup;
INSERT INTO item_meaning SELECT * FROM item_meaning_backup;
INSERT INTO conjugation_override SELECT * FROM conjugation_override_backup;
DROP TABLE review_log_backup;
DROP TABLE card_backup;
DROP TABLE item_meaning_backup;
DROP TABLE conjugation_override_backup;

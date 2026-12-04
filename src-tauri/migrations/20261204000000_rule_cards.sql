-- Migration : cartes du carnet de règles (D136 B, D137 A, D139 A).
-- 1. Parties du carnet vues en cours (une ligne par partie cochée).
-- 2. Table card reconstruite : une carte appartient soit à un élément (item_id), soit à une
--    règle du carnet (rule_key, ex. 'calendar.months:4'). Le contenu des règles est écrit en
--    Rust (module rules) : la base ne garde que la clé et l'état FSRS.
--
-- Même méthode que la migration 20261126000200 : nouvelle table, copie, renommage. Les id,
-- l'état FSRS et l'historique sont conservés. Supprimer `card` supprimerait en cascade
-- review_log, puis usage_context : les deux sont mis de côté et remis après.

-- --- 1. Parties vues en cours ---

CREATE TABLE rule_part_seen (
    part TEXT PRIMARY KEY, -- identifiant de partie du module rules (ex. 'calendar.months')
    seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- --- 2. Reconstruction de card ---

CREATE TABLE card_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER REFERENCES item (id) ON DELETE CASCADE, -- NULL pour une carte de règle
    rule_key TEXT, -- élément du carnet (rules::RuleElement::key), seulement sans item_id
    direction TEXT NOT NULL, -- enum Rust Direction
    form TEXT, -- forme de conjugaison (VerbForm), seulement pour direction = 'conjugation'

    -- État FSRS (champs de rs_fsrs::Card), inchangé.
    next_review_at TEXT NOT NULL DEFAULT (datetime('now')),
    stability REAL NOT NULL DEFAULT 0,
    difficulty REAL NOT NULL DEFAULT 0,
    elapsed_days INTEGER NOT NULL DEFAULT 0,
    scheduled_days INTEGER NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    state INTEGER NOT NULL DEFAULT 0 CHECK (state BETWEEN 0 AND 3), -- 0 = nouvelle
    last_review TEXT,

    created_at TEXT NOT NULL DEFAULT (datetime('now')),

    -- Une forme pour les cartes de conjugaison, aucune pour les autres.
    CHECK ((direction = 'conjugation') = (form IS NOT NULL)),
    -- Soit un élément, soit une règle : jamais les deux, jamais aucun.
    CHECK ((item_id IS NULL) = (rule_key IS NOT NULL))
);

INSERT INTO card_new (id, item_id, rule_key, direction, form, next_review_at, stability,
                      difficulty, elapsed_days, scheduled_days, reps, lapses, state,
                      last_review, created_at)
SELECT id, item_id, NULL, direction, form, next_review_at, stability, difficulty,
       elapsed_days, scheduled_days, reps, lapses, state, last_review, created_at
FROM card;

-- Compteur AUTOINCREMENT gardé : l'id d'une carte supprimée n'est jamais réutilisé.
UPDATE sqlite_sequence
SET seq = (SELECT seq FROM sqlite_sequence WHERE name = 'card')
WHERE name = 'card_new' AND EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'card');
INSERT INTO sqlite_sequence (name, seq)
SELECT 'card_new', seq FROM sqlite_sequence
WHERE name = 'card' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'card_new');

-- Historique et phrases d'utilisation mis de côté, puis vidés (enfant d'abord).
CREATE TEMP TABLE review_log_backup AS SELECT * FROM review_log;
CREATE TEMP TABLE usage_context_backup AS SELECT * FROM usage_context;
DELETE FROM usage_context;
DELETE FROM review_log;

DROP TABLE card;
-- review_log référence "card" par son nom : après le renommage, il pointe vers la nouvelle table.
ALTER TABLE card_new RENAME TO card;

INSERT INTO review_log (id, card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
SELECT id, card_id, rating, state, elapsed_days, scheduled_days, reviewed_at
FROM review_log_backup;
INSERT INTO usage_context (review_log_id, french, answer, correction, verdict)
SELECT review_log_id, french, answer, correction, verdict
FROM usage_context_backup;
DROP TABLE review_log_backup;
DROP TABLE usage_context_backup;

CREATE INDEX idx_card_next_review_at ON card (next_review_at);
-- Une seule carte par sens (et par forme) pour un même élément ; ifnull : deux NULL ne sont
-- jamais égaux dans un UNIQUE. Index partiel : les cartes de règle n'ont pas d'élément.
CREATE UNIQUE INDEX idx_card_item_direction_form ON card (item_id, direction, ifnull(form, ''))
    WHERE item_id IS NOT NULL;
-- Une seule carte par sens pour un même élément du carnet.
CREATE UNIQUE INDEX idx_card_rule_direction ON card (rule_key, direction)
    WHERE rule_key IS NOT NULL;

-- Migration : carte "utilisation" (D108 A). Une 3ᵉ carte FSRS par mot de vocabulaire, notée
-- seulement par les séries de traduction français => japonais, mot par mot. Elle ne sort
-- jamais dans Réviser. La copule (です, だ) n'en a pas : elle n'est pas notée.
-- Même règle que cards::wanted_cards en Rust.
INSERT INTO card (item_id, direction)
SELECT id, 'usage' FROM item
WHERE kind = 'vocab' AND trim(kana) NOT IN ('です', 'だ')
ON CONFLICT DO NOTHING;

-- Contexte d'une note d'utilisation (D114 A) : la phrase où le mot a servi. Une ligne par
-- note (review_log) ; supprimée avec elle (donc avec la carte, puis le mot).
CREATE TABLE usage_context (
    review_log_id INTEGER PRIMARY KEY REFERENCES review_log (id) ON DELETE CASCADE,
    french TEXT NOT NULL,      -- phrase à traduire, telle que je l'ai vue
    answer TEXT NOT NULL,      -- ma traduction
    correction TEXT NOT NULL,  -- correction de l'IA (ou retenue par le code)
    verdict TEXT NOT NULL CHECK (verdict IN ('correct', 'almost', 'wrong'))
);

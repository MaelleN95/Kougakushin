-- Migration : corrections manuelles du tableau de conjugaison (D45, D46).
-- Le code calcule les formes selon les règles du manuel ; une correction remplace une forme
-- précise d'un verbe précis (ex. いらっしゃる : いらっしゃいます, pas いらっしゃります).

CREATE TABLE conjugation_override (
    -- CASCADE : supprimer le verbe supprime ses corrections.
    item_id INTEGER NOT NULL REFERENCES item (id) ON DELETE CASCADE,
    form TEXT NOT NULL, -- valeur de VerbForm::as_str (masu, te...), validée par Rust
    kana TEXT NOT NULL CHECK (trim(kana) <> ''),
    kanji TEXT, -- NULL : pas d'écriture en kanji pour cette forme
    PRIMARY KEY (item_id, form)
);

-- Migration : défis de 60 s du carnet de règles (D132 A, D138 A).
-- Deux tables nouvelles, rien ne change dans les tables existantes : les défis ne touchent
-- jamais aux cartes ni à leur état FSRS.

-- Une partie de défi terminée : son score (record = meilleur score du défi).
CREATE TABLE challenge_run (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    challenge TEXT NOT NULL, -- module du carnet ('calendar', 'numbers'...) ou 'errors'
    score INTEGER NOT NULL CHECK (score >= 0), -- bonnes réponses
    answered INTEGER NOT NULL CHECK (answered >= score), -- réponses données
    best_streak INTEGER NOT NULL CHECK (best_streak >= 0), -- plus longue série de bonnes réponses
    finished_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Une réponse donnée pendant un défi : sert au taux de réussite de chaque partie, aux 5
-- dernières réponses de chaque élément et au défi "Mes erreurs".
CREATE TABLE challenge_attempt (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL REFERENCES challenge_run (id) ON DELETE CASCADE,
    -- Élément interrogé : clé du catalogue ('counters.hon:3') ou forme d'un adjectif de la
    -- base ('adjectives.i:12:adj_past'). Pas de clé étrangère : le catalogue est dans le code.
    element_key TEXT NOT NULL,
    part TEXT NOT NULL, -- partie de l'élément ('counters.hon'), pour le taux par partie
    correct INTEGER NOT NULL CHECK (correct IN (0, 1)),
    given TEXT NOT NULL, -- réponse choisie, pour la liste "À retravailler"
    answered_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_challenge_attempt_element ON challenge_attempt (element_key, answered_at);
CREATE INDEX idx_challenge_attempt_part ON challenge_attempt (part, answered_at);

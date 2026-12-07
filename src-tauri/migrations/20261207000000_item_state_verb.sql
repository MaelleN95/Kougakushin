-- Migration : verbe d'état choisi par l'utilisatrice (D156 A). Un verbe d'état s'emploie surtout
-- en ている (すんでいます : j'habite) ; son tableau de conjugaison le signale.
--
-- NULL = automatique : le code décide d'après sa liste de verbes d'état (STATE_VERBS).
-- 1 ou 0 = son choix, qui l'emporte sur la liste. Aucune ligne existante n'est modifiée.
-- Simple ajout de colonne : la table n'a pas besoin d'être reconstruite.

ALTER TABLE item ADD COLUMN state_verb INTEGER CHECK (state_verb IN (0, 1));

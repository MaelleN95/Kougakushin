// Fonctionnalité "statistiques" (V2, point 3) : grades par mot (D49 à D53, plafond de
// l'utilisation D111 A), trois compétences et prochaine étape (D112 A, D113 A), régularité,
// montées et descentes en fin de session (D78 A, D115 A). Lecture seule, rien n'est stocké.

mod commands;
mod model;
mod repository;

// Commandes pour `generate_handler!` dans lib.rs.
pub(crate) use commands::{
    get_grade_snapshot, get_stats_overview, list_grade_changes, list_usage_sentences,
    list_word_progress,
};

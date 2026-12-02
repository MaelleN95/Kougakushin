// Fonctionnalité "statistiques" (V2, point 3) : grades par mot (D49 à D53), régularité,
// annonce des montées de grade en fin de session (D78 A). Lecture seule, rien n'est stocké.

mod commands;
mod model;
mod repository;

// Commandes pour `generate_handler!` dans lib.rs.
pub(crate) use commands::{
    get_grade_snapshot, get_stats_overview, list_grade_ups, list_word_progress,
};

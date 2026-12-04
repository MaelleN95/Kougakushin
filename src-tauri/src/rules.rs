// Fonctionnalité "carnet de règles" (D131 A) : calendrier, nombres... Le contenu est écrit
// dans le code (catalog.rs) ; la base garde les parties vues en cours et les cartes FSRS.

mod catalog;
mod challenge;
mod challenge_commands;
mod commands;
mod repository;

// Commandes pour `generate_handler!` dans lib.rs.
pub(crate) use challenge_commands::{finish_challenge, list_challenges, start_challenge};
pub(crate) use commands::{get_japanese_date, list_rule_parts, read_number, set_rule_part_seen};

// Lus par `cards` : contenu d'une carte du carnet dans Réviser.
pub(crate) use catalog::{RuleElement, find_element};
// Lu par `cards` : types d'adjectifs cochés, qui donnent des cartes aux adjectifs (D144 B).
pub(crate) use repository::known_adjective_types;

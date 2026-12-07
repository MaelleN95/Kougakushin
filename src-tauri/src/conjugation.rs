// Fonctionnalité "conjugaison" : formes verbales générées par le code (D40, D41, D42),
// formes connues de l'utilisatrice, et verbes à vérifier.

mod commands;
mod model;
mod repository;

// Commandes pour `generate_handler!` dans lib.rs.
pub(crate) use commands::{
    clear_conjugation_override, conjugate_adjective, conjugate_verb, item_conjugation,
    list_adjective_forms, list_conjugation_forms, list_known_forms, list_verb_warnings,
    set_conjugation_form_known, set_conjugation_override,
};
// Lu par `items` : forme négative d'un adjectif enregistrée avec le mot (D58).
pub(crate) use commands::save_adjective_negative;
// Lu par `rules` : questions des défis sur les adjectifs (D138 A).
pub(crate) use commands::{AdjectiveForms, adjective_forms};

// Lus par `cards` (cartes de conjugaison) et `items` (connaissances pour l'IA).
pub(crate) use model::{
    AdjectiveForm, AdjectiveType, CardForm, ConjugatedForm, Conjugation, ConjugationOverride,
    VerbForm, VerbType, adjective_negative, adjective_polite, apply_overrides, conjugate,
    is_copula, resolve_state_verb, verb_has_form,
};
pub(crate) use repository::{find_all_overrides, known_forms};

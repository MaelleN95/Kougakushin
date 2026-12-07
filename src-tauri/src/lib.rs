// Déclaration des modules : chaque `mod x;` correspond au fichier src/x.rs (comme un namespace PHP).
mod ai;
mod backup;
mod books;
mod cards;
mod conjugation;
mod db;
mod error;
mod items;
mod lessons;
mod particles;
mod rules;
mod settings;
mod stats;
mod topics;

use ai::{
    check_my_message, check_ollama, correct_translation, end_conversation, generate_translation,
    list_conversation_themes, reply_conversation, review_conversation_message, start_conversation,
    translate_message,
};
use backup::{export_data, import_data};
use books::{create_book, delete_book, list_books, update_book};
use cards::{get_review_session, list_kanji_progress, review_card};
use conjugation::{
    clear_conjugation_override, conjugate_adjective, conjugate_verb, item_conjugation,
    list_adjective_forms, list_conjugation_forms, list_known_forms, list_verb_warnings,
    set_conjugation_form_known, set_conjugation_override,
};
use items::{
    create_item, delete_item, delete_items, list_items, list_items_added_today, list_kanji_words,
    list_same_kana, move_items, set_item_active, set_items_active, update_item,
};
use lessons::{create_lesson, delete_lesson, list_lessons, update_lesson};
use particles::{
    create_particle_usage, delete_particle_usage, list_particle_usages, set_particle_active,
    set_particle_usage_active, update_particle_usage,
};
use rules::{
    finish_challenge, get_japanese_date, list_challenges, list_rule_parts, read_number,
    set_rule_part_seen, start_challenge,
};
use settings::{get_settings, update_settings};
use stats::{
    get_grade_snapshot, get_stats_overview, list_grade_changes, list_usage_sentences,
    list_word_progress,
};
use tauri::Manager;
use topics::{create_topic, delete_topic, list_topics, update_topic};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // Fenêtres Windows "Enregistrer sous" / "Ouvrir" (export / import des données).
        .plugin(tauri_plugin_dialog::init())
        // Journal : terminal en développement + fichier dans %LOCALAPPDATA%\com.kougakushin.app\logs\.
        // Info et plus grave seulement (sqlx écrit chaque requête au niveau Debug).
        // Fichier de 1 Mo au plus, 5 anciens fichiers gardés.
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(1_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
                .build(),
        )
        // Exécuté une fois au démarrage, avant l'ouverture de la fenêtre (les plugins sont déjà prêts).
        .setup(|app| {
            // `setup` n'est pas async : block_on attend ici la fin de l'initialisation de la base.
            let pool = tauri::async_runtime::block_on(db::init(app.handle())).map_err(|e| {
                log::error!("Initialisation de la base impossible : {e}");
                e
            })?;
            // Le pool devient un "état" partagé, injectable dans n'importe quelle commande
            // (équivalent de l'injection d'un service dans un contrôleur Symfony).
            app.manage(pool);
            // Client HTTP vers Ollama, injectable dans les commandes comme le pool.
            app.manage(ai::Ollama::new()?);
            Ok(())
        })
        // Les commandes Tauri sont des fonctions Rust exposées à l'interface JavaScript.
        .invoke_handler(tauri::generate_handler![
            analyser_mot,
            list_books,
            create_book,
            list_topics,
            create_topic,
            update_topic,
            delete_topic,
            update_book,
            delete_book,
            list_lessons,
            create_lesson,
            update_lesson,
            delete_lesson,
            list_items,
            create_item,
            list_kanji_words,
            list_same_kana,
            list_items_added_today,
            update_item,
            set_item_active,
            delete_item,
            set_items_active,
            move_items,
            delete_items,
            get_review_session,
            review_card,
            list_kanji_progress,
            get_stats_overview,
            list_word_progress,
            get_grade_snapshot,
            list_grade_changes,
            list_usage_sentences,
            conjugate_verb,
            conjugate_adjective,
            list_conjugation_forms,
            list_known_forms,
            set_conjugation_form_known,
            list_verb_warnings,
            item_conjugation,
            set_conjugation_override,
            clear_conjugation_override,
            get_settings,
            update_settings,
            check_ollama,
            generate_translation,
            correct_translation,
            list_conversation_themes,
            start_conversation,
            reply_conversation,
            check_my_message,
            review_conversation_message,
            end_conversation,
            translate_message,
            export_data,
            import_data,
            list_particle_usages,
            set_particle_usage_active,
            set_particle_active,
            create_particle_usage,
            update_particle_usage,
            delete_particle_usage,
            list_rule_parts,
            set_rule_part_seen,
            list_challenges,
            start_challenge,
            finish_challenge,
            read_number,
            list_adjective_forms,
            get_japanese_date
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

// Ici, je décris à quoi doit ressembler ma sortie de fonction. "Struct" est un peu comme une déclaration de classe en PHP
// "derive" génère du code automatiquement pour moi, ici c'est pour la sérialisation de l'objet en JSON
#[derive(serde::Serialize)]
struct AnalyseDuMot {
    octets: usize,
    caracteres: usize,
}

// Je déclare la fonction "analyser_mot" ici
// Mon paramètre est une string que je reçois et que j'analyse donc comme je l'emprunte (je ne la prends pas possession, je n'ai pas besoin de la modifier), elle est déclarée en &str plutôt que String.
// Je n'ai pas besoin de mettre de "return" pour faire un retour de fonction en Rust
#[tauri::command]
fn analyser_mot(mot: &str) -> AnalyseDuMot {
    let octets: usize = mot.len();
    let caracteres: usize = mot.chars().count();

    AnalyseDuMot { octets, caracteres }
}

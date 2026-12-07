// Commandes Tauri de sauvegarde : fenêtres Windows "Enregistrer sous" / "Ouvrir", puis lecture
// ou écriture du fichier par Rust.

use std::path::{Path, PathBuf};

use chrono::Utc;
use sqlx::SqlitePool;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use super::model::{Backup, ImportReport};
use super::repository;
use crate::error::AppError;

// Instantané de toutes les données, en JSON lisible (indenté).
async fn export_json(pool: &SqlitePool) -> Result<String, AppError> {
    let backup =
        repository::snapshot(pool, Utc::now().format("%Y-%m-%d %H:%M:%S").to_string()).await?;
    serde_json::to_string_pretty(&backup).map_err(|e| AppError::InvalidBackup(e.to_string()))
}

// Sauvegarde automatique avant un import (D23), dans le dossier de l'application :
// %APPDATA%\com.kougakushin.app\backups\avant-import-AAAAMMJJ-HHMMSS.json
async fn write_safety_backup(app: &AppHandle, pool: &SqlitePool) -> Result<PathBuf, AppError> {
    let dir = crate::db::data_dir(app)
        .map_err(|e| AppError::InvalidBackup(e.to_string()))?
        .join("backups");
    std::fs::create_dir_all(&dir)?;
    let path = dir.join(format!(
        "avant-import-{}.json",
        Utc::now().format("%Y%m%d-%H%M%S")
    ));
    std::fs::write(&path, export_json(pool).await?)?;
    Ok(path)
}

// Fichier lu => import complet. Le fichier est entièrement vérifié avant toute modification.
async fn import_file(
    pool: &SqlitePool,
    path: &Path,
    safety_backup: PathBuf,
) -> Result<ImportReport, AppError> {
    let backup = Backup::from_json(&std::fs::read_to_string(path)?)?;
    repository::replace_all(pool, &backup).await.map_err(|e| {
        // Contrainte violée (clé étrangère, CHECK...) : la transaction est annulée.
        log::warn!("Import refusé : {e}");
        AppError::InvalidBackup("données incohérentes, rien n'a été modifié".into())
    })?;
    Ok(ImportReport {
        books: backup.books.len(),
        topics: backup.topics.len(),
        lessons: backup.lessons.len(),
        items: backup.items.len(),
        cards: backup.cards.len(),
        review_logs: backup.review_logs.len(),
        safety_backup: safety_backup.display().to_string(),
    })
}

// Ouvre "Enregistrer sous", écrit le fichier. None si la fenêtre est fermée sans choisir.
#[tauri::command]
pub(crate) async fn export_data(
    app: AppHandle,
    pool: State<'_, SqlitePool>,
) -> Result<Option<String>, AppError> {
    let file_name = format!("kougakushin-{}.json", Utc::now().format("%Y-%m-%d"));
    // Fenêtre bloquante : autorisée ici, la commande ne tourne pas sur le fil principal.
    let Some(choice) = app
        .dialog()
        .file()
        .set_title("Exporter mes données")
        .set_file_name(file_name)
        .add_filter("Sauvegarde Kōgakushin", &["json"])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = choice
        .into_path()
        .map_err(|e| AppError::InvalidBackup(e.to_string()))?;
    std::fs::write(&path, export_json(pool.inner()).await?)?;
    Ok(Some(path.display().to_string()))
}

// Ouvre "Ouvrir", sauvegarde l'état actuel, puis remplace tout par le fichier (D23).
// La confirmation est demandée par l'écran avant l'appel.
#[tauri::command]
pub(crate) async fn import_data(
    app: AppHandle,
    pool: State<'_, SqlitePool>,
) -> Result<Option<ImportReport>, AppError> {
    let Some(choice) = app
        .dialog()
        .file()
        .set_title("Importer une sauvegarde (remplace toutes les données)")
        .add_filter("Sauvegarde Kōgakushin", &["json"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = choice
        .into_path()
        .map_err(|e| AppError::InvalidBackup(e.to_string()))?;
    let safety_backup = write_safety_backup(&app, pool.inner()).await?;
    import_file(pool.inner(), &path, safety_backup)
        .await
        .map(Some)
}

#[cfg(test)]
mod tests {
    use sqlx::SqlitePool;
    use sqlx::sqlite::SqlitePoolOptions;

    use super::super::model::Backup;
    use super::super::repository;
    use super::{export_json, import_file};

    async fn empty_pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        pool
    }

    // Un manuel, une leçon, un verbe d'état à deux sens (2 cartes + 1 de conjugaison), une révision,
    // un réglage, deux emplois de particules, la forme て connue en plus de ます, et les mois
    // du carnet cochés avec les deux cartes d'avril, dont une révisée.
    async fn seeded_pool() -> SqlitePool {
        let pool = empty_pool().await;
        sqlx::raw_sql(
            "INSERT INTO book (title) VALUES ('Marugoto A1');
             INSERT INTO topic (book_id, number, title) VALUES (1, 1, 'にほんご');
             INSERT INTO lesson (title, date, book_id, topic_id) VALUES ('L1', '2026-11-18', 1, 1);
             INSERT INTO item (lesson_id, kind, kana, kanji, meaning, word_type, state_verb) VALUES (1, 'vocab', 'たべる', '食べる', 'manger; dévorer', 'ru_verb', 1);
             INSERT INTO item_meaning (item_id, position, meaning) VALUES (1, 0, 'manger'), (1, 1, 'dévorer');
             INSERT INTO card (item_id, direction) VALUES (1, 'fr_jp'), (1, 'jp_fr');
             INSERT INTO card (item_id, direction, form) VALUES (1, 'conjugation', 'te');
             UPDATE conjugation_form SET known = 1 WHERE form = 'te';
             UPDATE card SET state = 2, reps = 3, stability = 4.5 WHERE id = 1;
             INSERT INTO review_log (card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
                 VALUES (1, 3, 0, 0, 1, '2026-11-20 10:00:00');
             INSERT INTO card (item_id, direction, state) VALUES (1, 'usage', 1);
             INSERT INTO review_log (card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
                 VALUES (4, 1, 0, 0, 0, '2026-11-21 10:00:00');
             INSERT INTO usage_context (review_log_id, french, answer, correction, verdict)
                 VALUES (2, 'Je mange.', 'たべるます', 'たべます', 'wrong');
             INSERT INTO setting (key, value) VALUES ('new_cards_per_day', '15');
             UPDATE particle_usage SET active = 1 WHERE id IN (1, 11);
             UPDATE particle_usage SET explanation = 'Explication corrigée' WHERE id = 2;
             INSERT INTO conjugation_override (item_id, form, kana) VALUES (1, 'te', 'たべて');
             INSERT INTO item (lesson_id, kind, kanji, meaning, on_readings, kun_readings)
                 VALUES (1, 'kanji', '食', 'manger', 'ショク', 'た.べる');
             INSERT INTO item_meaning (item_id, position, meaning) VALUES (2, 0, 'manger');
             INSERT INTO rule_part_seen (part, seen_at) VALUES ('calendar.months', '2026-12-04 09:00:00');
             INSERT INTO card (rule_key, direction)
                 VALUES ('calendar.months:4', 'rule_produce'), ('calendar.months:4', 'rule_recognize');
             INSERT INTO review_log (card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
                 VALUES (5, 3, 0, 0, 1, '2026-12-04 10:00:00');
             INSERT INTO challenge_run (challenge, score, answered, best_streak, finished_at)
                 VALUES ('calendar', 1, 2, 1, '2026-12-04 11:00:00');
             INSERT INTO challenge_attempt (run_id, element_key, part, correct, given, answered_at)
                 VALUES (1, 'calendar.months:4', 'calendar.months', 0, 'よんがつ', '2026-12-04 11:00:00'),
                        (1, 'calendar.months:5', 'calendar.months', 1, 'ごがつ', '2026-12-04 11:00:00');",
        )
        .execute(&pool)
        .await
        .unwrap();
        pool
    }

    fn temp_file(name: &str, content: &str) -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!("kougakushin-test-{name}.json"));
        std::fs::write(&path, content).unwrap();
        path
    }

    #[test]
    fn export_puis_import_restitue_exactement_les_donnees() {
        tauri::async_runtime::block_on(async {
            let source = seeded_pool().await;
            let json = export_json(&source).await.unwrap();
            let path = temp_file("aller-retour", &json);

            // Base cible avec d'autres données, qui doivent disparaître (l'import remplace).
            let target = empty_pool().await;
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('Autre', '2026-01-01');
                 UPDATE particle_usage SET active = 1 WHERE id = 20;",
            )
            .execute(&target)
            .await
            .unwrap();
            let report = import_file(&target, &path, "x".into()).await.unwrap();
            assert_eq!(
                (
                    report.books,
                    report.topics,
                    report.lessons,
                    report.items,
                    report.cards,
                    report.review_logs
                ),
                (1, 1, 1, 2, 6, 3)
            );

            let before = repository::snapshot(&source, "t".into()).await.unwrap();
            let after = repository::snapshot(&target, "t".into()).await.unwrap();
            assert_eq!(before, after); // progression FSRS et historique compris (D24)
            assert_eq!(after.lessons[0].topic_id, Some(1)); // leçon rangée dans son topic (D62)
            assert_eq!(after.items[0].state_verb, Some(true)); // verbe d'état choisi (D156 A)
            // Fiche kanji et ses lectures restituées (D67 A).
            assert_eq!(after.items[1].kind, "kanji");
            assert_eq!(after.items[1].kun_readings.as_deref(), Some("た.べる"));
            assert_eq!(after.item_meanings.len(), 3); // les deux sens du mot, celui du kanji
            // Emplois de particules : 1 et 11 cochés, 20 (coché avant l'import) décoché.
            let active: Vec<i64> = after
                .particle_usages
                .iter()
                .filter(|p| p.active)
                .map(|p| p.id)
                .collect();
            assert_eq!(active, [1, 11]);
            // Forme de la carte de conjugaison et formes connues comprises.
            assert!(after.cards.iter().any(|c| c.form.as_deref() == Some("te")));
            let known: Vec<&str> = after
                .conjugation_forms
                .iter()
                .filter(|f| f.known)
                .map(|f| f.form.as_str())
                .collect();
            assert_eq!(known, ["masu", "te"]);
            // Catalogue corrigé et correction de conjugaison restitués (D45, D46).
            assert_eq!(
                after.particle_usages[1].explanation.as_deref(),
                Some("Explication corrigée")
            );
            assert_eq!(after.conjugation_overrides.len(), 1);
            // Phrase de la carte "utilisation" restituée (D114 A).
            assert_eq!(after.usage_contexts.len(), 1);
            // Carnet de règles : partie cochée et cartes sans élément restituées (D139 A).
            assert_eq!(after.rule_parts_seen.len(), 1);
            let rule_cards: Vec<_> = after
                .cards
                .iter()
                .filter(|c| c.rule_key.is_some())
                .collect();
            assert_eq!(rule_cards.len(), 2);
            assert!(rule_cards.iter().all(|c| c.item_id.is_none()));
            // Défis : partie et réponses restituées (D138 A).
            assert_eq!(after.challenge_runs.len(), 1);
            assert_eq!(after.challenge_attempts.len(), 2);
        });
    }

    #[test]
    fn catalogue_de_particules_incoherent_refuse_sans_rien_modifier() {
        tauri::async_runtime::block_on(async {
            let pool = seeded_pool().await;
            let before = repository::snapshot(&pool, "t".into()).await.unwrap();

            let mut broken: Backup = before.clone();
            // Un emploi au format complet, un autre réduit à id + état : fichier retouché.
            broken.particle_usages[0].usage = None;
            let path = temp_file("particule", &serde_json::to_string(&broken).unwrap());
            assert!(import_file(&pool, &path, "x".into()).await.is_err());

            assert_eq!(
                repository::snapshot(&pool, "t".into()).await.unwrap(),
                before
            );
        });
    }

    #[test]
    fn fichier_incoherent_refuse_sans_rien_modifier() {
        tauri::async_runtime::block_on(async {
            let pool = seeded_pool().await;
            let before = repository::snapshot(&pool, "t".into()).await.unwrap();

            // Un élément qui pointe vers une leçon absente du fichier : clé étrangère violée.
            let mut broken: Backup = before.clone();
            broken.lessons.clear();
            let path = temp_file("incoherent", &serde_json::to_string(&broken).unwrap());
            assert!(import_file(&pool, &path, "x".into()).await.is_err());

            assert_eq!(
                repository::snapshot(&pool, "t".into()).await.unwrap(),
                before
            );
        });
    }

    #[test]
    fn fichier_etranger_ou_modifie_refuse() {
        assert!(Backup::from_json("{}").is_err());
        assert!(Backup::from_json("pas du json").is_err());
        let valid = r#"{"format":"kougakushin","version":3,"exported_at":"","books":[],"lessons":[],
            "items":[],"item_meanings":[],"cards":[],"review_logs":[],"settings":[],
            "particle_usages":[],"conjugation_forms":[]}"#;
        assert!(Backup::from_json(valid).is_ok());
        assert!(
            Backup::from_json(&valid.replace(r#""format":"kougakushin""#, r#""format":"autre""#))
                .is_err()
        );
        assert!(
            Backup::from_json(&valid.replace(r#""settings":[]"#, r#""settings":[],"pirate":true"#))
                .is_err()
        );
        // Versions 4 à 9 acceptées ; trop ancienne ou future : refusée.
        for version in [4, 5, 6, 7, 8, 9] {
            let text = valid.replace(r#""version":3"#, &format!(r#""version":{version}"#));
            assert!(Backup::from_json(&text).is_ok());
        }
        assert!(Backup::from_json(&valid.replace(r#""version":3"#, r#""version":2"#)).is_err());
        assert!(Backup::from_json(&valid.replace(r#""version":3"#, r#""version":10"#)).is_err());
    }

    // Fichier exporté le 2026-11-25 : emplois réduits à id + état, pas de corrections.
    #[test]
    fn ancien_fichier_v3_importe_les_etats_des_particules() {
        tauri::async_runtime::block_on(async {
            let pool = seeded_pool().await;
            let old = r#"{"format":"kougakushin","version":3,"exported_at":"","books":[],"lessons":[],
                "items":[],"item_meanings":[],"cards":[],"review_logs":[],"settings":[],
                "particle_usages":[{"id":3,"active":true}],"conjugation_forms":[]}"#;
            let path = temp_file("ancien-v3", old);
            import_file(&pool, &path, "x".into()).await.unwrap();
            let after = repository::snapshot(&pool, "t".into()).await.unwrap();
            // Catalogue gardé (60 emplois, texte corrigé compris), seul l'emploi 3 coché.
            assert_eq!(after.particle_usages.len(), 60);
            let active: Vec<i64> = after
                .particle_usages
                .iter()
                .filter(|p| p.active)
                .map(|p| p.id)
                .collect();
            assert_eq!(active, [3]);
            assert!(after.conjugation_overrides.is_empty());
        });
    }

    // Fichier v5 (d'avant la carte "utilisation") : la carte est créée pour chaque mot.
    #[test]
    fn fichier_v5_recoit_les_cartes_utilisation() {
        tauri::async_runtime::block_on(async {
            let source = seeded_pool().await;
            let mut old = repository::snapshot(&source, "t".into()).await.unwrap();
            old.version = 5;
            old.usage_contexts.clear();
            old.review_logs.retain(|r| r.card_id != 4);
            old.cards.retain(|c| c.direction != "usage");
            let path = temp_file("v5", &serde_json::to_string(&old).unwrap());
            let target = empty_pool().await;
            import_file(&target, &path, "x".into()).await.unwrap();
            let after = repository::snapshot(&target, "t".into()).await.unwrap();
            let usage: Vec<Option<i64>> = after
                .cards
                .iter()
                .filter(|c| c.direction == "usage")
                .map(|c| c.item_id)
                .collect();
            assert_eq!(usage, [Some(1)]); // たべる ; la fiche kanji n'en a pas
        });
    }
}

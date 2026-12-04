// Commandes Tauri du carnet de règles : parties d'un module avec leurs éléments, interrupteur
// "vu en cours" (D137 A), date du jour en japonais.

use std::collections::BTreeMap;

use chrono::{Datelike, Local};
use sqlx::SqlitePool;
use tauri::State;

use super::catalog::{self, Counter, JapaneseDate, NumberBlock, PARTS, RuleElement, RuleModule};
use super::repository;
use crate::cards;
use crate::error::AppError;

// Une partie, envoyée au front : son contenu (catalogue) et son état (base).
#[derive(Debug, serde::Serialize)]
pub(crate) struct RulePartView {
    id: &'static str,
    name: &'static str,
    summary: &'static str,
    lessons: &'static [&'static str],
    counter: Option<Counter>,
    seen: bool,
    // Cartes existantes de la partie : annoncées avant de la décocher (elles seront supprimées).
    card_count: i64,
    elements: Vec<RuleElement>,
    // Défis (D138 A) : 5 dernières réponses de chaque élément, de la plus ancienne à la plus
    // récente (true = juste), et réponses justes / données sur 30 jours.
    recent: BTreeMap<String, Vec<bool>>,
    correct_30d: i64,
    answered_30d: i64,
}

// Nombre de réponses gardées par élément pour les points du carnet.
const RECENT_ANSWERS: usize = 5;

// Contenu d'une partie (catalogue) et son état (base), défis compris.
async fn view(
    pool: &SqlitePool,
    part: &catalog::Part,
    seen: bool,
    rates: &[(String, i64, i64)],
) -> Result<RulePartView, AppError> {
    let mut recent: BTreeMap<String, Vec<bool>> = BTreeMap::new();
    // Réponses lues de la plus récente à la plus ancienne : on garde les 5 premières.
    for (key, correct) in repository::attempts_of_part(pool, part.id).await? {
        let answers = recent.entry(key).or_default();
        if answers.len() < RECENT_ANSWERS {
            answers.push(correct);
        }
    }
    for answers in recent.values_mut() {
        answers.reverse();
    }
    let (correct_30d, answered_30d) = rates
        .iter()
        .find(|(p, _, _)| p == part.id)
        .map_or((0, 0), |(_, c, n)| (*c, *n));
    Ok(RulePartView {
        id: part.id,
        name: part.name,
        summary: part.summary,
        lessons: part.lessons,
        counter: part.counter,
        seen,
        card_count: repository::card_count(pool, part.id).await?,
        elements: catalog::elements(part.id),
        recent,
        correct_30d,
        answered_30d,
    })
}

// Parties d'un module, dans l'ordre du catalogue.
async fn parts_of(pool: &SqlitePool, module: RuleModule) -> Result<Vec<RulePartView>, AppError> {
    let seen = repository::seen_parts(pool).await?;
    let rates = repository::part_rates(pool).await?;
    let mut views = Vec::new();
    for part in PARTS.iter().filter(|p| p.module == module) {
        views.push(view(pool, part, seen.iter().any(|s| s == part.id), &rates).await?);
    }
    Ok(views)
}

// Coche ou décoche une partie et crée ou supprime ses cartes, ensemble ou pas du tout.
async fn change_part_seen(
    pool: &SqlitePool,
    part_id: &str,
    seen: bool,
) -> Result<RulePartView, AppError> {
    let part = catalog::find_part(part_id).ok_or(AppError::NotFound("Partie du carnet"))?;
    let keys: Vec<String> = catalog::elements(part.id)
        .into_iter()
        .map(|e| e.key)
        .collect();
    let mut tx = pool.begin().await?;
    repository::set_seen(&mut tx, part.id, seen).await?;
    cards::sync_rule_part(&mut tx, part.id, &keys, seen).await?;
    // Adjectifs en い ou en な : les cartes sont celles des adjectifs de la base (D144 B).
    if let Some(adjective_type) = catalog::adjective_type_of(part.id) {
        cards::sync_adjective_type(&mut tx, adjective_type, seen).await?;
    }
    tx.commit().await?;
    let rates = repository::part_rates(pool).await?;
    view(pool, part, seen, &rates).await
}

// JS : invoke("list_rule_parts", { module: "calendar" }).
#[tauri::command]
pub(crate) async fn list_rule_parts(
    pool: State<'_, SqlitePool>,
    module: RuleModule,
) -> Result<Vec<RulePartView>, AppError> {
    parts_of(pool.inner(), module).await
}

// JS : invoke("set_rule_part_seen", { part: "calendar.months", seen: true }).
// Décocher supprime les cartes de la partie et leur progression : le front confirme avant.
#[tauri::command]
pub(crate) async fn set_rule_part_seen(
    pool: State<'_, SqlitePool>,
    part: String,
    seen: bool,
) -> Result<RulePartView, AppError> {
    change_part_seen(pool.inner(), &part, seen).await
}

// JS : invoke("get_japanese_date") : la date du jour (heure locale) en japonais.
#[tauri::command]
pub(crate) fn get_japanese_date() -> Result<JapaneseDate, AppError> {
    let today = Local::now().date_naive();
    catalog::japanese_date(
        today.month(),
        today.day(),
        today.weekday().num_days_from_sunday(),
    )
    .ok_or(AppError::InvalidData("date"))
}

// JS : invoke("read_number", { n: 3800 }) : blocs de lecture d'un prix (1 à 99 999).
#[tauri::command]
pub(crate) fn read_number(n: u32) -> Result<Vec<NumberBlock>, AppError> {
    catalog::read_number(n).ok_or(AppError::InvalidData("nombre (1 à 99 999)"))
}

#[cfg(test)]
mod tests {
    use sqlx::SqlitePool;
    use sqlx::sqlite::SqlitePoolOptions;

    use super::super::catalog::RuleModule;
    use super::{change_part_seen, parts_of};
    use crate::error::AppError;

    async fn pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        pool
    }

    async fn rule_cards(pool: &SqlitePool, part: &str) -> i64 {
        sqlx::query_scalar("SELECT COUNT(*) FROM card WHERE rule_key LIKE ? || ':%'")
            .bind(part)
            .fetch_one(pool)
            .await
            .unwrap()
    }

    #[test]
    fn cocher_une_partie_cree_deux_cartes_par_element() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            let parts = parts_of(&pool, RuleModule::Calendar).await.unwrap();
            assert_eq!(parts.len(), 3);
            assert!(parts.iter().all(|p| !p.seen));

            let months = change_part_seen(&pool, "calendar.months", true)
                .await
                .unwrap();
            assert!(months.seen);
            assert_eq!(months.elements.len(), 12);
            assert_eq!(rule_cards(&pool, "calendar.months").await, 24);
            // Recocher ne duplique rien ; les autres parties n'ont pas de carte.
            change_part_seen(&pool, "calendar.months", true)
                .await
                .unwrap();
            assert_eq!(rule_cards(&pool, "calendar.months").await, 24);
            assert_eq!(rule_cards(&pool, "calendar.days").await, 0);
            let parts = parts_of(&pool, RuleModule::Calendar).await.unwrap();
            assert_eq!(
                parts.iter().map(|p| p.seen).collect::<Vec<_>>(),
                [true, false, false]
            );

            // Décocher supprime les cartes et leur historique.
            sqlx::query(
                "INSERT INTO review_log (card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
                 SELECT id, 3, 0, 0, 1, datetime('now') FROM card",
            )
            .execute(&pool)
            .await
            .unwrap();
            change_part_seen(&pool, "calendar.months", false)
                .await
                .unwrap();
            assert_eq!(rule_cards(&pool, "calendar.months").await, 0);
            let logs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM review_log")
                .fetch_one(&pool)
                .await
                .unwrap();
            assert_eq!(logs, 0);
        });
    }

    #[test]
    fn decocher_une_partie_ne_touche_pas_a_sa_voisine() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            // "numbers.units" ne doit pas emporter une partie dont l'id commence pareil.
            change_part_seen(&pool, "numbers.units", true)
                .await
                .unwrap();
            change_part_seen(&pool, "numbers.tens", true).await.unwrap();
            change_part_seen(&pool, "numbers.units", false)
                .await
                .unwrap();
            assert_eq!(rule_cards(&pool, "numbers.units").await, 0);
            assert_eq!(rule_cards(&pool, "numbers.tens").await, 20);
        });
    }

    async fn adjective_cards(pool: &SqlitePool) -> Vec<(i64, String)> {
        sqlx::query_as(
            "SELECT item_id, form FROM card WHERE direction = 'conjugation' ORDER BY item_id, form",
        )
        .fetch_all(pool)
        .await
        .unwrap()
    }

    #[test]
    fn cocher_un_type_d_adjectif_cree_les_cartes_de_ses_adjectifs() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            sqlx::query(
                "INSERT INTO lesson (id, title, date) VALUES (1, 'L1', '2026-11-18');
                 INSERT INTO item (id, lesson_id, kind, kana, meaning, word_type) VALUES
                   (1, 1, 'vocab', 'たかい', 'cher', 'i_adjective'),
                   (2, 1, 'vocab', 'しずか', 'calme', 'na_adjective'),
                   (3, 1, 'vocab', 'ねこ', 'chat', 'noun');",
            )
            .execute(&pool)
            .await
            .unwrap();

            let part = change_part_seen(&pool, "adjectives.i", true).await.unwrap();
            assert_eq!(part.card_count, 4);
            let cards = adjective_cards(&pool).await;
            assert_eq!(cards.len(), 4);
            assert!(cards.iter().all(|(item, _)| *item == 1));

            // Le nom + です : des cartes de règle (4 fins, deux sens).
            let noun = change_part_seen(&pool, "adjectives.noun", true)
                .await
                .unwrap();
            assert_eq!(noun.card_count, 8);

            let part = change_part_seen(&pool, "adjectives.i", false)
                .await
                .unwrap();
            assert_eq!(part.card_count, 0);
            assert!(adjective_cards(&pool).await.is_empty());
        });
    }

    #[test]
    fn partie_inconnue() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            let result = change_part_seen(&pool, "calendar", true).await;
            assert!(matches!(result, Err(AppError::NotFound(_))));
        });
    }
}

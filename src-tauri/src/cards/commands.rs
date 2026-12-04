// Commandes Tauri de révision : constituer une session, enregistrer une note.
// La logique est dans des fonctions qui reçoivent `now`, pour être testable à une date fixée.

use chrono::{DateTime, Utc};
use sqlx::{SqliteConnection, SqlitePool};
use tauri::State;

use super::model::{
    KanjiProgress, ReviewRating, ReviewResult, ReviewSession, SessionRow, SessionScope,
    start_of_local_day, to_db_date,
};
use super::repository;
use crate::error::AppError;
use crate::settings;

// Cartes à réviser maintenant, puis les nouvelles dans la limite du jour (réglage),
// augmentée de `extra_new` quand l'utilisatrice demande "N nouvelles de plus".
pub(super) async fn build_session(
    pool: &SqlitePool,
    scope: SessionScope,
    extra_new: i64,
    now: DateTime<Utc>,
) -> Result<ReviewSession, AppError> {
    if extra_new < 0 {
        return Err(AppError::Validation(
            "Le nombre de cartes supplémentaires ne peut pas être négatif",
        ));
    }
    let to_review = repository::find_to_review(pool, scope, &to_db_date(now)).await?;

    let per_day = settings::load(pool).await?.new_cards_per_day;
    let since = to_db_date(start_of_local_day(now));
    let already_new = repository::count_new_reviewed_since(pool, &since).await?;
    let remaining_new = (per_day + extra_new - already_new).max(0);
    let new = repository::find_new(pool, scope, remaining_new).await?;

    // Reste-t-il des nouvelles cartes au-delà de celles proposées ? (bouton "N de plus")
    let more_new_available = repository::count_new(pool, scope).await? > new.len() as i64;

    // chain : les cartes à réviser d'abord, puis les nouvelles.
    // flatten : écarte les None (cartes de conjugaison d'un verbe non conjugable).
    let cards = to_review
        .into_iter()
        .chain(new)
        .map(SessionRow::into_review_card)
        .collect::<Result<Vec<_>, _>>()?
        .into_iter()
        .flatten()
        .collect();

    Ok(ReviewSession {
        cards,
        more_new_available,
    })
}

// Planifie la carte avec FSRS selon la note et l'enregistre, dans la transaction de
// l'appelant. Renvoie la nouvelle date de révision et l'id de la ligne d'historique.
// Sert aussi aux cartes "utilisation", notées après une traduction (D108 A).
pub(crate) async fn rate_card(
    conn: &mut SqliteConnection,
    card_id: i64,
    rating: ReviewRating,
    now: DateTime<Utc>,
) -> Result<(String, i64), AppError> {
    let row = repository::find_fsrs_state(&mut *conn, card_id)
        .await?
        .ok_or(AppError::NotFound("Carte"))?;
    let info = rs_fsrs::FSRS::default().next(row.to_fsrs(now)?, now, rating.to_fsrs());
    let log_id = repository::save_review(&mut *conn, card_id, &info).await?;
    Ok((to_db_date(info.card.due), log_id)) // `due` : nom du champ dans rs_fsrs
}

// Planifie la carte avec FSRS selon la note, puis enregistre le tout en une transaction.
pub(super) async fn apply_review(
    pool: &SqlitePool,
    card_id: i64,
    rating: ReviewRating,
    now: DateTime<Utc>,
) -> Result<ReviewResult, AppError> {
    let mut tx = pool.begin().await?;
    let (next_review_at, _) = rate_card(&mut tx, card_id, rating, now).await?;
    tx.commit().await?;
    Ok(ReviewResult { next_review_at })
}

// JS : invoke("get_review_session", { lessonId: 3, bookId: null, topicId: null, extraNew: 10,
// kanjiOnly: false, rulesOnly: false }) ; tous facultatifs. Plusieurs portées à la fois :
// refusé, la session porte sur une seule. kanjiOnly : session de l'onglet Kanji (D70 B).
// rulesOnly : cartes du carnet de règles seulement (D140 A). La limite de nouvelles cartes
// par jour reste commune à toutes les cartes (D72 A).
#[tauri::command]
pub(crate) async fn get_review_session(
    pool: State<'_, SqlitePool>,
    lesson_id: Option<i64>,
    book_id: Option<i64>,
    topic_id: Option<i64>,
    extra_new: Option<i64>,
    kanji_only: Option<bool>,
    rules_only: Option<bool>,
) -> Result<ReviewSession, AppError> {
    let kanji_only = kanji_only.unwrap_or(false);
    let rules_only = rules_only.unwrap_or(false);
    let chosen = [lesson_id, book_id, topic_id]
        .iter()
        .filter(|id| id.is_some())
        .count();
    if chosen > 1 {
        return Err(AppError::Validation(
            "Choisis une seule portée : une leçon, un topic ou un manuel",
        ));
    }
    // Les kanji se combinent avec une leçon (onglet Kanji, D119 A) ; le carnet, avec rien.
    if rules_only && (chosen > 0 || kanji_only) {
        return Err(AppError::Validation(
            "Le carnet de règles se révise seul, sans leçon ni kanji",
        ));
    }
    let scope = SessionScope {
        lesson_id,
        book_id,
        topic_id,
        kanji_only,
        rules_only,
    };
    build_session(pool.inner(), scope, extra_new.unwrap_or(0), Utc::now()).await
}

// JS : invoke("list_kanji_progress") : grille de l'onglet Kanji (D70 B), toutes les fiches.
#[tauri::command]
pub(crate) async fn list_kanji_progress(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<KanjiProgress>, AppError> {
    let rows = repository::find_kanji_progress(pool.inner(), &to_db_date(Utc::now())).await?;
    Ok(rows.into_iter().map(KanjiProgress::from).collect())
}

// JS : invoke("review_card", { cardId: 12, rating: "good" }).
#[tauri::command]
pub(crate) async fn review_card(
    pool: State<'_, SqlitePool>,
    card_id: i64,
    rating: ReviewRating,
) -> Result<ReviewResult, AppError> {
    apply_review(pool.inner(), card_id, rating, Utc::now()).await
}

#[cfg(test)]
mod tests {
    use chrono::{DateTime, Duration, TimeZone, Utc};
    use sqlx::SqlitePool;
    use sqlx::sqlite::SqlitePoolOptions;

    use super::super::model::{KanjiProgress, ReviewRating, SessionScope};
    use super::{apply_review, build_session};
    use crate::error::AppError;

    // Midi UTC : loin de minuit, le "jour" local est le même en France.
    fn noon() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 11, 22, 12, 0, 0).unwrap()
    }

    // Base en mémoire : `count` mots actifs (2 cartes nouvelles chacun) + 1 mot inactif.
    async fn pool_with_words(count: i64) -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        sqlx::query("INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-18')")
            .execute(&pool)
            .await
            .unwrap();
        for n in 0..=count {
            let active = if n < count { 1 } else { 0 }; // le dernier est inactif
            sqlx::query(
                "INSERT INTO item (lesson_id, kind, active, kana, meaning) VALUES (1, 'vocab', ?, 'た', 'x')",
            )
            .bind(active)
            .execute(&pool)
            .await
            .unwrap();
        }
        sqlx::query(
            "INSERT INTO item_meaning (item_id, position, meaning) SELECT id, 0, meaning FROM item;
             INSERT INTO card (item_id, direction) SELECT id, 'fr_jp' FROM item;
             INSERT INTO card (item_id, direction) SELECT id, 'jp_fr' FROM item;",
        )
        .execute(&pool)
        .await
        .unwrap();
        pool
    }

    // Ids des cartes proposées, dans l'ordre.
    async fn session_ids(pool: &SqlitePool, now: DateTime<Utc>) -> Vec<i64> {
        build_session(pool, SessionScope::default(), 0, now)
            .await
            .unwrap()
            .cards
            .into_iter()
            .map(|card| {
                serde_json::to_value(card).unwrap()["card_id"]
                    .as_i64()
                    .unwrap()
            })
            .collect()
    }

    #[test]
    fn nouvelles_cartes_limitees_a_10_par_jour_et_elements_inactifs_exclus() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(6).await; // 12 cartes actives, 2 inactives
            let ids = session_ids(&pool, noon()).await;
            assert_eq!(ids.len(), 10);
            // Les cartes du mot inactif (item 7 => cartes 7 et 14) ne sont jamais proposées.
            assert!(!ids.contains(&7) && !ids.contains(&14));
        });
    }

    #[test]
    fn une_revision_planifie_la_carte_et_consomme_le_quota_du_jour() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(6).await;
            let result = apply_review(&pool, 1, ReviewRating::Good, noon())
                .await
                .unwrap();
            assert!(
                serde_json::to_value(&result).unwrap()["next_review_at"]
                    .as_str()
                    .unwrap()
                    > "2026-11-22 12:00:00"
            );

            let (state, reps): (i64, i64) =
                sqlx::query_as("SELECT state, reps FROM card WHERE id = 1")
                    .fetch_one(&pool)
                    .await
                    .unwrap();
            assert_ne!(state, 0); // n'est plus nouvelle
            assert_eq!(reps, 1);
            let logs: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM review_log WHERE card_id = 1 AND state = 0",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(logs, 1);

            // Une nouvelle carte vue aujourd'hui : il en reste 9 à proposer, sans la carte 1.
            let ids = session_ids(&pool, noon() + Duration::seconds(1)).await;
            assert_eq!(ids.len(), 9);
            assert!(!ids.contains(&1));
        });
    }

    #[test]
    fn a_revoir_ramene_la_carte_dans_les_cartes_dues() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(1).await;
            apply_review(&pool, 1, ReviewRating::Again, noon())
                .await
                .unwrap();
            // Le lendemain, elle est à réviser : proposée en premier, avant les nouvelles.
            let ids = session_ids(&pool, noon() + Duration::days(1)).await;
            assert_eq!(ids.first(), Some(&1));
        });
    }

    #[test]
    fn bouton_n_nouvelles_de_plus() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(6).await; // 12 nouvelles cartes actives
            let session = build_session(&pool, SessionScope::default(), 0, noon())
                .await
                .unwrap();
            assert_eq!(session.cards.len(), 10);
            assert!(session.more_new_available);

            let more = build_session(&pool, SessionScope::default(), 10, noon())
                .await
                .unwrap();
            assert_eq!(more.cards.len(), 12); // limite 20, seulement 12 disponibles
            assert!(!more.more_new_available);

            assert!(
                build_session(&pool, SessionScope::default(), -1, noon())
                    .await
                    .is_err()
            );
        });
    }

    #[test]
    fn session_limitee_a_une_lecon_ou_a_un_manuel() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(2).await; // leçon 1 sans manuel : 4 cartes actives
            // Manuel 1 > leçon 2 > un mot actif (item 4) et ses 2 cartes.
            sqlx::raw_sql(
                "INSERT INTO book (title) VALUES ('Marugoto A1');
                 INSERT INTO lesson (title, date, book_id) VALUES ('L2', '2026-11-19', 1);
                 INSERT INTO item (lesson_id, kind, kana, meaning) VALUES (2, 'vocab', 'み', 'y');
                 INSERT INTO item_meaning (item_id, position, meaning) VALUES (4, 0, 'y');
                 INSERT INTO card (item_id, direction) VALUES (4, 'fr_jp'), (4, 'jp_fr');",
            )
            .execute(&pool)
            .await
            .unwrap();

            let count = |scope: SessionScope| {
                let pool = pool.clone();
                async move {
                    build_session(&pool, scope, 0, noon())
                        .await
                        .unwrap()
                        .cards
                        .len()
                }
            };
            let book = SessionScope {
                book_id: Some(1),
                ..SessionScope::default()
            };
            let lesson = SessionScope {
                lesson_id: Some(1),
                ..SessionScope::default()
            };
            assert_eq!(count(book).await, 2);
            assert_eq!(count(lesson).await, 4);
            assert_eq!(count(SessionScope::default()).await, 6);

            // Topic 1 du manuel 1 : contient la leçon 2 ; topic 2 vide.
            sqlx::raw_sql(
                "INSERT INTO topic (book_id, number, title) VALUES (1, 1, 'にほんご'), (1, 2, 'わたし');
                 UPDATE lesson SET topic_id = 1 WHERE id = 2;",
            )
            .execute(&pool)
            .await
            .unwrap();
            let topic = |id| SessionScope {
                topic_id: Some(id),
                ..SessionScope::default()
            };
            assert_eq!(count(topic(1)).await, 2);
            assert_eq!(count(topic(2)).await, 0);
        });
    }

    #[test]
    fn session_kanji_seulement_et_etat_de_la_grille() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(1).await; // un mot actif : 2 cartes nouvelles
            sqlx::raw_sql(
                "INSERT INTO item (lesson_id, kind, kanji, meaning, on_readings)
                     VALUES (1, 'kanji', '食', 'manger', 'ショク');
                 INSERT INTO item_meaning (item_id, position, meaning) VALUES (3, 0, 'manger');
                 INSERT INTO card (item_id, direction)
                     VALUES (3, 'kanji_meaning'), (3, 'kanji_readings');",
            )
            .execute(&pool)
            .await
            .unwrap();

            // Session de l'onglet Kanji : seulement les 2 cartes du kanji.
            let kanji_only = SessionScope {
                kanji_only: true,
                ..SessionScope::default()
            };
            let session = build_session(&pool, kanji_only, 0, noon()).await.unwrap();
            assert_eq!(session.cards.len(), 2);
            let json = serde_json::to_value(&session.cards).unwrap();
            assert!(json.as_array().unwrap().iter().all(|c| {
                c["direction"].as_str().unwrap().starts_with("kanji_") && c["kanji"] == "食"
            }));
            // Session de l'onglet Réviser : mots et kanji mêlés.
            let all = build_session(&pool, SessionScope::default(), 0, noon())
                .await
                .unwrap();
            assert_eq!(all.cards.len(), 4);

            // Grille : nouveau, puis en cours après une révision, puis dû plus tard.
            let status = |now: DateTime<Utc>| {
                let pool = pool.clone();
                async move {
                    let rows = super::super::repository::find_kanji_progress(
                        &pool,
                        &super::super::model::to_db_date(now),
                    )
                    .await
                    .unwrap();
                    let progress: Vec<KanjiProgress> = rows.into_iter().map(Into::into).collect();
                    serde_json::to_value(&progress).unwrap()[0]["status"].clone()
                }
            };
            assert_eq!(status(noon()).await, "new");
            // Lectures de la fiche, renseignées ou non.
            let rows = super::super::repository::find_kanji_progress(&pool, "2026-11-22 12:00:00")
                .await
                .unwrap();
            let json = serde_json::to_value(KanjiProgress::from(rows.into_iter().next().unwrap()))
                .unwrap();
            assert_eq!(
                (json["on_readings"].clone(), json["kun_readings"].clone()),
                ("ショク".into(), serde_json::Value::Null)
            );
            let card_id: i64 =
                sqlx::query_scalar("SELECT id FROM card WHERE direction = 'kanji_meaning'")
                    .fetch_one(&pool)
                    .await
                    .unwrap();
            apply_review(&pool, card_id, ReviewRating::Good, noon())
                .await
                .unwrap();
            assert_eq!(status(noon()).await, "learning");
            assert_eq!(status(noon() + Duration::days(60)).await, "due");
        });
    }

    #[test]
    fn carte_de_conjugaison_dans_la_session() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(0).await; // un seul mot, inactif : aucune carte proposée
            // Verbe たべる (食べる) avec sa carte ます, et un "verbe" non conjugable avec une carte
            // ます incohérente (ex. fichier importé) : écartée sans bloquer la session.
            sqlx::raw_sql(
                "INSERT INTO item (lesson_id, kind, kana, kanji, meaning, word_type)
                     VALUES (1, 'vocab', 'たべる', '食べる', 'manger', 'ru_verb'),
                            (1, 'vocab', 'たべ', NULL, 'x', 'ru_verb');
                 INSERT INTO item_meaning (item_id, position, meaning)
                     VALUES (2, 0, 'manger'), (3, 0, 'x');
                 INSERT INTO card (item_id, direction, form)
                     VALUES (2, 'conjugation', 'masu'), (3, 'conjugation', 'masu');",
            )
            .execute(&pool)
            .await
            .unwrap();

            let session = build_session(&pool, SessionScope::default(), 0, noon())
                .await
                .unwrap();
            assert_eq!(session.cards.len(), 1);
            let card = serde_json::to_value(&session.cards[0]).unwrap();
            assert_eq!(card["direction"], "conjugation");
            assert_eq!(card["conjugation"]["form"], "masu");
            assert_eq!(card["conjugation"]["question_kanji"], "食べる");
            assert_eq!(card["conjugation"]["answer_kana"], "たべます");
            assert_eq!(card["conjugation"]["answer_kanji"], "食べます");
        });
    }

    #[test]
    fn carte_inconnue() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(1).await;
            let error = apply_review(&pool, 999, ReviewRating::Good, noon()).await;
            assert!(matches!(error, Err(AppError::NotFound("Carte"))));
        });
    }

    // D108 A : une carte "utilisation" ne sort jamais dans Réviser, et sa première note (après
    // une traduction) n'entame pas la limite de nouvelles cartes du jour.
    #[test]
    fn carte_utilisation_hors_de_reviser() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO setting (key, value) VALUES ('new_cards_per_day', '2');
                 INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-18');
                 INSERT INTO item (lesson_id, kind, kana, meaning) VALUES (1, 'vocab', 'いぬ', 'chien');
                 INSERT INTO item_meaning (item_id, position, meaning) VALUES (1, 0, 'chien');
                 INSERT INTO card (item_id, direction) VALUES (1, 'fr_jp'), (1, 'jp_fr'), (1, 'usage');",
            )
            .execute(&pool)
            .await
            .unwrap();
            let usage_id: i64 = sqlx::query_scalar("SELECT id FROM card WHERE direction = 'usage'")
                .fetch_one(&pool)
                .await
                .unwrap();
            apply_review(&pool, usage_id, ReviewRating::Again, noon())
                .await
                .unwrap();

            // Notée "À revoir", elle est due tout de suite, mais n'est pas proposée ; les 2
            // nouvelles cartes du jour restent disponibles.
            let later = noon() + Duration::hours(1);
            let session = build_session(&pool, SessionScope::default(), 0, later)
                .await
                .unwrap();
            assert_eq!(session.cards.len(), 2);
            assert!(!session.more_new_available);
        });
    }

    // D140 A : cartes du carnet mêlées aux mots sans portée, seules avec rules_only, exclues
    // avec une leçon ; une règle disparue du catalogue est écartée sans bloquer la session.
    #[test]
    fn cartes_du_carnet_dans_la_session() {
        tauri::async_runtime::block_on(async {
            let pool = pool_with_words(1).await; // un mot actif : 2 cartes nouvelles
            sqlx::raw_sql(
                "INSERT INTO card (rule_key, direction) VALUES
                     ('calendar.months:4', 'rule_produce'),
                     ('calendar.months:4', 'rule_recognize'),
                     ('calendar.months:99', 'rule_produce');",
            )
            .execute(&pool)
            .await
            .unwrap();
            let session = |scope: SessionScope| {
                let pool = pool.clone();
                async move {
                    let cards = build_session(&pool, scope, 0, noon()).await.unwrap().cards;
                    serde_json::to_value(&cards).unwrap()
                }
            };

            let all = session(SessionScope::default()).await;
            assert_eq!(all.as_array().unwrap().len(), 4); // 2 du mot + 2 d'avril

            let rules = session(SessionScope {
                rules_only: true,
                ..SessionScope::default()
            })
            .await;
            let rules = rules.as_array().unwrap();
            assert_eq!(rules.len(), 2);
            let produce = &rules[0];
            assert_eq!(produce["direction"], "rule_produce");
            assert_eq!(produce["item_id"], serde_json::Value::Null);
            assert_eq!(produce["rule"]["part_name"], "Les mois");
            assert_eq!(produce["rule"]["prompt"], "avril");
            assert_eq!(produce["rule"]["kana"], "しがつ");
            assert_eq!(produce["rule"]["written"], "四月");
            assert_eq!(produce["rule"]["irregular"], true);

            let lesson = session(SessionScope {
                lesson_id: Some(1),
                ..SessionScope::default()
            })
            .await;
            assert_eq!(lesson.as_array().unwrap().len(), 2);
            let kanji = session(SessionScope {
                kanji_only: true,
                ..SessionScope::default()
            })
            .await;
            assert!(kanji.as_array().unwrap().is_empty());

            // Une révision du carnet est planifiée comme les autres et compte dans la limite
            // des nouvelles cartes du jour (D72 A) : 10 - 1 = 9 restantes, il en reste 3.
            let card_id: i64 = sqlx::query_scalar(
                "SELECT id FROM card WHERE rule_key = 'calendar.months:4' AND direction = 'rule_produce'",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            apply_review(&pool, card_id, ReviewRating::Good, noon())
                .await
                .unwrap();
            let later = build_session(&pool, SessionScope::default(), 0, noon())
                .await
                .unwrap();
            assert_eq!(later.cards.len(), 3);
        });
    }
}

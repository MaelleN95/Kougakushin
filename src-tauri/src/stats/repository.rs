// Requêtes des statistiques : lecture seule.

use sqlx::SqlitePool;

use super::model::{CardProgress, ItemRow, ReviewRow, UsageSentence};

// Mots et fiches kanji (actifs ou non), dans l'ordre des leçons puis de saisie.
pub(super) async fn find_items(pool: &SqlitePool) -> Result<Vec<ItemRow>, sqlx::Error> {
    sqlx::query_as::<_, ItemRow>(
        r#"
        SELECT i.id, i.kind, i.kana, i.kanji, i.lesson_id, i.active,
               (SELECT json_group_array(m.meaning ORDER BY m.position)
                FROM item_meaning m WHERE m.item_id = i.id) AS meanings
        FROM item i
        WHERE i.kind IN ('vocab', 'kanji')
        ORDER BY i.lesson_id, i.id
        "#,
    )
    .fetch_all(pool)
    .await
}

// Cartes de ces éléments, avec ce que l'historique en dit.
// review_log.state est l'état AVANT la révision : 2 = la carte était en révision.
pub(super) async fn find_cards(pool: &SqlitePool) -> Result<Vec<CardProgress>, sqlx::Error> {
    sqlx::query_as::<_, CardProgress>(
        r#"
        SELECT c.item_id, c.direction, c.form, c.state, c.stability, c.next_review_at, c.reps,
               EXISTS (SELECT 1 FROM review_log r
                       WHERE r.card_id = c.id AND r.state = 2 AND r.rating >= 2) AS real_recall,
               EXISTS (SELECT 1 FROM review_log r
                       WHERE r.card_id = c.id AND r.rating >= 2) AS has_success,
               (SELECT ifnull(MAX(r.scheduled_days), 0) FROM review_log r
                WHERE r.card_id = c.id) AS max_interval,
               (SELECT COUNT(*) FROM review_log r
                WHERE r.card_id = c.id AND r.rating = 1) AS again_count,
               (SELECT json_group_array(rating) FROM (
                    SELECT r.rating FROM review_log r
                    WHERE r.card_id = c.id
                    ORDER BY r.id DESC
                    LIMIT 5
               )) AS recent_ratings
        FROM card c
        JOIN item i ON i.id = c.item_id
        WHERE i.kind IN ('vocab', 'kanji')
        ORDER BY c.item_id, c.id
        "#,
    )
    .fetch_all(pool)
    .await
}

// Tout l'historique des révisions (date, note, état d'avant) : la série peut remonter loin.
// Les notes "utilisation" (traductions, D108 A) n'en font pas partie : le taux de réussite et
// le nombre de révisions restent ceux de Réviser. Les traductions comptent à part
// (find_sentence_times) pour la régularité.
pub(super) async fn find_reviews(pool: &SqlitePool) -> Result<Vec<ReviewRow>, sqlx::Error> {
    sqlx::query_as::<_, ReviewRow>(
        "SELECT r.reviewed_at, r.rating, r.state FROM review_log r
         JOIN card c ON c.id = r.card_id
         WHERE c.direction <> 'usage'
         ORDER BY r.reviewed_at",
    )
    .fetch_all(pool)
    .await
}

// Moments des phrases traduites qui ont noté au moins un mot : les notes d'une même phrase
// partagent leur date (enregistrées ensemble), d'où le DISTINCT. Une phrase sans aucun mot
// noté (tous inconnus ou homonymes) ne laisse pas de trace.
pub(super) async fn find_sentence_times(pool: &SqlitePool) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT DISTINCT r.reviewed_at FROM review_log r
         JOIN card c ON c.id = r.card_id
         WHERE c.direction = 'usage'
         ORDER BY r.reviewed_at",
    )
    .fetch_all(pool)
    .await
}

// Phrases où un mot a servi, la plus récente d'abord (D114 A).
pub(super) async fn find_usage_sentences(
    pool: &SqlitePool,
    item_id: i64,
) -> Result<Vec<UsageSentence>, sqlx::Error> {
    sqlx::query_as::<_, UsageSentence>(
        r#"
        SELECT r.reviewed_at, r.rating, u.french, u.answer, u.correction, u.verdict
        FROM usage_context u
        JOIN review_log r ON r.id = u.review_log_id
        JOIN card c ON c.id = r.card_id
        WHERE c.item_id = ?
        ORDER BY r.id DESC
        "#,
    )
    .bind(item_id)
    .fetch_all(pool)
    .await
}

// Cartes déjà vues d'éléments actifs ou du carnet de règles (D141 A), à revoir maintenant dans
// Réviser (`now` au format de la base). Les cartes "utilisation" ne passent jamais par
// Réviser : elles ne comptent pas.
pub(super) async fn count_due(pool: &SqlitePool, now: &str) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        r#"
        SELECT COUNT(*)
        FROM card c
        LEFT JOIN item i ON i.id = c.item_id
        WHERE (i.active = 1 OR c.rule_key IS NOT NULL)
          AND c.state <> 0 AND c.next_review_at <= ?1
          AND c.direction <> 'usage'
        "#,
    )
    .bind(now)
    .fetch_one(pool)
    .await
}

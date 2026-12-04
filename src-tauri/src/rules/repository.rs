// Accès SQL du carnet : parties cochées "vu en cours" (table rule_part_seen).

use sqlx::{SqliteConnection, SqlitePool};

use super::catalog::{PARTS, adjective_type_of};
use crate::conjugation::AdjectiveType;

// Identifiants des parties cochées.
pub(super) async fn seen_parts(pool: &SqlitePool) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar("SELECT part FROM rule_part_seen ORDER BY part")
        .fetch_all(pool)
        .await
}

// Coche ou décoche une partie. Cocher une partie déjà cochée garde sa date.
pub(super) async fn set_seen(
    conn: &mut SqliteConnection,
    part: &str,
    seen: bool,
) -> Result<(), sqlx::Error> {
    if seen {
        sqlx::query("INSERT INTO rule_part_seen (part) VALUES (?) ON CONFLICT DO NOTHING")
            .bind(part)
            .execute(conn)
            .await?;
    } else {
        sqlx::query("DELETE FROM rule_part_seen WHERE part = ?")
            .bind(part)
            .execute(conn)
            .await?;
    }
    Ok(())
}

// Types d'adjectifs cochés dans le carnet (D144 B) : leurs adjectifs ont des cartes de
// formes polies. Lu par `cards` à chaque enregistrement d'un mot.
pub(crate) async fn known_adjective_types(
    conn: &mut SqliteConnection,
) -> Result<Vec<AdjectiveType>, sqlx::Error> {
    let seen: Vec<String> = sqlx::query_scalar(
        "SELECT part FROM rule_part_seen WHERE part IN ('adjectives.i', 'adjectives.na')",
    )
    .fetch_all(conn)
    .await?;
    Ok(PARTS
        .iter()
        .filter(|p| seen.iter().any(|s| s == p.id))
        .filter_map(|p| adjective_type_of(p.id))
        .collect())
}

// Nombre de cartes d'une partie : cartes de règle, ou cartes des adjectifs de son type.
pub(super) async fn card_count(pool: &SqlitePool, part: &str) -> Result<i64, sqlx::Error> {
    match adjective_type_of(part) {
        Some(adjective_type) => {
            sqlx::query_scalar(
                "SELECT COUNT(*) FROM card c JOIN item i ON i.id = c.item_id
                 WHERE c.direction = 'conjugation' AND substr(c.form, 1, 4) = 'adj_'
                   AND i.word_type = ?",
            )
            .bind(adjective_type.as_str())
            .fetch_one(pool)
            .await
        }
        None => {
            sqlx::query_scalar(
                "SELECT COUNT(*) FROM card WHERE substr(rule_key, 1, length(?1) + 1) = ?1 || ':'",
            )
            .bind(part)
            .fetch_one(pool)
            .await
        }
    }
}

// --- Défis (D138 A) ---

// Une réponse à enregistrer : élément, partie, juste ou non, réponse choisie.
pub(super) struct AttemptRow<'a> {
    pub(super) key: &'a str,
    pub(super) part: &'a str,
    pub(super) correct: bool,
    pub(super) given: &'a str,
}

// Enregistre une partie de défi et ses réponses ; renvoie son id.
pub(super) async fn save_run(
    conn: &mut SqliteConnection,
    challenge: &str,
    score: i64,
    best_streak: i64,
    attempts: &[AttemptRow<'_>],
) -> Result<i64, sqlx::Error> {
    let run_id: i64 = sqlx::query_scalar(
        "INSERT INTO challenge_run (challenge, score, answered, best_streak)
         VALUES (?, ?, ?, ?) RETURNING id",
    )
    .bind(challenge)
    .bind(score)
    .bind(attempts.len() as i64)
    .bind(best_streak)
    .fetch_one(&mut *conn)
    .await?;
    for a in attempts {
        sqlx::query(
            "INSERT INTO challenge_attempt (run_id, element_key, part, correct, given)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(run_id)
        .bind(a.key)
        .bind(a.part)
        .bind(a.correct)
        .bind(a.given)
        .execute(&mut *conn)
        .await?;
    }
    Ok(run_id)
}

// Record (meilleur score) de chaque défi déjà joué.
pub(super) async fn records(pool: &SqlitePool) -> Result<Vec<(String, i64)>, sqlx::Error> {
    sqlx::query_as("SELECT challenge, MAX(score) FROM challenge_run GROUP BY challenge")
        .fetch_all(pool)
        .await
}

// Éléments ratés à leur dernière réponse : le défi "Mes erreurs" les pose en premier.
pub(super) async fn failed_keys(pool: &SqlitePool) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT a.element_key FROM challenge_attempt a
         WHERE a.correct = 0
           AND a.id = (SELECT MAX(b.id) FROM challenge_attempt b
                       WHERE b.element_key = a.element_key)
         ORDER BY a.element_key",
    )
    .fetch_all(pool)
    .await
}

// Réponses justes et données par partie sur les 30 derniers jours.
pub(super) async fn part_rates(pool: &SqlitePool) -> Result<Vec<(String, i64, i64)>, sqlx::Error> {
    sqlx::query_as(
        "SELECT part, SUM(correct), COUNT(*) FROM challenge_attempt
         WHERE answered_at >= datetime('now', '-30 days')
         GROUP BY part",
    )
    .fetch_all(pool)
    .await
}

// Réponses aux éléments d'une partie, de la plus récente à la plus ancienne par élément.
pub(super) async fn attempts_of_part(
    pool: &SqlitePool,
    part: &str,
) -> Result<Vec<(String, bool)>, sqlx::Error> {
    sqlx::query_as(
        "SELECT element_key, correct FROM challenge_attempt WHERE part = ?
         ORDER BY element_key, id DESC",
    )
    .bind(part)
    .fetch_all(pool)
    .await
}

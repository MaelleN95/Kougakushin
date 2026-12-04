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

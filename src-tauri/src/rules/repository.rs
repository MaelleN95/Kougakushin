// Accès SQL du carnet : parties cochées "vu en cours" (table rule_part_seen).

use sqlx::{SqliteConnection, SqlitePool};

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

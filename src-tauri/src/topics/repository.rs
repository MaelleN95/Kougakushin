// Accès SQL aux topics. Renvoie les erreurs sqlx telles quelles.

use sqlx::{Executor, Sqlite, SqlitePool};

use super::model::Topic;

// Tous les topics, par manuel puis par numéro.
pub(super) async fn find_all(pool: &SqlitePool) -> Result<Vec<Topic>, sqlx::Error> {
    sqlx::query_as::<_, Topic>(
        "SELECT id, book_id, number, title, created_at FROM topic ORDER BY book_id, number",
    )
    .fetch_all(pool)
    .await
}

// Manuel d'un topic ; None si le topic n'existe pas.
pub(crate) async fn find_book_id<'c, E>(executor: E, id: i64) -> Result<Option<i64>, sqlx::Error>
where
    E: Executor<'c, Database = Sqlite>,
{
    sqlx::query_scalar("SELECT book_id FROM topic WHERE id = ?")
        .bind(id)
        .fetch_optional(executor)
        .await
}

pub(super) async fn insert(
    pool: &SqlitePool,
    book_id: i64,
    number: i64,
    title: &str,
) -> Result<Topic, sqlx::Error> {
    sqlx::query_as::<_, Topic>(
        "INSERT INTO topic (book_id, number, title) VALUES (?, ?, ?)
         RETURNING id, book_id, number, title, created_at",
    )
    .bind(book_id)
    .bind(number)
    .bind(title)
    .fetch_one(pool)
    .await
}

// Renumérote ou renomme un topic ; None si l'id n'existe pas.
pub(super) async fn update(
    pool: &SqlitePool,
    id: i64,
    number: i64,
    title: &str,
) -> Result<Option<Topic>, sqlx::Error> {
    sqlx::query_as::<_, Topic>(
        "UPDATE topic SET number = ?, title = ? WHERE id = ?
         RETURNING id, book_id, number, title, created_at",
    )
    .bind(number)
    .bind(title)
    .bind(id)
    .fetch_optional(pool)
    .await
}

// Supprime un topic ; false si l'id n'existe pas.
pub(super) async fn delete(pool: &SqlitePool, id: i64) -> Result<bool, sqlx::Error> {
    let result = sqlx::query("DELETE FROM topic WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(result.rows_affected() > 0)
}

#[cfg(test)]
mod tests {
    use crate::error::{is_foreign_key_violation, is_unique_violation};

    async fn pool() -> sqlx::SqlitePool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        sqlx::raw_sql("INSERT INTO book (title) VALUES ('Marugoto A1'), ('Genki');")
            .execute(&pool)
            .await
            .unwrap();
        pool
    }

    async fn insert_lesson(
        pool: &sqlx::SqlitePool,
        book_id: Option<i64>,
        topic_id: Option<i64>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO lesson (title, date, book_id, topic_id) VALUES ('L', '2026-11-25', ?, ?)",
        )
        .bind(book_id)
        .bind(topic_id)
        .execute(pool)
        .await
        .map(|_| ())
    }

    #[test]
    fn numero_unique_par_manuel_et_ordre_par_numero() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            super::insert(&pool, 1, 2, "わたし").await.unwrap();
            super::insert(&pool, 1, 1, "にほんご").await.unwrap();
            // Même numéro dans un autre manuel : permis.
            super::insert(&pool, 2, 1, "Lesson 1").await.unwrap();
            let error = super::insert(&pool, 1, 2, "doublon").await.unwrap_err();
            assert!(is_unique_violation(&error), "erreur inattendue : {error:?}");

            let all = super::find_all(&pool).await.unwrap();
            let titles: Vec<_> = all.iter().map(|t| t.title.as_str()).collect();
            assert_eq!(titles, ["にほんご", "わたし", "Lesson 1"]);
            assert_eq!(super::find_book_id(&pool, 3).await.unwrap(), Some(2));
            assert_eq!(super::find_book_id(&pool, 99).await.unwrap(), None);
        });
    }

    #[test]
    fn topic_non_vide_et_manuel_avec_topics_non_supprimables() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            super::insert(&pool, 1, 2, "わたし").await.unwrap();
            super::insert(&pool, 2, 1, "vide").await.unwrap();
            insert_lesson(&pool, Some(1), Some(1)).await.unwrap();
            let error = super::delete(&pool, 1).await.unwrap_err();
            assert!(
                is_foreign_key_violation(&error),
                "erreur inattendue : {error:?}"
            );
            // Manuel sans leçon mais avec un topic : non supprimable non plus.
            let error = sqlx::query("DELETE FROM book WHERE id = 2")
                .execute(&pool)
                .await
                .unwrap_err();
            assert!(
                is_foreign_key_violation(&error),
                "erreur inattendue : {error:?}"
            );
            // Topic vide : supprimé.
            assert!(super::delete(&pool, 2).await.unwrap());
        });
    }

    #[test]
    fn declencheurs_refusent_une_lecon_et_un_topic_de_manuels_differents() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            super::insert(&pool, 1, 2, "わたし").await.unwrap();
            // Leçon du manuel 2, ou sans manuel, rangée dans un topic du manuel 1 : refusée.
            let error = insert_lesson(&pool, Some(2), Some(1)).await.unwrap_err();
            assert!(error.to_string().contains("topic_book_mismatch"));
            assert!(insert_lesson(&pool, None, Some(1)).await.is_err());
            // Bonne leçon, puis changement de manuel sans changer de topic : refusé.
            insert_lesson(&pool, Some(1), Some(1)).await.unwrap();
            assert!(
                sqlx::query("UPDATE lesson SET book_id = 2")
                    .execute(&pool)
                    .await
                    .is_err()
            );
            // Retirée du topic, la leçon peut changer de manuel.
            sqlx::query("UPDATE lesson SET book_id = 2, topic_id = NULL")
                .execute(&pool)
                .await
                .unwrap();
        });
    }
}

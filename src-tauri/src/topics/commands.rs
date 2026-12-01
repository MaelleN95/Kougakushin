// Commandes Tauri des topics : valident, appellent le repository, traduisent les erreurs.

use sqlx::SqlitePool;
use tauri::State;

use super::model::{CreateTopicInput, Topic, UpdateTopicInput, validated};
use super::repository;
use crate::error::{AppError, is_foreign_key_violation, is_unique_violation};

// Numéro déjà pris dans ce manuel (contrainte UNIQUE) => message clair.
fn duplicate_or(error: sqlx::Error) -> AppError {
    if is_unique_violation(&error) {
        AppError::Conflict("Ce manuel a déjà un topic avec ce numéro.")
    } else {
        AppError::from(error)
    }
}

#[tauri::command]
pub(crate) async fn list_topics(pool: State<'_, SqlitePool>) -> Result<Vec<Topic>, AppError> {
    Ok(repository::find_all(pool.inner()).await?)
}

// JS : invoke("create_topic", { input: { book_id: 1, number: 2, title: "わたし" } }).
#[tauri::command]
pub(crate) async fn create_topic(
    pool: State<'_, SqlitePool>,
    input: CreateTopicInput,
) -> Result<Topic, AppError> {
    let title = validated(input.number, &input.title)?;
    repository::insert(pool.inner(), input.book_id, input.number, title)
        .await
        .map_err(|e| {
            // Clé étrangère : le manuel n'existe pas.
            if is_foreign_key_violation(&e) {
                AppError::NotFound("Manuel")
            } else {
                duplicate_or(e)
            }
        })
}

#[tauri::command]
pub(crate) async fn update_topic(
    pool: State<'_, SqlitePool>,
    id: i64,
    input: UpdateTopicInput,
) -> Result<Topic, AppError> {
    let title = validated(input.number, &input.title)?;
    repository::update(pool.inner(), id, input.number, title)
        .await
        .map_err(duplicate_or)?
        .ok_or(AppError::NotFound("Topic"))
}

#[tauri::command]
pub(crate) async fn delete_topic(pool: State<'_, SqlitePool>, id: i64) -> Result<(), AppError> {
    let deleted = repository::delete(pool.inner(), id).await.map_err(|e| {
        if is_foreign_key_violation(&e) {
            AppError::Conflict("Impossible de supprimer un topic qui contient des leçons")
        } else {
            AppError::from(e)
        }
    })?;
    if !deleted {
        return Err(AppError::NotFound("Topic"));
    }
    Ok(())
}

// Commandes Tauri des éléments : valident, appellent le repository, convertissent les lignes en `Item`.

use chrono::Utc;
use sqlx::SqlitePool;
use tauri::State;

use super::model::{CreateItemInput, Item, ItemFilter, ItemRow, KanjiWord, SameKanaWord};
use super::repository;
use crate::cards::{self, start_of_local_day, to_db_date};
use crate::error::{AppError, is_foreign_key_violation};

// Refuse un mot déjà présent à l'identique (D21) ; vérifié dans la transaction d'écriture.
async fn reject_duplicate(
    conn: &mut sqlx::SqliteConnection,
    input: &CreateItemInput,
    exclude_id: Option<i64>,
) -> Result<(), AppError> {
    if repository::vocab_duplicate_exists(&mut *conn, &input.content, exclude_id).await? {
        return Err(AppError::Conflict("Ce mot existe déjà dans ta base."));
    }
    if repository::kanji_duplicate_exists(&mut *conn, &input.content, exclude_id).await? {
        return Err(AppError::Conflict("Ce kanji a déjà sa fiche."));
    }
    Ok(())
}

// Une clé étrangère violée à l'écriture d'un élément = lesson_id inexistant.
fn lesson_not_found_or(error: sqlx::Error) -> AppError {
    if is_foreign_key_violation(&error) {
        AppError::NotFound("Leçon")
    } else {
        AppError::from(error)
    }
}

// JS : invoke("list_items") pour tout, ou invoke("list_items", { filter: { lesson_id: 3, kind: "vocab" } }).
#[tauri::command]
pub(crate) async fn list_items(
    pool: State<'_, SqlitePool>,
    filter: Option<ItemFilter>,
) -> Result<Vec<Item>, AppError> {
    let filter = filter.unwrap_or_default(); // absent => aucun filtre
    let rows = repository::find_all(pool.inner(), &filter).await?;

    // collect sur des Result : s'arrête à la première ligne invalide et renvoie son erreur.
    rows.into_iter().map(ItemRow::into_item).collect()
}

// JS : invoke("list_kanji_words", { character: "食" }) : mots de la base écrits avec ce kanji
// (D67 A), calculés à la lecture, actifs ou non.
#[tauri::command]
pub(crate) async fn list_kanji_words(
    pool: State<'_, SqlitePool>,
    character: String,
) -> Result<Vec<KanjiWord>, AppError> {
    let character = character.trim();
    if character.chars().count() != 1 {
        return Err(AppError::Validation("Un seul caractère attendu"));
    }
    Ok(repository::find_kanji_words(pool.inner(), character).await?)
}

// JS : invoke("list_same_kana", { kana: "かみ", excludeId: null }) : mots déjà présents avec
// ces kana (D93). Sert à une alerte qui ne bloque pas l'ajout : les homonymes (紙, 髪) sont
// légitimes. Le vrai doublon, lui, est refusé à l'enregistrement (D21, reject_duplicate).
#[tauri::command]
pub(crate) async fn list_same_kana(
    pool: State<'_, SqlitePool>,
    kana: String,
    exclude_id: Option<i64>,
) -> Result<Vec<SameKanaWord>, AppError> {
    let kana = kana.trim();
    if kana.is_empty() {
        return Ok(Vec::new());
    }
    Ok(repository::find_same_kana(pool.inner(), kana, exclude_id).await?)
}

// JS : invoke("list_items_added_today", { lessonId: 3 }) : liste de la page d'ajout (D94).
// "Aujourd'hui" commence à minuit, heure locale, comme le compteur de nouvelles cartes.
#[tauri::command]
pub(crate) async fn list_items_added_today(
    pool: State<'_, SqlitePool>,
    lesson_id: i64,
) -> Result<Vec<Item>, AppError> {
    let since = to_db_date(start_of_local_day(Utc::now()));
    let rows = repository::find_created_since(pool.inner(), lesson_id, &since).await?;
    rows.into_iter().map(ItemRow::into_item).collect()
}

#[tauri::command]
pub(crate) async fn create_item(
    pool: State<'_, SqlitePool>,
    input: CreateItemInput,
) -> Result<Item, AppError> {
    input.validate()?;

    // Transaction : l'élément et ses cartes sont enregistrés ensemble, ou rien du tout.
    // Si une erreur fait sortir avant commit(), `tx` est abandonnée et annulée automatiquement.
    let mut tx = pool.begin().await?;
    reject_duplicate(&mut tx, &input, None).await?;
    let row = repository::insert(&mut tx, &input)
        .await
        .map_err(lesson_not_found_or)?;
    cards::sync_for_item(&mut tx, row.id(), &input.content).await?;
    input.save_negative(&mut tx, row.id()).await?;
    tx.commit().await?;

    row.into_item()
}

#[tauri::command]
pub(crate) async fn update_item(
    pool: State<'_, SqlitePool>,
    id: i64,
    input: CreateItemInput,
) -> Result<Item, AppError> {
    input.validate()?;

    // Même principe que create_item : élément et cartes modifiés ensemble.
    let mut tx = pool.begin().await?;
    reject_duplicate(&mut tx, &input, Some(id)).await?;
    let row = repository::update(&mut tx, id, &input)
        .await
        .map_err(lesson_not_found_or)?
        .ok_or(AppError::NotFound("Élément"))?;
    cards::sync_for_item(&mut tx, row.id(), &input.content).await?;
    input.save_negative(&mut tx, row.id()).await?;
    tx.commit().await?;

    row.into_item()
}

#[tauri::command]
pub(crate) async fn set_item_active(
    pool: State<'_, SqlitePool>,
    id: i64,
    active: bool,
) -> Result<Item, AppError> {
    repository::set_active(pool.inner(), id, active)
        .await?
        .ok_or(AppError::NotFound("Élément"))?
        .into_item()
}

// --- Actions groupées : renvoient le nombre d'éléments concernés ---

fn require_selection(ids: &[i64]) -> Result<(), AppError> {
    if ids.is_empty() {
        return Err(AppError::Validation("Aucun élément sélectionné"));
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn set_items_active(
    pool: State<'_, SqlitePool>,
    ids: Vec<i64>,
    active: bool,
) -> Result<u64, AppError> {
    require_selection(&ids)?;
    Ok(repository::set_active_many(pool.inner(), &ids, active).await?)
}

#[tauri::command]
pub(crate) async fn move_items(
    pool: State<'_, SqlitePool>,
    ids: Vec<i64>,
    lesson_id: i64,
) -> Result<u64, AppError> {
    require_selection(&ids)?;
    repository::move_many(pool.inner(), &ids, lesson_id)
        .await
        .map_err(lesson_not_found_or)
}

// La confirmation est demandée par l'écran avant l'appel.
#[tauri::command]
pub(crate) async fn delete_items(
    pool: State<'_, SqlitePool>,
    ids: Vec<i64>,
) -> Result<u64, AppError> {
    require_selection(&ids)?;
    Ok(repository::delete_many(pool.inner(), &ids).await?)
}

#[tauri::command]
pub(crate) async fn delete_item(pool: State<'_, SqlitePool>, id: i64) -> Result<(), AppError> {
    let deleted = repository::delete(pool.inner(), id).await?;

    if !deleted {
        return Err(AppError::NotFound("Élément"));
    }
    Ok(())
}

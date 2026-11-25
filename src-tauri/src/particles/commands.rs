// Commandes Tauri des particules : état "je connais", et correction du catalogue (D45).

use sqlx::SqlitePool;
use tauri::State;

use super::model::{ParticleUsage, ParticleUsageInput};
use super::repository;
use crate::error::AppError;

#[tauri::command]
pub(crate) async fn list_particle_usages(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<ParticleUsage>, AppError> {
    Ok(repository::find_all(pool.inner()).await?)
}

#[tauri::command]
pub(crate) async fn set_particle_usage_active(
    pool: State<'_, SqlitePool>,
    id: i64,
    active: bool,
) -> Result<ParticleUsage, AppError> {
    repository::set_active(pool.inner(), id, active)
        .await?
        .ok_or(AppError::NotFound("Emploi de particule"))
}

// Coche ou décoche d'un coup tous les emplois d'une particule ; renvoie le nombre d'emplois.
#[tauri::command]
pub(crate) async fn set_particle_active(
    pool: State<'_, SqlitePool>,
    particle: String,
    active: bool,
) -> Result<u64, AppError> {
    let count = repository::set_active_for_particle(pool.inner(), &particle, active).await?;
    if count == 0 {
        return Err(AppError::NotFound("Particule"));
    }
    Ok(count)
}

// --- Correction du catalogue (D45) ---

#[tauri::command]
pub(crate) async fn create_particle_usage(
    pool: State<'_, SqlitePool>,
    input: ParticleUsageInput,
) -> Result<ParticleUsage, AppError> {
    let input = input.cleaned()?;
    Ok(repository::insert(pool.inner(), &input).await?)
}

#[tauri::command]
pub(crate) async fn update_particle_usage(
    pool: State<'_, SqlitePool>,
    id: i64,
    input: ParticleUsageInput,
) -> Result<ParticleUsage, AppError> {
    let input = input.cleaned()?;
    repository::update(pool.inner(), id, &input)
        .await?
        .ok_or(AppError::NotFound("Emploi de particule"))
}

// La confirmation est demandée par l'écran avant l'appel.
#[tauri::command]
pub(crate) async fn delete_particle_usage(
    pool: State<'_, SqlitePool>,
    id: i64,
) -> Result<(), AppError> {
    if !repository::delete(pool.inner(), id).await? {
        return Err(AppError::NotFound("Emploi de particule"));
    }
    Ok(())
}

// Commandes Tauri de la conjugaison : tableau d'un verbe, formes connues, verbes à vérifier.

use sqlx::SqlitePool;
use tauri::State;

use super::model::{
    Conjugation, VerbForm, VerbIssue, VerbType, apply_overrides, conjugate, verb_issue,
};
use super::repository;
use crate::cards;
use crate::error::AppError;

// Une forme et son interrupteur "je connais / pas encore".
#[derive(Debug, serde::Serialize)]
pub(crate) struct ConjugationFormState {
    form: VerbForm,
    known: bool,
}

// Mot de vocabulaire signalé dans l'onglet Éléments.
#[derive(Debug, serde::Serialize)]
pub(crate) struct VerbWarning {
    item_id: i64,
    issue: VerbIssue,
}

async fn form_states(pool: &SqlitePool) -> Result<Vec<ConjugationFormState>, AppError> {
    let known = repository::known_forms(pool).await?;
    Ok(VerbForm::ALL
        .into_iter()
        .map(|form| ConjugationFormState {
            form,
            known: known.contains(&form),
        })
        .collect())
}

// JS : invoke("conjugate_verb", { kana: "たべる", kanji: "食べる", verbType: "ru_verb" }).
// Sans accès à la base : sert à l'aperçu en direct du formulaire et au tableau de l'onglet Éléments.
#[tauri::command]
pub(crate) fn conjugate_verb(
    kana: String,
    kanji: Option<String>,
    verb_type: VerbType,
) -> Result<Conjugation, AppError> {
    conjugate(&kana, kanji.as_deref(), verb_type).map_err(AppError::Validation)
}

// Tableau d'un verbe enregistré : calcul automatique + ses corrections manuelles (D46).
async fn conjugation_of(pool: &SqlitePool, item_id: i64) -> Result<Conjugation, AppError> {
    let (kana, kanji, word_type) = repository::find_verb(pool, item_id)
        .await?
        .ok_or(AppError::NotFound("Verbe"))?;
    let verb_type = word_type
        .as_deref()
        .and_then(VerbType::from_db)
        .ok_or(AppError::Validation("Précise d'abord le type de ce verbe"))?;
    let mut conjugation =
        conjugate(&kana, kanji.as_deref(), verb_type).map_err(AppError::Validation)?;
    apply_overrides(
        &mut conjugation,
        &repository::find_overrides(pool, item_id).await?,
    );
    Ok(conjugation)
}

// JS : invoke("item_conjugation", { itemId: 12 }) : tableau affiché dans l'onglet Éléments.
#[tauri::command]
pub(crate) async fn item_conjugation(
    pool: State<'_, SqlitePool>,
    item_id: i64,
) -> Result<Conjugation, AppError> {
    conjugation_of(pool.inner(), item_id).await
}

// Corrige une forme d'un verbe (ex. いらっしゃる, verbe irrégulier hors du tableau du manuel).
// Renvoie le tableau à jour.
#[tauri::command]
pub(crate) async fn set_conjugation_override(
    pool: State<'_, SqlitePool>,
    item_id: i64,
    form: VerbForm,
    kana: String,
    kanji: Option<String>,
) -> Result<Conjugation, AppError> {
    let kana = kana.trim();
    if kana.is_empty() {
        return Err(AppError::Validation(
            "La forme en kana ne peut pas être vide",
        ));
    }
    let kanji = kanji.as_deref().map(str::trim).filter(|k| !k.is_empty());
    conjugation_of(pool.inner(), item_id).await?; // le verbe doit exister et se conjuguer
    repository::set_override(pool.inner(), item_id, form, kana, kanji).await?;
    conjugation_of(pool.inner(), item_id).await
}

// Retire la correction d'une forme : retour au calcul automatique.
#[tauri::command]
pub(crate) async fn clear_conjugation_override(
    pool: State<'_, SqlitePool>,
    item_id: i64,
    form: VerbForm,
) -> Result<Conjugation, AppError> {
    repository::delete_override(pool.inner(), item_id, form).await?;
    conjugation_of(pool.inner(), item_id).await
}

#[tauri::command]
pub(crate) async fn list_conjugation_forms(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<ConjugationFormState>, AppError> {
    form_states(pool.inner()).await
}

// Active ou désactive une forme, et crée ou supprime ses cartes de conjugaison dans la même
// transaction. Désactiver supprime les cartes de la forme et leur progression (confirmé à l'écran).
#[tauri::command]
pub(crate) async fn set_conjugation_form_known(
    pool: State<'_, SqlitePool>,
    form: VerbForm,
    known: bool,
) -> Result<Vec<ConjugationFormState>, AppError> {
    let mut tx = pool.begin().await?;
    repository::set_known(&mut tx, form, known).await?;
    cards::sync_conjugation_form(&mut tx, form, known).await?;
    tx.commit().await?;
    form_states(pool.inner()).await
}

// Verbes au type manquant ("type de verbe à préciser") ou incompatible avec leur terminaison.
#[tauri::command]
pub(crate) async fn list_verb_warnings(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<VerbWarning>, AppError> {
    let rows = repository::find_vocab(pool.inner()).await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            verb_issue(&row.kana, &row.meaning, row.word_type.as_deref()).map(|issue| VerbWarning {
                item_id: row.id,
                issue,
            })
        })
        .collect())
}

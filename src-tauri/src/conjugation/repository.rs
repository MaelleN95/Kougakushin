// Accès SQL de la conjugaison : formes connues (table conjugation_form) et mots à vérifier.

use sqlx::{Executor, Sqlite, SqliteConnection, SqlitePool};

use super::model::{ConjugationOverride, VerbForm, known_from_switches};

// Interrupteurs cochés dans l'onglet Grammaire, dans l'ordre de VerbForm::SWITCHES. Une valeur
// inconnue en base est ignorée ; une ligne absente (te_iru avant D153) vaut "pas connue".
pub(super) async fn known_switches<'c, E>(executor: E) -> Result<Vec<VerbForm>, sqlx::Error>
where
    E: Executor<'c, Database = Sqlite>,
{
    let rows: Vec<String> = sqlx::query_scalar("SELECT form FROM conjugation_form WHERE known = 1")
        .fetch_all(executor)
        .await?;
    Ok(VerbForm::SWITCHES
        .into_iter()
        .filter(|form| rows.iter().any(|r| r == form.as_str()))
        .collect())
}

// Formes que je connais : celles des interrupteurs, plus leurs versions en ている si
// l'interrupteur ている est coché (D153 A). Ordre de VerbForm::ALL.
pub(crate) async fn known_forms<'c, E>(executor: E) -> Result<Vec<VerbForm>, sqlx::Error>
where
    E: Executor<'c, Database = Sqlite>,
{
    Ok(known_from_switches(&known_switches(executor).await?))
}

// Marque une forme comme connue ou non. Upsert : la ligne peut manquer (import d'un fichier
// qui ne la contient pas).
pub(super) async fn set_known(
    conn: &mut SqliteConnection,
    form: VerbForm,
    known: bool,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO conjugation_form (form, known) VALUES (?1, ?2)
         ON CONFLICT (form) DO UPDATE SET known = ?2",
    )
    .bind(form.as_str())
    .bind(known)
    .execute(conn)
    .await?;
    Ok(())
}

// Mot de vocabulaire, pour repérer les verbes au type manquant ou incohérent.
#[derive(Debug, sqlx::FromRow)]
pub(super) struct VocabRow {
    pub(super) id: i64,
    pub(super) kana: String,
    pub(super) meaning: String,
    pub(super) word_type: Option<String>,
}

pub(super) async fn find_vocab(pool: &SqlitePool) -> Result<Vec<VocabRow>, sqlx::Error> {
    sqlx::query_as::<_, VocabRow>(
        "SELECT id, kana, meaning, word_type FROM item WHERE kind = 'vocab' ORDER BY id",
    )
    .fetch_all(pool)
    .await
}

// --- Corrections manuelles (D46) ---

// Verbe à conjuguer : kana, kanji, type, verbe d'état choisi (D156 A). None si l'élément
// n'existe pas.
type VerbRow = (String, Option<String>, Option<String>, Option<bool>);

pub(super) async fn find_verb(
    pool: &SqlitePool,
    item_id: i64,
) -> Result<Option<VerbRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT kana, kanji, word_type, state_verb FROM item WHERE id = ? AND kind = 'vocab'",
    )
    .bind(item_id)
    .fetch_optional(pool)
    .await
}

// Corrections d'un verbe.
pub(super) async fn find_overrides(
    pool: &SqlitePool,
    item_id: i64,
) -> Result<Vec<ConjugationOverride>, sqlx::Error> {
    sqlx::query_as::<_, ConjugationOverride>(
        "SELECT form, kana, kanji FROM conjugation_override WHERE item_id = ?",
    )
    .bind(item_id)
    .fetch_all(pool)
    .await
}

// Toutes les corrections, avec l'id de leur verbe (connaissances de l'IA).
pub(crate) async fn find_all_overrides(
    pool: &SqlitePool,
) -> Result<Vec<(i64, ConjugationOverride)>, sqlx::Error> {
    let rows: Vec<(i64, String, String, Option<String>)> =
        sqlx::query_as("SELECT item_id, form, kana, kanji FROM conjugation_override")
            .fetch_all(pool)
            .await?;
    Ok(rows
        .into_iter()
        .map(|(id, form, kana, kanji)| (id, ConjugationOverride { form, kana, kanji }))
        .collect())
}

// Crée ou remplace la correction d'une forme.
pub(super) async fn set_override<'c, E>(
    executor: E,
    item_id: i64,
    form: VerbForm,
    kana: &str,
    kanji: Option<&str>,
) -> Result<(), sqlx::Error>
where
    E: Executor<'c, Database = Sqlite>,
{
    sqlx::query(
        "INSERT INTO conjugation_override (item_id, form, kana, kanji) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (item_id, form) DO UPDATE SET kana = ?3, kanji = ?4",
    )
    .bind(item_id)
    .bind(form.as_str())
    .bind(kana)
    .bind(kanji)
    .execute(executor)
    .await?;
    Ok(())
}

// Correction en kana seuls, depuis le formulaire d'un mot (D58). Une correction déjà
// enregistrée avec les mêmes kana garde son kanji (saisi dans l'onglet Éléments) ;
// des kana différents effacent un kanji devenu faux.
pub(super) async fn set_kana_override(
    conn: &mut SqliteConnection,
    item_id: i64,
    form: VerbForm,
    kana: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO conjugation_override (item_id, form, kana, kanji) VALUES (?1, ?2, ?3, NULL)
         ON CONFLICT (item_id, form) DO UPDATE
             SET kanji = CASE WHEN kana = ?3 THEN kanji ELSE NULL END, kana = ?3",
    )
    .bind(item_id)
    .bind(form.as_str())
    .bind(kana)
    .execute(conn)
    .await?;
    Ok(())
}

// Retire la correction : la forme revient au calcul automatique.
pub(super) async fn delete_override<'c, E>(
    executor: E,
    item_id: i64,
    form: VerbForm,
) -> Result<(), sqlx::Error>
where
    E: Executor<'c, Database = Sqlite>,
{
    sqlx::query("DELETE FROM conjugation_override WHERE item_id = ? AND form = ?")
        .bind(item_id)
        .bind(form.as_str())
        .execute(executor)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use sqlx::sqlite::SqlitePoolOptions;

    use super::super::model::VerbForm;
    use super::{
        delete_override, find_all_overrides, find_overrides, known_forms, set_known, set_override,
    };

    #[test]
    fn formes_connues_par_defaut_puis_modifiees() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            assert_eq!(known_forms(&pool).await.unwrap(), [VerbForm::Masu]);

            let mut conn = pool.acquire().await.unwrap();
            set_known(&mut conn, VerbForm::Te, true).await.unwrap();
            set_known(&mut conn, VerbForm::Masu, false).await.unwrap();
            // Ligne absente (fichier importé incomplet) : créée par l'upsert.
            sqlx::query("DELETE FROM conjugation_form WHERE form = 'nai'")
                .execute(&mut *conn)
                .await
                .unwrap();
            set_known(&mut conn, VerbForm::Nai, true).await.unwrap();
            drop(conn);
            assert_eq!(
                known_forms(&pool).await.unwrap(),
                [VerbForm::Te, VerbForm::Nai]
            );
        });
    }

    #[test]
    fn correction_creee_remplacee_puis_retiree_et_supprimee_avec_le_verbe() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-18');
                 INSERT INTO item (lesson_id, kind, kana, meaning, word_type)
                     VALUES (1, 'vocab', 'いらっしゃる', 'venir (honorifique)', 'u_verb');",
            )
            .execute(&pool)
            .await
            .unwrap();

            set_override(&pool, 1, VerbForm::Masu, "いらっしゃります", None)
                .await
                .unwrap();
            // Upsert : la seconde correction remplace la première.
            set_override(&pool, 1, VerbForm::Masu, "いらっしゃいます", None)
                .await
                .unwrap();
            let overrides = find_overrides(&pool, 1).await.unwrap();
            assert_eq!(overrides.len(), 1);
            assert_eq!(overrides[0].kana, "いらっしゃいます");
            assert_eq!(find_all_overrides(&pool).await.unwrap()[0].0, 1);

            delete_override(&pool, 1, VerbForm::Masu).await.unwrap();
            assert!(find_overrides(&pool, 1).await.unwrap().is_empty());

            // CASCADE : supprimer le verbe supprime ses corrections.
            set_override(&pool, 1, VerbForm::Te, "いらっしゃって", None)
                .await
                .unwrap();
            sqlx::query("DELETE FROM item WHERE id = 1")
                .execute(&pool)
                .await
                .unwrap();
            assert!(find_all_overrides(&pool).await.unwrap().is_empty());
        });
    }
}

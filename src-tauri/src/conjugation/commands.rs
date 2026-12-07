// Commandes Tauri de la conjugaison : tableau d'un verbe, formes connues, verbes à vérifier.

use sqlx::{SqliteConnection, SqlitePool};
use tauri::State;

use super::model::{
    AdjectiveCell, AdjectiveType, Conjugation, ConjugationOverride, VerbForm, VerbIssue, VerbType,
    adjective_negative as adjective_table, adjective_polite, apply_overrides, conjugate,
    conjugate_word, mark_usual, resolve_state_verb, verb_issue,
};
use super::repository;
use crate::cards;
use crate::error::AppError;
use crate::items::WordType;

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

// Un interrupteur par forme de base, plus celui de ている (D153 A).
async fn form_states(pool: &SqlitePool) -> Result<Vec<ConjugationFormState>, AppError> {
    let known = repository::known_switches(pool).await?;
    Ok(VerbForm::SWITCHES
        .into_iter()
        .map(|form| ConjugationFormState {
            form,
            known: known.contains(&form),
        })
        .collect())
}

// Un adjectif de la base et ses 4 formes polies (onglet Adjectifs, D142 A). `forms` vide :
// l'adjectif ne se conjugue pas automatiquement (en -i sans い final).
#[derive(Debug, serde::Serialize)]
pub(crate) struct AdjectiveForms {
    pub(crate) item_id: i64,
    pub(crate) kana: String,
    pub(crate) kanji: Option<String>,
    pub(crate) adjective_type: AdjectiveType,
    pub(crate) meaning: String,
    pub(crate) forms: Vec<AdjectiveCell>,
}

// Ligne lue en base : id, kana, kanji, word_type, premier sens.
type AdjectiveRow = (i64, String, Option<String>, String, Option<String>);

// Adjectifs actifs avec leurs formes polies, corrections de la négation comprises (D58).
// Lu aussi par les défis du carnet (D138 A).
pub(crate) async fn adjective_forms(pool: &SqlitePool) -> Result<Vec<AdjectiveForms>, AppError> {
    let rows: Vec<AdjectiveRow> = sqlx::query_as(
        "SELECT i.id, i.kana, i.kanji, i.word_type,
                (SELECT m.meaning FROM item_meaning m WHERE m.item_id = i.id ORDER BY m.position LIMIT 1)
         FROM item i
         WHERE i.kind = 'vocab' AND i.active = 1 AND i.word_type IN ('i_adjective', 'na_adjective')
         ORDER BY i.word_type, i.kana",
    )
    .fetch_all(pool)
    .await?;
    let overrides = repository::find_all_overrides(pool).await?;
    Ok(rows
        .into_iter()
        .filter_map(|(item_id, kana, kanji, word_type, meaning)| {
            let adjective_type = AdjectiveType::from_db(&word_type)?;
            let own: Vec<ConjugationOverride> = overrides
                .iter()
                .filter(|(id, _)| *id == item_id)
                .map(|(_, o)| o.clone())
                .collect();
            let forms =
                adjective_polite(&kana, kanji.as_deref(), adjective_type, &own).unwrap_or_default();
            Some(AdjectiveForms {
                item_id,
                kana,
                kanji,
                adjective_type,
                meaning: meaning.unwrap_or_default(),
                forms,
            })
        })
        .collect())
}

// JS : invoke("list_adjective_forms") : mes adjectifs et leurs formes polies.
#[tauri::command]
pub(crate) async fn list_adjective_forms(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<AdjectiveForms>, AppError> {
    adjective_forms(pool.inner()).await
}

// JS : invoke("conjugate_verb", { kana: "たべる", kanji: "食べる", verbType: "ru_verb",
// stateVerb: null }). Sans accès à la base : sert à l'aperçu en direct du formulaire.
// `state_verb` : la case "Verbe d'état" du formulaire ; null = liste du code (D156 A).
#[tauri::command]
pub(crate) fn conjugate_verb(
    kana: String,
    kanji: Option<String>,
    verb_type: VerbType,
    state_verb: Option<bool>,
) -> Result<Conjugation, AppError> {
    let mut table = conjugate(&kana, kanji.as_deref(), verb_type).map_err(AppError::Validation)?;
    mark_usual(&mut table, resolve_state_verb(&kana, state_verb));
    Ok(table)
}

// JS : invoke("conjugate_adjective", { kana: "たかい", kanji: "高い", adjectiveType: "i_adjective" }).
// Aperçu de la forme négative dans le formulaire (D56 à D58).
#[tauri::command]
pub(crate) fn conjugate_adjective(
    kana: String,
    kanji: Option<String>,
    adjective_type: AdjectiveType,
) -> Result<Conjugation, AppError> {
    adjective_table(&kana, kanji.as_deref(), adjective_type).map_err(AppError::Validation)
}

// Tableau d'un verbe ou d'un adjectif enregistré : calcul automatique + ses corrections
// manuelles (D46).
async fn conjugation_of(pool: &SqlitePool, item_id: i64) -> Result<Conjugation, AppError> {
    let (kana, kanji, word_type, state_verb) = repository::find_verb(pool, item_id)
        .await?
        .ok_or(AppError::NotFound("Mot"))?;
    let mut conjugation = word_type
        .as_deref()
        .and_then(|t| conjugate_word(&kana, kanji.as_deref(), t))
        .ok_or(AppError::Validation(
            "Précise d'abord le type de ce mot : verbe ou adjectif",
        ))?
        .map_err(AppError::Validation)?;
    apply_overrides(
        &mut conjugation,
        &repository::find_overrides(pool, item_id).await?,
    );
    mark_usual(&mut conjugation, resolve_state_verb(&kana, state_verb));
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
    // Le mot doit exister, se conjuguer, et avoir cette forme (un adjectif n'a que ない).
    let table = conjugation_of(pool.inner(), item_id).await?;
    if !table.iter().any(|cell| cell.form == form) {
        return Err(AppError::Validation("Ce mot n'a pas cette forme"));
    }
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

// Formes connues, versions en ている comprises (D153 A) : pour griser les autres dans le
// tableau d'un verbe (onglet Éléments).
#[tauri::command]
pub(crate) async fn list_known_forms(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<VerbForm>, AppError> {
    Ok(repository::known_forms(pool.inner()).await?)
}

#[tauri::command]
pub(crate) async fn list_conjugation_forms(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<ConjugationFormState>, AppError> {
    form_states(pool.inner()).await
}

// Active ou désactive un interrupteur, et crée ou supprime les cartes de conjugaison dans la
// même transaction. Désactiver supprime les cartes et leur progression (confirmé à l'écran).
#[tauri::command]
pub(crate) async fn set_conjugation_form_known(
    pool: State<'_, SqlitePool>,
    form: VerbForm,
    known: bool,
) -> Result<Vec<ConjugationFormState>, AppError> {
    let mut tx = pool.begin().await?;
    set_switch(&mut tx, form, known).await?;
    tx.commit().await?;
    form_states(pool.inner()).await
}

// Un interrupteur peut changer plusieurs formes : ます entraîne ています si ている est coché,
// et ている entraîne toutes les formes en ている. On compare donc les formes connues avant et
// après, et on synchronise les cartes de chaque forme qui apparaît ou disparaît.
async fn set_switch(
    conn: &mut SqliteConnection,
    form: VerbForm,
    known: bool,
) -> Result<(), AppError> {
    if !VerbForm::SWITCHES.contains(&form) {
        return Err(AppError::Validation(
            "Cette forme suit son interrupteur : coche sa forme de base ou ている",
        ));
    }
    let before = repository::known_forms(&mut *conn).await?;
    repository::set_known(conn, form, known).await?;
    let after = repository::known_forms(&mut *conn).await?;
    for f in VerbForm::ALL {
        let now_known = after.contains(&f);
        if before.contains(&f) != now_known {
            cards::sync_conjugation_form(conn, f, now_known).await?;
        }
    }
    Ok(())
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

// Forme négative d'un adjectif saisie dans le formulaire (D58 A), enregistrée avec le mot (même
// transaction). Seule une correction est stockée : une valeur vide ou égale au calcul ramène au
// calcul automatique. Sans effet pour un mot qui n'est pas un adjectif, ou sans valeur envoyée.
pub(crate) async fn save_adjective_negative(
    conn: &mut SqliteConnection,
    item_id: i64,
    kana: &str,
    kanji: Option<&str>,
    word_type: Option<WordType>,
    negative: Option<&str>,
) -> Result<(), AppError> {
    let (Some(adjective_type), Some(negative)) =
        (word_type.and_then(AdjectiveType::from_word_type), negative)
    else {
        return Ok(());
    };
    let negative = negative.trim();
    // Calcul impossible (adjectif en -i sans い final) : la saisie est la seule forme.
    let computed = adjective_table(kana, kanji, adjective_type)
        .ok()
        .and_then(|table| table.into_iter().next())
        .map(|cell| cell.kana);
    if negative.is_empty() || computed.as_deref() == Some(negative) {
        repository::delete_override(&mut *conn, item_id, VerbForm::Nai).await?;
    } else {
        repository::set_kana_override(conn, item_id, VerbForm::Nai, negative).await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use sqlx::sqlite::SqlitePoolOptions;

    use super::{conjugation_of, save_adjective_negative, set_switch};
    use crate::conjugation::VerbForm;
    use crate::items::WordType;

    #[test]
    fn forme_negative_saisie_stockee_seulement_si_corrigee() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-26');
                 INSERT INTO item (lesson_id, kind, kana, kanji, meaning, word_type)
                     VALUES (1, 'vocab', 'たかい', '高い', 'cher', 'i_adjective');",
            )
            .execute(&pool)
            .await
            .unwrap();
            // Une seule connexion en mémoire : le compte passe par la connexion ouverte.
            async fn count(conn: &mut sqlx::SqliteConnection) -> i64 {
                sqlx::query_scalar("SELECT count(*) FROM conjugation_override")
                    .fetch_one(conn)
                    .await
                    .unwrap()
            }
            let adj = Some(WordType::IAdjective);
            let mut conn = pool.acquire().await.unwrap();

            // Valeur du calcul : rien n'est stocké.
            save_adjective_negative(
                &mut conn,
                1,
                "たかい",
                Some("高い"),
                adj,
                Some("たかくない"),
            )
            .await
            .unwrap();
            assert_eq!(count(&mut conn).await, 0);

            // Correction : stockée, et visible dans le tableau du mot.
            save_adjective_negative(
                &mut conn,
                1,
                "たかい",
                None,
                adj,
                Some(" たかくありません "),
            )
            .await
            .unwrap();
            drop(conn);
            let table = conjugation_of(&pool, 1).await.unwrap();
            assert_eq!(table.len(), 1);
            assert_eq!(table[0].kana, "たかくありません");
            assert!(table[0].corrected);

            // Mêmes kana : le kanji ajouté dans l'onglet Éléments est gardé.
            sqlx::query("UPDATE conjugation_override SET kanji = '高くありません'")
                .execute(&pool)
                .await
                .unwrap();
            let mut conn = pool.acquire().await.unwrap();
            save_adjective_negative(&mut conn, 1, "たかい", None, adj, Some("たかくありません"))
                .await
                .unwrap();
            drop(conn);
            let table = conjugation_of(&pool, 1).await.unwrap();
            assert_eq!(table[0].kanji.as_deref(), Some("高くありません"));

            // Pas un adjectif, ou rien d'envoyé : aucun changement.
            let mut conn = pool.acquire().await.unwrap();
            save_adjective_negative(&mut conn, 1, "たかい", None, Some(WordType::Noun), Some(""))
                .await
                .unwrap();
            save_adjective_negative(&mut conn, 1, "たかい", None, adj, None)
                .await
                .unwrap();
            assert_eq!(count(&mut conn).await, 1);

            // Champ vidé : retour au calcul.
            save_adjective_negative(&mut conn, 1, "たかい", None, adj, Some(""))
                .await
                .unwrap();
            assert_eq!(count(&mut conn).await, 0);
        });
    }

    #[test]
    fn interrupteur_teiru_suit_les_formes_de_base() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            // ます est connue par défaut (migration). ある n'a pas de forme en ている, しる
            // pas de négatif en ている.
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-12-07');
                 INSERT INTO item (lesson_id, kind, kana, meaning, word_type) VALUES
                     (1, 'vocab', 'たべる', 'manger', 'ru_verb'),
                     (1, 'vocab', 'ある', 'il y a', 'u_verb'),
                     (1, 'vocab', 'しる', 'savoir', 'u_verb');",
            )
            .execute(&pool)
            .await
            .unwrap();
            let mut conn = pool.acquire().await.unwrap();
            // Cartes en ている : (élément, forme), triées.
            async fn teiru(conn: &mut sqlx::SqliteConnection) -> Vec<(i64, String)> {
                sqlx::query_as(
                    "SELECT item_id, form FROM card
                     WHERE direction = 'conjugation' AND form LIKE 'te_i%'
                     ORDER BY item_id, form",
                )
                .fetch_all(conn)
                .await
                .unwrap()
            }
            let pair = |id: i64, form: &str| (id, form.to_string());

            // ている coché : ています pour たべる et しる, rien pour ある.
            set_switch(&mut conn, VerbForm::TeIru, true).await.unwrap();
            assert_eq!(
                teiru(&mut conn).await,
                [pair(1, "te_imasu"), pair(3, "te_imasu")]
            );
            // ません coché : ていません pour たべる seulement.
            set_switch(&mut conn, VerbForm::Masen, true).await.unwrap();
            assert_eq!(
                teiru(&mut conn).await,
                [
                    pair(1, "te_imasen"),
                    pair(1, "te_imasu"),
                    pair(3, "te_imasu")
                ]
            );
            // ます décochée : ています disparaît avec elle.
            set_switch(&mut conn, VerbForm::Masu, false).await.unwrap();
            assert_eq!(teiru(&mut conn).await, [pair(1, "te_imasen")]);
            // ている décoché : plus aucune carte en ている ; ません garde la sienne.
            set_switch(&mut conn, VerbForm::TeIru, false).await.unwrap();
            assert!(teiru(&mut conn).await.is_empty());
            let masen: i64 = sqlx::query_scalar("SELECT count(*) FROM card WHERE form = 'masen'")
                .fetch_one(&mut *conn)
                .await
                .unwrap();
            assert_eq!(masen, 3);
            // Une forme en ている n'a pas d'interrupteur à elle.
            assert!(
                set_switch(&mut conn, VerbForm::TeImasu, true)
                    .await
                    .is_err()
            );
        });
    }
}

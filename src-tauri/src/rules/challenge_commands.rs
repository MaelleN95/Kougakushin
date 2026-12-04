// Commandes Tauri des défis du carnet (D132 A, D138 A) : liste des défis avec leur record,
// tirage des questions, enregistrement des réponses et bilan de fin.
// Le front pose les questions et chronomètre ; Rust décide ce qui est juste, à la fin, d'après
// le catalogue : une réponse envoyée par le front n'est jamais crue sur parole.

use sqlx::SqlitePool;
use tauri::State;

use super::catalog::{self, PARTS};
use super::challenge::{
    ChallengeKind, ChallengeQuestion, DURATION_SECONDS, SEAL_GOAL, adjective_questions,
    best_streak, catalog_questions,
};
use super::repository::{self, AttemptRow};
use crate::conjugation;
use crate::error::AppError;

// Un défi dans la liste : combien de questions il peut poser, et le record à battre.
#[derive(Debug, serde::Serialize)]
pub(crate) struct ChallengeSummary {
    kind: ChallengeKind,
    name: &'static str,
    question_count: usize, // éléments des parties cochées
    failed_count: usize,   // éléments ratés à leur dernière réponse (défi "Mes erreurs")
    record: i64,
    seal: bool, // record >= SEAL_GOAL
}

// Début d'un défi : durée, objectif du sceau et questions (le front les mélange).
#[derive(Debug, serde::Serialize)]
pub(crate) struct ChallengeStart {
    seconds: u32,
    seal_goal: i64,
    record: i64,
    questions: Vec<ChallengeQuestion>,
}

// Une réponse donnée, envoyée par le front à la fin du défi, dans l'ordre.
#[derive(Debug, serde::Deserialize)]
pub(crate) struct GivenAnswer {
    key: String,
    given: String,
}

// Une erreur, pour la liste "À retravailler".
#[derive(Debug, PartialEq, Eq, serde::Serialize)]
pub(crate) struct Mistake {
    key: String,
    prompt: String,
    written: Option<String>,
    given: String,
    answer: String,
    rule: String,
}

// Taux de réussite d'une partie sur 30 jours.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct PartRate {
    part: String,
    name: &'static str,
    correct: i64,
    answered: i64,
}

// Bilan de fin de défi.
#[derive(Debug, serde::Serialize)]
pub(crate) struct ChallengeReport {
    score: i64,
    answered: i64,
    best_streak: i64,
    previous_record: i64,
    record: i64,
    seal_goal: i64,
    new_seal: bool, // le sceau vient d'être gagné par ce défi
    mistakes: Vec<Mistake>,
    parts: Vec<PartRate>, // parties interrogées, avec leur taux sur 30 jours
}

// Toutes les questions possibles, parties cochées ou non : sert à vérifier les réponses.
async fn all_questions(pool: &SqlitePool) -> Result<Vec<ChallengeQuestion>, AppError> {
    let mut questions: Vec<ChallengeQuestion> = PARTS.iter().flat_map(catalog_questions).collect();
    for adjective in conjugation::adjective_forms(pool).await? {
        questions.extend(adjective_questions(&adjective));
    }
    Ok(questions)
}

// Questions des parties cochées, marquées "prioritaires" si ratées à leur dernière réponse.
async fn seen_questions(pool: &SqlitePool) -> Result<Vec<ChallengeQuestion>, AppError> {
    let seen = repository::seen_parts(pool).await?;
    let failed = repository::failed_keys(pool).await?;
    Ok(all_questions(pool)
        .await?
        .into_iter()
        .filter(|q| seen.iter().any(|s| s == q.part))
        .map(|q| ChallengeQuestion {
            priority: failed.contains(&q.key),
            ..q
        })
        .collect())
}

fn questions_of(questions: &[ChallengeQuestion], kind: ChallengeKind) -> Vec<ChallengeQuestion> {
    questions
        .iter()
        .filter(|q| kind.module().is_none_or(|m| q.module == m))
        .cloned()
        .collect()
}

async fn record_of(pool: &SqlitePool, kind: ChallengeKind) -> Result<i64, AppError> {
    Ok(repository::records(pool)
        .await?
        .into_iter()
        .find(|(challenge, _)| challenge == kind.as_str())
        .map_or(0, |(_, record)| record))
}

async fn summaries(pool: &SqlitePool) -> Result<Vec<ChallengeSummary>, AppError> {
    let questions = seen_questions(pool).await?;
    let records = repository::records(pool).await?;
    Ok(ChallengeKind::ALL
        .into_iter()
        .map(|kind| {
            let own = questions_of(&questions, kind);
            let record = records
                .iter()
                .find(|(challenge, _)| challenge == kind.as_str())
                .map_or(0, |(_, r)| *r);
            ChallengeSummary {
                kind,
                name: kind.name(),
                question_count: own.len(),
                failed_count: own.iter().filter(|q| q.priority).count(),
                record,
                seal: record >= SEAL_GOAL,
            }
        })
        .collect())
}

async fn start(pool: &SqlitePool, kind: ChallengeKind) -> Result<ChallengeStart, AppError> {
    let mut questions = questions_of(&seen_questions(pool).await?, kind);
    if kind != ChallengeKind::Errors {
        // La priorité ne sert qu'au défi "Mes erreurs".
        for q in &mut questions {
            q.priority = false;
        }
    } else if !questions.iter().any(|q| q.priority) {
        return Err(AppError::Validation(
            "Aucune erreur à retravailler pour l'instant.",
        ));
    }
    if questions.is_empty() {
        return Err(AppError::Validation(
            "Coche d'abord une partie vue en cours pour ce défi.",
        ));
    }
    Ok(ChallengeStart {
        seconds: DURATION_SECONDS,
        seal_goal: SEAL_GOAL,
        record: record_of(pool, kind).await?,
        questions,
    })
}

async fn finish(
    pool: &SqlitePool,
    kind: ChallengeKind,
    answers: &[GivenAnswer],
) -> Result<ChallengeReport, AppError> {
    let questions = all_questions(pool).await?;
    // Réponses à un élément inconnu (catalogue modifié entre-temps) : ignorées.
    let checked: Vec<(&ChallengeQuestion, &GivenAnswer, bool)> = answers
        .iter()
        .filter_map(|a| {
            let q = questions.iter().find(|q| q.key == a.key)?;
            Some((q, a, a.given == q.answer))
        })
        .collect();
    let results: Vec<bool> = checked.iter().map(|(_, _, correct)| *correct).collect();
    let score = results.iter().filter(|c| **c).count() as i64;
    let streak = best_streak(&results);
    let previous_record = record_of(pool, kind).await?;

    // Aucune réponse : rien à enregistrer.
    if !checked.is_empty() {
        let rows: Vec<AttemptRow> = checked
            .iter()
            .map(|(q, a, correct)| AttemptRow {
                key: &q.key,
                part: q.part,
                correct: *correct,
                given: &a.given,
            })
            .collect();
        let mut tx = pool.begin().await?;
        repository::save_run(&mut tx, kind.as_str(), score, streak, &rows).await?;
        tx.commit().await?;
    }

    // Une erreur par élément, même ratée deux fois.
    let mut mistakes: Vec<Mistake> = Vec::new();
    for (q, a, correct) in &checked {
        if !correct && !mistakes.iter().any(|m| m.key == q.key) {
            mistakes.push(Mistake {
                key: q.key.clone(),
                prompt: q.prompt.clone(),
                written: q.written.clone(),
                given: a.given.clone(),
                answer: q.answer.clone(),
                rule: q.rule.clone(),
            });
        }
    }

    let rates = repository::part_rates(pool).await?;
    let mut parts: Vec<PartRate> = Vec::new();
    for (q, _, _) in &checked {
        if parts.iter().any(|p| p.part == q.part) {
            continue;
        }
        let (correct, answered) = rates
            .iter()
            .find(|(part, _, _)| part == q.part)
            .map_or((0, 0), |(_, c, n)| (*c, *n));
        parts.push(PartRate {
            part: q.part.to_string(),
            name: catalog::find_part(q.part).map_or("", |p| p.name),
            correct,
            answered,
        });
    }

    Ok(ChallengeReport {
        score,
        answered: checked.len() as i64,
        best_streak: streak,
        previous_record,
        record: previous_record.max(score),
        seal_goal: SEAL_GOAL,
        new_seal: previous_record < SEAL_GOAL && score >= SEAL_GOAL,
        mistakes,
        parts,
    })
}

// JS : invoke("list_challenges") : les 5 défis, leur nombre de questions et leur record.
#[tauri::command]
pub(crate) async fn list_challenges(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<ChallengeSummary>, AppError> {
    summaries(pool.inner()).await
}

// JS : invoke("start_challenge", { kind: "numbers" }).
#[tauri::command]
pub(crate) async fn start_challenge(
    pool: State<'_, SqlitePool>,
    kind: ChallengeKind,
) -> Result<ChallengeStart, AppError> {
    start(pool.inner(), kind).await
}

// JS : invoke("finish_challenge", { kind: "numbers", answers: [{ key, given }] }).
#[tauri::command]
pub(crate) async fn finish_challenge(
    pool: State<'_, SqlitePool>,
    kind: ChallengeKind,
    answers: Vec<GivenAnswer>,
) -> Result<ChallengeReport, AppError> {
    finish(pool.inner(), kind, &answers).await
}

#[cfg(test)]
mod tests {
    use sqlx::SqlitePool;
    use sqlx::sqlite::SqlitePoolOptions;

    use super::*;

    async fn pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        pool
    }

    async fn see(pool: &SqlitePool, part: &str) {
        sqlx::query("INSERT INTO rule_part_seen (part) VALUES (?)")
            .bind(part)
            .execute(pool)
            .await
            .unwrap();
    }

    fn given(key: &str, given: &str) -> GivenAnswer {
        GivenAnswer {
            key: key.into(),
            given: given.into(),
        }
    }

    #[test]
    fn un_defi_ne_pose_que_les_parties_cochees_de_son_module() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            assert!(matches!(
                start(&pool, ChallengeKind::Calendar).await,
                Err(AppError::Validation(_))
            ));
            see(&pool, "calendar.months").await;
            see(&pool, "counters.hon").await;
            let calendar = start(&pool, ChallengeKind::Calendar).await.unwrap();
            assert_eq!(calendar.seconds, 60);
            assert_eq!(calendar.questions.len(), 12);
            assert!(
                calendar
                    .questions
                    .iter()
                    .all(|q| q.part == "calendar.months")
            );

            let list = summaries(&pool).await.unwrap();
            let count = |kind| list.iter().find(|s| s.kind == kind).unwrap().question_count;
            assert_eq!(count(ChallengeKind::Numbers), 10);
            assert_eq!(count(ChallengeKind::Tools), 0);
            assert_eq!(count(ChallengeKind::Errors), 22);
        });
    }

    #[test]
    fn la_fin_verifie_enregistre_et_fait_le_bilan() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            see(&pool, "calendar.months").await;
            let answers = [
                given("calendar.months:4", "よんがつ"),
                given("calendar.months:5", "ごがつ"),
                given("calendar.months:6", "ろくがつ"),
                given("calendar.months:4", "よんがつ"),
                given("inconnu:1", "x"),
            ];
            let report = finish(&pool, ChallengeKind::Calendar, &answers)
                .await
                .unwrap();
            assert_eq!(
                (report.score, report.answered, report.best_streak),
                (2, 4, 2)
            );
            assert_eq!((report.previous_record, report.record), (0, 2));
            assert!(!report.new_seal);
            // Avril raté deux fois : une seule ligne, avec la bonne réponse et sa règle.
            assert_eq!(report.mistakes.len(), 1);
            assert_eq!(report.mistakes[0].answer, "しがつ");
            assert_eq!(report.mistakes[0].given, "よんがつ");
            assert_eq!(
                report.parts,
                [PartRate {
                    part: "calendar.months".into(),
                    name: "Les mois",
                    correct: 2,
                    answered: 4,
                }]
            );

            // "Mes erreurs" pose avril en premier ; une bonne réponse l'en retire.
            let errors = start(&pool, ChallengeKind::Errors).await.unwrap();
            let failed: Vec<&str> = errors
                .questions
                .iter()
                .filter(|q| q.priority)
                .map(|q| q.key.as_str())
                .collect();
            assert_eq!(failed, ["calendar.months:4"]);
            finish(
                &pool,
                ChallengeKind::Errors,
                &[given("calendar.months:4", "しがつ")],
            )
            .await
            .unwrap();
            assert!(matches!(
                start(&pool, ChallengeKind::Errors).await,
                Err(AppError::Validation(_))
            ));
            // Record du défi Calendrier inchangé par le défi "Mes erreurs".
            assert_eq!(record_of(&pool, ChallengeKind::Calendar).await.unwrap(), 2);
        });
    }

    #[test]
    fn aucune_reponse_rien_n_est_enregistre() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            let report = finish(&pool, ChallengeKind::Numbers, &[]).await.unwrap();
            assert_eq!(report.answered, 0);
            let runs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM challenge_run")
                .fetch_one(&pool)
                .await
                .unwrap();
            assert_eq!(runs, 0);
        });
    }

    #[test]
    fn le_sceau_se_gagne_a_vingt_bonnes_reponses() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            let answers: Vec<GivenAnswer> = (0..20)
                .map(|_| given("calendar.months:5", "ごがつ"))
                .collect();
            let report = finish(&pool, ChallengeKind::Calendar, &answers)
                .await
                .unwrap();
            assert!(report.new_seal);
            // Battre à nouveau 20 ne regagne pas le sceau.
            let report = finish(&pool, ChallengeKind::Calendar, &answers)
                .await
                .unwrap();
            assert!(!report.new_seal);
            let list = summaries(&pool).await.unwrap();
            assert!(
                list.iter()
                    .any(|s| s.kind == ChallengeKind::Calendar && s.seal)
            );
        });
    }
}

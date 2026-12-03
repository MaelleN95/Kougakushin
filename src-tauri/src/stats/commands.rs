// Commandes Tauri des statistiques. La logique reçoit `now`, pour être testable à une date fixée.

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use sqlx::SqlitePool;
use tauri::State;

use super::model::{
    Grade, GradeChange, GradeCounts, ItemGrade, LessonGrades, SealFacts, StatsOverview,
    UsageSentence, UsageStep, WordProgress, activity, grade_changes, grade_reached, seals,
    waits_for_usage,
};
use super::repository;
use crate::cards::{from_db_date, to_db_date};
use crate::error::AppError;

// Tous les mots et fiches kanji, avec leur grade et leurs cartes.
pub(super) async fn load_progress(pool: &SqlitePool) -> Result<Vec<WordProgress>, AppError> {
    let items = repository::find_items(pool).await?;
    let mut cards_by_item: HashMap<i64, Vec<_>> = HashMap::new();
    for card in repository::find_cards(pool).await? {
        cards_by_item.entry(card.item_id).or_default().push(card);
    }
    Ok(items
        .into_iter()
        .map(|item| {
            let cards = cards_by_item.remove(&item.id).unwrap_or_default();
            WordProgress::new(item, cards)
        })
        .collect())
}

pub(super) async fn build_overview(
    pool: &SqlitePool,
    now: DateTime<Utc>,
) -> Result<StatsOverview, AppError> {
    let progress = load_progress(pool).await?;

    let mut word_grades = GradeCounts::default();
    let mut kanji_grades = GradeCounts::default();
    let mut lessons: Vec<LessonGrades> = Vec::new(); // dans l'ordre des leçons (tri SQL)
    let mut active_words = 0;
    let mut next_step = UsageStep::default();
    let now_db = to_db_date(now);
    for word in progress.iter().filter(|w| w.active) {
        let Some(grade) = word.grade else { continue };
        if word.kind == "kanji" {
            kanji_grades.add(grade);
            continue;
        }
        active_words += 1;
        // Prochaine étape (D113 A) : où en est la carte "utilisation" du mot.
        let card = |direction: &str| word.cards.iter().find(|c| c.direction == direction);
        if waits_for_usage(&word.kind, &word.cards) {
            next_step.waiting_usage += 1;
        }
        if let Some(usage) = card("usage") {
            let produced = card("fr_jp").is_some_and(|c| c.state != 0);
            if usage.state == 0 && produced {
                next_step.never_used += 1;
            } else if usage.state != 0 && usage.next_review_at <= now_db {
                next_step.usage_due += 1;
            }
        }
        word_grades.add(grade);
        match lessons.iter_mut().find(|l| l.lesson_id == word.lesson_id) {
            Some(lesson) => lesson.grades.add(grade),
            None => {
                let mut grades = GradeCounts::default();
                grades.add(grade);
                lessons.push(LessonGrades {
                    lesson_id: word.lesson_id,
                    grades,
                });
            }
        }
    }

    let reviews = repository::find_reviews(pool)
        .await?
        .into_iter()
        .map(|r| {
            Ok((
                from_db_date(&r.reviewed_at, "reviewed_at")?,
                r.rating,
                r.state,
            ))
        })
        .collect::<Result<Vec<_>, AppError>>()?;
    let sentences = repository::find_sentence_times(pool)
        .await?
        .iter()
        .map(|at| from_db_date(at, "reviewed_at"))
        .collect::<Result<Vec<_>, AppError>>()?;
    let activity = activity(&reviews, &sentences, now);
    let seals = seals(&SealFacts {
        total_reviews: activity.total_reviews,
        review_days: activity.review_days,
        streak_days: activity.streak_days,
        record_days: activity.record_days,
        leaf_reached: grade_reached(&progress, Grade::Leaf),
        flower_reached: grade_reached(&progress, Grade::Flower),
    });

    Ok(StatsOverview {
        active_words,
        reviews_today: activity.reviews_today,
        due_now: repository::count_due(pool, &to_db_date(now)).await?,
        streak_days: activity.streak_days,
        record_days: activity.record_days,
        review_days: activity.review_days,
        total_reviews: activity.total_reviews,
        success_rate: activity.success_rate,
        days: activity.days,
        seals,
        word_grades,
        kanji_grades,
        lessons,
        next_step,
    })
}

#[tauri::command]
pub(crate) async fn get_stats_overview(
    pool: State<'_, SqlitePool>,
) -> Result<StatsOverview, AppError> {
    build_overview(pool.inner(), Utc::now()).await
}

#[tauri::command]
pub(crate) async fn list_word_progress(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<WordProgress>, AppError> {
    load_progress(pool.inner()).await
}

// Grades de tous les éléments, pris au début d'une session de révision (D78 A) ou d'une série
// de traductions (D115 A), avec le niveau de leur carte "utilisation".
#[tauri::command]
pub(crate) async fn get_grade_snapshot(
    pool: State<'_, SqlitePool>,
) -> Result<Vec<ItemGrade>, AppError> {
    Ok(load_progress(pool.inner())
        .await?
        .into_iter()
        .filter_map(|w| {
            w.grade.map(|grade| ItemGrade {
                item_id: w.item_id,
                grade,
                usage: w.skills.usage,
            })
        })
        .collect())
}

// Montées et descentes depuis l'instantané `before` (fin de session de Réviser ou de série de
// traductions ; D115 A, remplace D52 qui n'annonçait que les montées).
// JS : invoke("list_grade_changes", { before: [{ item_id: 3, grade: "seed", usage: null }] }).
#[tauri::command]
pub(crate) async fn list_grade_changes(
    pool: State<'_, SqlitePool>,
    before: Vec<ItemGrade>,
) -> Result<Vec<GradeChange>, AppError> {
    Ok(grade_changes(&before, &load_progress(pool.inner()).await?))
}

// Phrases de traduction où un mot a servi (détail d'un mot, D112 A).
// JS : invoke("list_usage_sentences", { itemId: 3 }).
#[tauri::command]
pub(crate) async fn list_usage_sentences(
    pool: State<'_, SqlitePool>,
    item_id: i64,
) -> Result<Vec<UsageSentence>, AppError> {
    Ok(repository::find_usage_sentences(pool.inner(), item_id).await?)
}

#[cfg(test)]
mod tests {
    use chrono::{TimeZone, Utc};
    use sqlx::SqlitePool;
    use sqlx::sqlite::SqlitePoolOptions;

    use super::{build_overview, load_progress};
    use crate::stats::model::Grade;

    async fn pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        pool
    }

    #[test]
    fn grades_et_vue_d_ensemble_depuis_la_base() {
        tauri::async_runtime::block_on(async {
            let pool = pool().await;
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-18'), ('L2', '2026-11-25');
                 INSERT INTO item (lesson_id, kind, kana, meaning) VALUES
                     (1, 'vocab', 'いぬ', 'chien'), (2, 'vocab', 'ねこ', 'chat');
                 INSERT INTO item (lesson_id, kind, active, kana, meaning) VALUES
                     (2, 'vocab', 0, 'とり', 'oiseau');
                 INSERT INTO item (lesson_id, kind, kanji, meaning) VALUES (2, 'kanji', '魚', 'poisson');
                 INSERT INTO item_meaning (item_id, position, meaning) VALUES
                     (1, 0, 'chien'), (2, 0, 'chat'), (3, 0, 'oiseau'), (4, 0, 'poisson');
                 -- いぬ : 2 cartes en révision, 10 jours => 葉 ; ねこ : jamais vue => 種.
                 INSERT INTO card (item_id, direction, state, stability, next_review_at) VALUES
                     (1, 'fr_jp', 2, 10, '2026-12-01 00:00:00'),
                     (1, 'jp_fr', 2, 12, '2026-12-20 00:00:00'),
                     (2, 'fr_jp', 0, 0, '2026-11-25 00:00:00'),
                     (2, 'jp_fr', 0, 0, '2026-11-25 00:00:00'),
                     (3, 'fr_jp', 0, 0, '2026-11-25 00:00:00'),
                     (3, 'jp_fr', 0, 0, '2026-11-25 00:00:00'),
                     (4, 'kanji_meaning', 1, 1, '2026-12-01 00:00:00');
                 INSERT INTO review_log (card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
                 VALUES (1, 1, 1, 0, 0, '2026-11-30 10:00:00'),
                        (1, 3, 2, 0, 0, '2026-12-01 10:00:00');
                 -- Utilisation de いぬ : due, une phrase ratée ; ねこ : jamais employé, jamais vu.
                 INSERT INTO card (item_id, direction, state, stability, next_review_at) VALUES
                     (1, 'usage', 1, 1, '2026-12-01 00:00:00'),
                     (2, 'usage', 0, 0, '2026-11-25 00:00:00');
                 INSERT INTO review_log (card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
                 VALUES (8, 1, 0, 0, 0, '2026-12-01 11:00:00');
                 INSERT INTO usage_context (review_log_id, french, answer, correction, verdict)
                 VALUES (3, 'Le chien.', 'ねこ', 'いぬ', 'wrong');",
            )
            .execute(&pool)
            .await
            .unwrap();

            let progress = load_progress(&pool).await.unwrap();
            assert_eq!(progress.len(), 4);
            let inu = &progress[0];
            assert_eq!(inu.grade, Some(Grade::Leaf));
            assert_eq!(inu.again_count, 1);
            assert_eq!(inu.weakest_stability, 10.0);
            assert_eq!(inu.next_review_at.as_deref(), Some("2026-12-01 00:00:00"));
            assert!(inu.cards[0].real_recall && !inu.cards[1].real_recall);
            assert_eq!(inu.cards[0].recent_ratings, [3, 1]); // la plus récente d'abord
            assert_eq!(progress[1].grade, Some(Grade::Seed));
            assert_eq!(progress[3].grade, Some(Grade::Sprout)); // fiche kanji en apprentissage

            let now = Utc.with_ymd_and_hms(2026, 12, 2, 12, 0, 0).unwrap();
            let overview = build_overview(&pool, now).await.unwrap();
            assert_eq!(overview.active_words, 2); // とり est désactivé
            assert_eq!(overview.due_now, 2); // fr_jp de いぬ et la fiche kanji, pas l'utilisation
            assert_eq!(overview.reviews_today, 0);
            assert_eq!(overview.days.iter().map(|d| d.count).sum::<i64>(), 2); // hors utilisation
            // La phrase traduite compte à part, pour la régularité.
            assert_eq!(overview.days.iter().map(|d| d.sentences).sum::<i64>(), 1);
            assert_eq!(
                (
                    overview.next_step.usage_due,
                    overview.next_step.never_used,
                    overview.next_step.waiting_usage
                ),
                (1, 0, 0)
            );
            let sentences = super::repository::find_usage_sentences(&pool, 1)
                .await
                .unwrap();
            assert_eq!(sentences.len(), 1);
            assert_eq!(sentences[0].french, "Le chien.");
            let json = serde_json::to_value(&overview).unwrap();
            assert_eq!(json["word_grades"]["leaf"], 1);
            assert_eq!(json["word_grades"]["seed"], 1);
            assert_eq!(json["kanji_grades"]["sprout"], 1);
            assert_eq!(overview.lessons.len(), 2);
            assert_eq!(overview.lessons[0].lesson_id, 1);
        });
    }
}

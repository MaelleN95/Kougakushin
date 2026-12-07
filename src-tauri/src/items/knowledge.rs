// "Ce que je connais" : vocabulaire et grammaire actifs, lus pour les exercices d'IA.

use sqlx::SqlitePool;

use crate::conjugation::{
    AdjectiveType, ConjugatedForm, Conjugation, ConjugationOverride, VerbForm, VerbType,
    adjective_negative, apply_overrides, conjugate, find_all_overrides, known_forms,
};
use crate::particles::{self, KnownParticleUsage};

#[derive(Debug, Clone, PartialEq, sqlx::FromRow)]
pub(crate) struct KnownWord {
    pub(crate) kana: String,
    pub(crate) kanji: Option<String>,
    // Sens dans l'ordre (table item_meaning), lus en tableau JSON.
    #[sqlx(json)]
    pub(crate) meanings: Vec<String>,
    // Type du mot en base ("expression"...) : une expression est signalée à l'IA (D66).
    pub(crate) word_type: Option<String>,
}

// Sens d'un mot en tableau JSON, dans l'ordre ; `i` = alias de la table item.
macro_rules! meanings_json {
    () => {
        "(SELECT json_group_array(m.meaning ORDER BY m.position)
          FROM item_meaning m WHERE m.item_id = i.id) AS meanings"
    };
}

#[derive(Debug, Clone, PartialEq, sqlx::FromRow)]
pub(crate) struct KnownGrammar {
    pub(crate) title: String,
    pub(crate) explanation: String,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct Knowledge {
    pub(crate) words: Vec<KnownWord>,
    pub(crate) grammar: Vec<KnownGrammar>,
    // 5 mots à placer en priorité (D75, revu par D113 A) : 2 à employer, 1 que j'oublie, 2 de la
    // leçon la plus récente.
    pub(crate) focus: Vec<KnownWord>,
    // Emplois de particules cochés "je connais" (D38 A), toutes leçons confondues.
    pub(crate) particles: Vec<KnownParticleUsage>,
    // Particules du catalogue dont aucun emploi n'est coché : signalées par le garde-fou.
    pub(crate) unknown_particles: Vec<String>,
    // Formes verbales que je connais (D41) : l'IA ne conjugue qu'avec elles.
    pub(crate) verb_forms: Vec<VerbForm>,
    // Tableaux de conjugaison de mes verbes actifs, pour le garde-fou (formes conjuguées reconnues).
    pub(crate) conjugations: Vec<Conjugation>,
    // Formes négatives de mes adjectifs actifs (D58), pour le garde-fou seulement. À part des
    // verbes : un adjectif ne permet pas de faire une phrase verbale.
    pub(crate) adjective_forms: Vec<ConjugatedForm>,
}

// Filtre de leçons pour SQL : tableau JSON lu par json_each, ou NULL (= toutes les leçons).
fn lessons_json(lesson_ids: &[i64]) -> Option<String> {
    if lesson_ids.is_empty() {
        None
    } else {
        serde_json::to_string(lesson_ids).ok()
    }
}

// Nombre de mots prioritaires (D75, revu par D113 A) : 2 à employer, 1 parmi ceux que
// j'oublie, 2 de la leçon la plus récente.
const FOCUS_USAGE: usize = 2;
const FOCUS_FORGOTTEN: usize = 1;
const FOCUS_RECENT: usize = 2;
const FOCUS_TOTAL: usize = FOCUS_USAGE + FOCUS_FORGOTTEN + FOCUS_RECENT;

// Mots à placer en priorité dans les phrases de l'IA (D75), parmi les leçons choisies :
// - 2 tirés au sort parmi les 10 mots les plus urgents à employer (D113 A) : carte
//   "utilisation" à revoir (la plus en retard d'abord), sinon jamais employée alors que le mot
//   a déjà été vu dans Réviser en français => japonais. C'est ce qui le fait passer à 花 ;
// - 1 tiré au sort parmi mes 20 mots les plus souvent notés "À revoir" (à égalité, les plus
//   récemment ratés). Le compteur `lapses` de FSRS ne sert pas : il ne compte que les oublis
//   d'une carte déjà apprise, et reste à 0 pendant les premières semaines ;
// - 3 tirés au sort dans la leçon la plus récente (date, puis ordre de création) ;
// - s'il en manque (pas encore de "À revoir", leçon trop courte), complétés au hasard dans les leçons choisies.
async fn find_focus(
    pool: &SqlitePool,
    lessons: &Option<String>,
) -> Result<Vec<KnownWord>, sqlx::Error> {
    // datetime('now') a le format des dates de la base ("2026-12-03 10:00:00", UTC).
    let to_use = sqlx::query_as::<_, KnownWord>(concat!(
        r#"
        SELECT kana, kanji, word_type, meanings FROM (
            SELECT i.kana, i.kanji, i.word_type, "#,
        meanings_json!(),
        r#",
                   u.state AS usage_state, u.next_review_at AS usage_due
            FROM item i
            JOIN card u ON u.item_id = i.id AND u.direction = 'usage'
            WHERE i.kind = 'vocab' AND i.active = 1
              AND (?1 IS NULL OR i.lesson_id IN (SELECT value FROM json_each(?1)))
              AND ((u.state <> 0 AND u.next_review_at <= datetime('now'))
                   OR (u.state = 0 AND EXISTS (SELECT 1 FROM card p
                                               WHERE p.item_id = i.id AND p.direction = 'fr_jp'
                                                 AND p.state <> 0)))
            ORDER BY (usage_state = 0), usage_due
            LIMIT 10
        )
        ORDER BY random()
        LIMIT ?2
        "#
    ))
    .bind(lessons)
    .bind(FOCUS_USAGE as i64)
    .fetch_all(pool)
    .await?;

    let forgotten = sqlx::query_as::<_, KnownWord>(concat!(
        r#"
        SELECT kana, kanji, word_type, meanings FROM (
            SELECT i.kana, i.kanji, i.word_type, "#,
        meanings_json!(),
        r#",
                   COUNT(r.id) AS again_count, MAX(r.reviewed_at) AS last_again
            FROM item i
            JOIN card c ON c.item_id = i.id
            JOIN review_log r ON r.card_id = c.id AND r.rating = 1
            WHERE i.kind = 'vocab' AND i.active = 1
              AND (?1 IS NULL OR i.lesson_id IN (SELECT value FROM json_each(?1)))
            GROUP BY i.id
            ORDER BY again_count DESC, last_again DESC
            LIMIT 20
        )
        ORDER BY random()
        LIMIT ?2
        "#
    ))
    .bind(lessons)
    .bind(FOCUS_FORGOTTEN as i64)
    .fetch_all(pool)
    .await?;

    let recent = sqlx::query_as::<_, KnownWord>(concat!(
        "SELECT i.kana, i.kanji, i.word_type, ",
        meanings_json!(),
        r#"
        FROM item i
        WHERE i.kind = 'vocab' AND i.active = 1
          AND i.lesson_id = (
              SELECT l.id FROM lesson l
              WHERE EXISTS (SELECT 1 FROM item v
                            WHERE v.lesson_id = l.id AND v.kind = 'vocab' AND v.active = 1)
                AND (?1 IS NULL OR l.id IN (SELECT value FROM json_each(?1)))
              ORDER BY l.date DESC, l.id DESC
              LIMIT 1
          )
        ORDER BY random()
        LIMIT ?2
        "#
    ))
    .bind(lessons)
    .bind(FOCUS_RECENT as i64)
    .fetch_all(pool)
    .await?;

    // Réserve pour compléter : assez de mots pour écarter les doublons.
    let random = sqlx::query_as::<_, KnownWord>(concat!(
        "SELECT i.kana, i.kanji, i.word_type, ",
        meanings_json!(),
        r#"
        FROM item i
        WHERE i.kind = 'vocab' AND i.active = 1
          AND (?1 IS NULL OR i.lesson_id IN (SELECT value FROM json_each(?1)))
        ORDER BY random()
        LIMIT ?2
        "#
    ))
    .bind(lessons)
    .bind((FOCUS_TOTAL * 2) as i64)
    .fetch_all(pool)
    .await?;

    let mut focus: Vec<KnownWord> = Vec::with_capacity(FOCUS_TOTAL);
    for word in to_use
        .into_iter()
        .chain(forgotten)
        .chain(recent)
        .chain(random)
    {
        if focus.len() < FOCUS_TOTAL && !focus.contains(&word) {
            focus.push(word);
        }
    }
    Ok(focus)
}

// Éléments actifs des leçons choisies (toutes si `lesson_ids` est vide).
pub(crate) async fn find_knowledge(
    pool: &SqlitePool,
    lesson_ids: &[i64],
) -> Result<Knowledge, sqlx::Error> {
    let lessons = lessons_json(lesson_ids);

    let words = sqlx::query_as::<_, KnownWord>(concat!(
        "SELECT i.kana, i.kanji, i.word_type, ",
        meanings_json!(),
        r#"
        FROM item i
        WHERE i.kind = 'vocab' AND i.active = 1
          AND (?1 IS NULL OR i.lesson_id IN (SELECT value FROM json_each(?1)))
        ORDER BY i.id
        "#
    ))
    .bind(&lessons)
    .fetch_all(pool)
    .await?;

    let grammar = sqlx::query_as::<_, KnownGrammar>(
        r#"
        SELECT title, explanation FROM item
        WHERE kind = 'grammar' AND active = 1
          AND (?1 IS NULL OR lesson_id IN (SELECT value FROM json_each(?1)))
        ORDER BY id
        "#,
    )
    .bind(&lessons)
    .fetch_all(pool)
    .await?;

    let focus = find_focus(pool, &lessons).await?;

    // Verbes et adjectifs actifs des mêmes leçons ; un verbe dont la terminaison ne correspond
    // pas au type est ignoré (signalé dans l'onglet Éléments).
    let conjugables: Vec<(i64, String, Option<String>, String)> = sqlx::query_as(
        r#"
        SELECT id, kana, kanji, word_type FROM item
        WHERE kind = 'vocab' AND active = 1
          AND word_type IN ('ru_verb', 'u_verb', 'irregular_verb', 'i_adjective', 'na_adjective')
          AND (?1 IS NULL OR lesson_id IN (SELECT value FROM json_each(?1)))
        ORDER BY id
        "#,
    )
    .bind(&lessons)
    .fetch_all(pool)
    .await?;
    // Corrections manuelles (D46) appliquées au tableau calculé.
    let overrides = find_all_overrides(pool).await?;
    let mut conjugations = Vec::new();
    let mut adjective_forms = Vec::new();
    for (id, kana, kanji, word_type) in &conjugables {
        let mine: Vec<ConjugationOverride> = overrides
            .iter()
            .filter(|(item_id, _)| item_id == id)
            .map(|(_, o)| o.clone())
            .collect();
        if let Some(verb_type) = VerbType::from_db(word_type) {
            if let Ok(mut conjugation) = conjugate(kana, kanji.as_deref(), verb_type) {
                apply_overrides(&mut conjugation, &mine);
                conjugations.push(conjugation);
            }
        } else if let Some(adjective_type) = AdjectiveType::from_db(word_type) {
            let table = match adjective_negative(kana, kanji.as_deref(), adjective_type) {
                Ok(mut table) => {
                    apply_overrides(&mut table, &mine);
                    table
                }
                // Adjectif en -i sans い final : seule une correction donne sa forme négative.
                Err(_) => mine
                    .iter()
                    .filter(|o| o.form == VerbForm::Nai.as_str())
                    .map(|o| ConjugatedForm {
                        form: VerbForm::Nai,
                        kana: o.kana.clone(),
                        kanji: o.kanji.clone(),
                        corrected: true,
                        usual: false,
                    })
                    .collect(),
            };
            adjective_forms.extend(table);
        }
    }

    Ok(Knowledge {
        words,
        grammar,
        focus,
        particles: particles::find_known_usages(pool).await?,
        unknown_particles: particles::find_unknown_particles(pool).await?,
        verb_forms: known_forms(pool).await?,
        conjugations,
        adjective_forms,
    })
}

#[cfg(test)]
mod tests {
    use sqlx::sqlite::SqlitePoolOptions;

    use super::find_knowledge;
    use crate::conjugation::VerbForm;

    #[test]
    fn filtre_par_lecon_et_exclut_les_inactifs() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-18'), ('L2', '2026-11-25');
                 INSERT INTO item (lesson_id, kind, kana, kanji, meaning, word_type) VALUES (1, 'vocab', 'たべる', '食べる', 'manger', 'ru_verb');
                 INSERT INTO item (lesson_id, kind, active, kana, meaning) VALUES (1, 'vocab', 0, 'のむ', 'boire');
                 INSERT INTO item (lesson_id, kind, kana, meaning) VALUES (2, 'vocab', 'いく', 'aller');
                 INSERT INTO item (lesson_id, kind, title, explanation) VALUES (2, 'grammar', 'は', 'thème');
                 INSERT INTO item_meaning (item_id, position, meaning)
                     VALUES (1, 0, 'manger'), (2, 0, 'boire'), (3, 0, 'aller'), (3, 1, 'partir');",
            )
            .execute(&pool)
            .await
            .unwrap();

            let all = find_knowledge(&pool, &[]).await.unwrap();
            let kana: Vec<_> = all.words.iter().map(|w| w.kana.as_str()).collect();
            assert_eq!(kana, ["たべる", "いく"]); // のむ est inactif
            assert_eq!(all.grammar.len(), 1);
            assert_eq!(all.focus.len(), 2);

            let lesson_1 = find_knowledge(&pool, &[1]).await.unwrap();
            assert_eq!(lesson_1.words.len(), 1);
            assert_eq!(lesson_1.words[0].kanji.as_deref(), Some("食べる"));
            assert!(lesson_1.grammar.is_empty());
            assert_eq!(all.words[1].meanings, ["aller", "partir"]); // sens dans l'ordre

            // Particules : rien de coché au départ, puis un emploi de に.
            assert!(all.particles.is_empty());
            assert_eq!(all.unknown_particles.len(), 22);
            sqlx::query("UPDATE particle_usage SET active = 1 WHERE id = 11")
                .execute(&pool)
                .await
                .unwrap();
            let after = find_knowledge(&pool, &[]).await.unwrap();
            assert_eq!(after.particles.len(), 1);
            assert_eq!(after.particles[0].particle, "に");
            assert!(!after.unknown_particles.iter().any(|p| p == "に"));

            // Formes connues par défaut (migration) et tableau du seul verbe typé.
            assert_eq!(all.verb_forms, [VerbForm::Masu]);
            assert_eq!(all.conjugations.len(), 1);
            assert_eq!(all.conjugations[0][1].kanji.as_deref(), Some("食べます"));
            assert!(
                find_knowledge(&pool, &[2])
                    .await
                    .unwrap()
                    .conjugations
                    .is_empty()
            );
            assert!(all.adjective_forms.is_empty());
        });
    }

    // D75 revu par D113 A : 1 mot parmi les plus souvent notés "À revoir", 2 de la leçon la plus
    // récente (sans mot à employer ici : complété au hasard).
    #[test]
    fn mots_prioritaires_oublies_et_lecon_recente() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-18'), ('L2', '2026-11-25');
                 INSERT INTO item (lesson_id, kind, kana, meaning) VALUES
                     (1, 'vocab', 'いぬ', 'chien'), (1, 'vocab', 'ねこ', 'chat'),
                     (1, 'vocab', 'とり', 'oiseau'), (1, 'vocab', 'うま', 'cheval'),
                     (2, 'vocab', 'えいが', 'film'), (2, 'vocab', 'ホラー', 'horreur'),
                     (2, 'vocab', 'ジャズ', 'jazz');
                 INSERT INTO item_meaning (item_id, position, meaning) VALUES
                     (1, 0, 'chien'), (2, 0, 'chat'), (3, 0, 'oiseau'), (4, 0, 'cheval'), (5, 0, 'film'),
                     (6, 0, 'horreur'), (7, 0, 'jazz');
                 INSERT INTO card (item_id, direction) VALUES (1, 'fr_jp'), (2, 'fr_jp'), (3, 'fr_jp');
                 INSERT INTO review_log (card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
                 VALUES (1, 1, 0, 0, 0, '2026-12-01'), (2, 1, 0, 0, 0, '2026-12-01'),
                        (3, 3, 0, 0, 0, '2026-12-01');",
            )
            .execute(&pool)
            .await
            .unwrap();

            let kana = |k: &super::Knowledge| -> Vec<String> {
                let mut v: Vec<String> = k.focus.iter().map(|w| w.kana.clone()).collect();
                v.sort();
                v
            };
            // いぬ et ねこ : "À revoir" ; とり : bien noté ; L2 : leçon la plus récente.
            for _ in 0..10 {
                let focus = kana(&find_knowledge(&pool, &[]).await.unwrap());
                assert_eq!(focus.len(), 5);
                assert!(focus.iter().any(|k| ["いぬ", "ねこ"].contains(&k.as_str())));
                let recent = ["えいが", "ジャズ", "ホラー"]
                    .iter()
                    .filter(|k| focus.contains(&k.to_string()));
                assert!(recent.count() >= 2);
            }
            // Seulement L1 : elle devient la plus récente ; 4 mots de L1 sans doublon.
            let focus = kana(&find_knowledge(&pool, &[1]).await.unwrap());
            assert_eq!(focus.len(), 4);
            assert!(focus.contains(&"いぬ".to_string()) || focus.contains(&"ねこ".to_string()));
            assert!(!focus.contains(&"えいが".to_string()));
        });
    }

    #[test]
    fn formes_negatives_des_adjectifs_corrections_comprises() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-26');
                 INSERT INTO item (lesson_id, kind, kana, kanji, meaning, word_type) VALUES
                     (1, 'vocab', 'たかい', '高い', 'cher', 'i_adjective'),
                     (1, 'vocab', 'しずか', NULL, 'calme', 'na_adjective');
                 INSERT INTO item_meaning (item_id, position, meaning)
                     VALUES (1, 0, 'cher'), (2, 0, 'calme');
                 INSERT INTO conjugation_override (item_id, form, kana)
                     VALUES (2, 'nai', 'しずかではない');",
            )
            .execute(&pool)
            .await
            .unwrap();

            let knowledge = find_knowledge(&pool, &[]).await.unwrap();
            // Les adjectifs ne comptent pas comme des verbes.
            assert!(knowledge.conjugations.is_empty());
            let forms: Vec<_> = knowledge
                .adjective_forms
                .iter()
                .map(|f| (f.kana.as_str(), f.kanji.as_deref()))
                .collect();
            assert_eq!(
                forms,
                [("たかくない", Some("高くない")), ("しずかではない", None)]
            );
        });
    }

    // D113 A : les mots à employer passent en premier (carte "utilisation" due ou jamais faite
    // alors que le mot a été vu en français => japonais).
    #[test]
    fn mots_a_employer_prioritaires() {
        tauri::async_runtime::block_on(async {
            let pool = SqlitePoolOptions::new()
                .max_connections(1)
                .connect("sqlite::memory:")
                .await
                .unwrap();
            sqlx::migrate!("./migrations").run(&pool).await.unwrap();
            sqlx::raw_sql(
                "INSERT INTO lesson (title, date) VALUES ('L1', '2026-11-18');
                 INSERT INTO item (lesson_id, kind, kana, meaning) VALUES
                     (1, 'vocab', 'いぬ', 'chien'), (1, 'vocab', 'ねこ', 'chat'),
                     (1, 'vocab', 'とり', 'oiseau'), (1, 'vocab', 'うま', 'cheval'),
                     (1, 'vocab', 'さる', 'singe'), (1, 'vocab', 'くま', 'ours'),
                     (1, 'vocab', 'へび', 'serpent');
                 INSERT INTO item_meaning (item_id, position, meaning) VALUES
                     (1, 0, 'chien'), (2, 0, 'chat'), (3, 0, 'oiseau'), (4, 0, 'cheval'),
                     (5, 0, 'singe'), (6, 0, 'ours'), (7, 0, 'serpent');
                 -- いぬ : utilisation due ; ねこ : vu en fr_jp, jamais employé ;
                 -- とり : utilisation pas encore due ; うま : jamais vu en fr_jp.
                 INSERT INTO card (item_id, direction, state, next_review_at) VALUES
                     (1, 'usage', 2, '2000-01-01 00:00:00'),
                     (2, 'usage', 0, '2000-01-01 00:00:00'), (2, 'fr_jp', 2, '2999-01-01 00:00:00'),
                     (3, 'usage', 2, '2999-01-01 00:00:00'), (3, 'fr_jp', 2, '2999-01-01 00:00:00'),
                     (4, 'usage', 0, '2000-01-01 00:00:00'), (4, 'fr_jp', 0, '2000-01-01 00:00:00');",
            )
            .execute(&pool)
            .await
            .unwrap();
            for _ in 0..5 {
                let focus = super::find_focus(&pool, &None).await.unwrap();
                let mut first: Vec<&str> = focus[..2].iter().map(|w| w.kana.as_str()).collect();
                first.sort();
                assert_eq!(first, ["いぬ", "ねこ"]);
            }
        });
    }
}

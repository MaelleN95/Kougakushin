// Accès SQL de la sauvegarde : lecture de toutes les tables, remplacement complet.

use sqlx::SqlitePool;

use super::model::{
    Backup, BookRecord, CardRecord, ChallengeAttemptRecord, ChallengeRunRecord,
    ConjugationFormRecord, ConjugationOverrideRecord, FORMAT, ItemMeaningRecord, ItemRecord,
    LessonRecord, ParticleUsageRecord, ReviewLogRecord, RulePartSeenRecord, SettingRecord,
    TopicRecord, UsageContextRecord, VERSION,
};

// Toutes les données, dans l'ordre des id.
pub(super) async fn snapshot(
    pool: &SqlitePool,
    exported_at: String,
) -> Result<Backup, sqlx::Error> {
    Ok(Backup {
        format: FORMAT.to_string(),
        version: VERSION,
        exported_at,
        books: sqlx::query_as::<_, BookRecord>(
            "SELECT id, title, created_at FROM book ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        topics: sqlx::query_as::<_, TopicRecord>(
            "SELECT id, book_id, number, title, created_at FROM topic ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        lessons: sqlx::query_as::<_, LessonRecord>(
            "SELECT id, book_id, topic_id, title, date, notes, created_at FROM lesson ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        items: sqlx::query_as::<_, ItemRecord>(
            "SELECT id, lesson_id, kind, active, kana, romaji, kanji, meaning, word_type, title,
                    explanation, on_readings, kun_readings, state_verb, example_jp, example_fr,
                    created_at, updated_at
             FROM item ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        item_meanings: sqlx::query_as::<_, ItemMeaningRecord>(
            "SELECT item_id, position, meaning FROM item_meaning ORDER BY item_id, position",
        )
        .fetch_all(pool)
        .await?,
        cards: sqlx::query_as::<_, CardRecord>(
            "SELECT id, item_id, rule_key, direction, form, next_review_at, stability, difficulty,
                    elapsed_days, scheduled_days, reps, lapses, state, last_review, created_at
             FROM card ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        review_logs: sqlx::query_as::<_, ReviewLogRecord>(
            "SELECT id, card_id, rating, state, elapsed_days, scheduled_days, reviewed_at
             FROM review_log ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        usage_contexts: sqlx::query_as::<_, UsageContextRecord>(
            "SELECT review_log_id, french, answer, correction, verdict
             FROM usage_context ORDER BY review_log_id",
        )
        .fetch_all(pool)
        .await?,
        settings: sqlx::query_as::<_, SettingRecord>("SELECT key, value FROM setting ORDER BY key")
            .fetch_all(pool)
            .await?,
        particle_usages: sqlx::query_as::<_, ParticleUsageRecord>(
            "SELECT id, active, particle, usage, explanation, example_jp, example_fr, position
             FROM particle_usage ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        conjugation_forms: sqlx::query_as::<_, ConjugationFormRecord>(
            "SELECT form, known FROM conjugation_form ORDER BY form",
        )
        .fetch_all(pool)
        .await?,
        conjugation_overrides: sqlx::query_as::<_, ConjugationOverrideRecord>(
            "SELECT item_id, form, kana, kanji FROM conjugation_override ORDER BY item_id, form",
        )
        .fetch_all(pool)
        .await?,
        rule_parts_seen: sqlx::query_as::<_, RulePartSeenRecord>(
            "SELECT part, seen_at FROM rule_part_seen ORDER BY part",
        )
        .fetch_all(pool)
        .await?,
        challenge_runs: sqlx::query_as::<_, ChallengeRunRecord>(
            "SELECT id, challenge, score, answered, best_streak, finished_at
             FROM challenge_run ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
        challenge_attempts: sqlx::query_as::<_, ChallengeAttemptRecord>(
            "SELECT id, run_id, element_key, part, correct, given, answered_at
             FROM challenge_attempt ORDER BY id",
        )
        .fetch_all(pool)
        .await?,
    })
}

// Remplace TOUTES les données par celles de la sauvegarde, en une transaction :
// si une ligne viole une contrainte (CHECK, clé étrangère...), rien n'est modifié.
// Les id sont conservés, pour que les liens manuel / leçon / élément / carte / historique restent justes.
pub(super) async fn replace_all(pool: &SqlitePool, backup: &Backup) -> Result<(), sqlx::Error> {
    let mut tx = pool.begin().await?;

    // Enfants d'abord, à cause des clés étrangères.
    // Requêtes écrites en entier (pas de nom de table assemblé) : sqlx n'accepte que du SQL fixe.
    for delete in [
        "DELETE FROM challenge_attempt",
        "DELETE FROM challenge_run",
        "DELETE FROM usage_context",
        "DELETE FROM review_log",
        "DELETE FROM card",
        "DELETE FROM conjugation_override",
        "DELETE FROM item_meaning",
        "DELETE FROM item",
        "DELETE FROM lesson",
        "DELETE FROM topic",
        "DELETE FROM book",
        "DELETE FROM setting",
        "DELETE FROM conjugation_form",
        "DELETE FROM rule_part_seen",
    ] {
        sqlx::query(delete).execute(&mut *tx).await?;
    }

    for b in &backup.books {
        sqlx::query("INSERT INTO book (id, title, created_at) VALUES (?, ?, ?)")
            .bind(b.id)
            .bind(&b.title)
            .bind(&b.created_at)
            .execute(&mut *tx)
            .await?;
    }
    for t in &backup.topics {
        sqlx::query(
            "INSERT INTO topic (id, book_id, number, title, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(t.id)
        .bind(t.book_id)
        .bind(t.number)
        .bind(&t.title)
        .bind(&t.created_at)
        .execute(&mut *tx)
        .await?;
    }
    for l in &backup.lessons {
        sqlx::query(
            "INSERT INTO lesson (id, book_id, topic_id, title, date, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(l.id)
        .bind(l.book_id)
        .bind(l.topic_id)
        .bind(&l.title)
        .bind(&l.date)
        .bind(&l.notes)
        .bind(&l.created_at)
        .execute(&mut *tx)
        .await?;
    }
    for i in &backup.items {
        sqlx::query(
            "INSERT INTO item (id, lesson_id, kind, active, kana, romaji, kanji, meaning, word_type,
                               title, explanation, on_readings, kun_readings, state_verb,
                               example_jp, example_fr, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(i.id)
        .bind(i.lesson_id)
        .bind(&i.kind)
        .bind(i.active)
        .bind(&i.kana)
        .bind(&i.romaji)
        .bind(&i.kanji)
        .bind(&i.meaning)
        .bind(&i.word_type)
        .bind(&i.title)
        .bind(&i.explanation)
        .bind(&i.on_readings)
        .bind(&i.kun_readings)
        .bind(i.state_verb)
        .bind(&i.example_jp)
        .bind(&i.example_fr)
        .bind(&i.created_at)
        .bind(&i.updated_at)
        .execute(&mut *tx)
        .await?;
    }
    for m in &backup.item_meanings {
        sqlx::query("INSERT INTO item_meaning (item_id, position, meaning) VALUES (?, ?, ?)")
            .bind(m.item_id)
            .bind(m.position)
            .bind(&m.meaning)
            .execute(&mut *tx)
            .await?;
    }
    for c in &backup.cards {
        sqlx::query(
            "INSERT INTO card (id, item_id, rule_key, direction, form, next_review_at, stability,
                               difficulty, elapsed_days, scheduled_days, reps, lapses, state,
                               last_review, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(c.id)
        .bind(c.item_id)
        .bind(&c.rule_key)
        .bind(&c.direction)
        .bind(&c.form)
        .bind(&c.next_review_at)
        .bind(c.stability)
        .bind(c.difficulty)
        .bind(c.elapsed_days)
        .bind(c.scheduled_days)
        .bind(c.reps)
        .bind(c.lapses)
        .bind(c.state)
        .bind(&c.last_review)
        .bind(&c.created_at)
        .execute(&mut *tx)
        .await?;
    }
    for r in &backup.review_logs {
        sqlx::query(
            "INSERT INTO review_log (id, card_id, rating, state, elapsed_days, scheduled_days,
                                     reviewed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(r.id)
        .bind(r.card_id)
        .bind(r.rating)
        .bind(r.state)
        .bind(r.elapsed_days)
        .bind(r.scheduled_days)
        .bind(&r.reviewed_at)
        .execute(&mut *tx)
        .await?;
    }
    for u in &backup.usage_contexts {
        sqlx::query(
            "INSERT INTO usage_context (review_log_id, french, answer, correction, verdict)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(u.review_log_id)
        .bind(&u.french)
        .bind(&u.answer)
        .bind(&u.correction)
        .bind(&u.verdict)
        .execute(&mut *tx)
        .await?;
    }
    // Fichier d'avant la carte "utilisation" (v5 ou moins) : ses mots n'ont pas cette carte.
    // On la crée, comme la migration 20261203000100 l'a fait pour les mots déjà en base.
    sqlx::query(
        "INSERT INTO card (item_id, direction)
         SELECT id, 'usage' FROM item
         WHERE kind = 'vocab' AND trim(kana) NOT IN ('です', 'だ')
         ON CONFLICT DO NOTHING",
    )
    .execute(&mut *tx)
    .await?;
    for s in &backup.settings {
        sqlx::query("INSERT INTO setting (key, value) VALUES (?, ?)")
            .bind(&s.key)
            .bind(&s.value)
            .execute(&mut *tx)
            .await?;
    }
    // Catalogue des particules.
    let complete = backup
        .particle_usages
        .iter()
        .filter(|p| p.is_complete())
        .count();
    if complete > 0 && complete < backup.particle_usages.len() {
        // Mélange des deux formats : fichier modifié à la main, on refuse tout.
        return Err(sqlx::Error::RowNotFound);
    }
    if complete > 0 {
        // Format complet : le catalogue du fichier remplace celui de la base (corrections D45).
        sqlx::query("DELETE FROM particle_usage")
            .execute(&mut *tx)
            .await?;
        for p in &backup.particle_usages {
            sqlx::query(
                "INSERT INTO particle_usage
                     (id, particle, usage, explanation, example_jp, example_fr, active, position)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(p.id)
            .bind(&p.particle)
            .bind(&p.usage)
            .bind(&p.explanation)
            .bind(&p.example_jp)
            .bind(&p.example_fr)
            .bind(p.active)
            .bind(p.position)
            .execute(&mut *tx)
            .await?;
        }
    } else {
        // Ancien format (id + état) : on garde le catalogue et on remet l'état coché.
        // Un emploi absent du fichier reste décoché ; un id inconnu annule l'import.
        sqlx::query("UPDATE particle_usage SET active = 0")
            .execute(&mut *tx)
            .await?;
        for p in &backup.particle_usages {
            let result = sqlx::query("UPDATE particle_usage SET active = ? WHERE id = ?")
                .bind(p.active)
                .bind(p.id)
                .execute(&mut *tx)
                .await?;
            if result.rows_affected() == 0 {
                return Err(sqlx::Error::RowNotFound);
            }
        }
    }
    // Après les éléments : chaque correction pointe vers un verbe.
    for o in &backup.conjugation_overrides {
        sqlx::query(
            "INSERT INTO conjugation_override (item_id, form, kana, kanji) VALUES (?, ?, ?, ?)",
        )
        .bind(o.item_id)
        .bind(&o.form)
        .bind(&o.kana)
        .bind(&o.kanji)
        .execute(&mut *tx)
        .await?;
    }
    for p in &backup.rule_parts_seen {
        sqlx::query("INSERT INTO rule_part_seen (part, seen_at) VALUES (?, ?)")
            .bind(&p.part)
            .bind(&p.seen_at)
            .execute(&mut *tx)
            .await?;
    }
    for r in &backup.challenge_runs {
        sqlx::query(
            "INSERT INTO challenge_run (id, challenge, score, answered, best_streak, finished_at)
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(r.id)
        .bind(&r.challenge)
        .bind(r.score)
        .bind(r.answered)
        .bind(r.best_streak)
        .bind(&r.finished_at)
        .execute(&mut *tx)
        .await?;
    }
    // Après les parties : chaque réponse pointe vers sa partie.
    for a in &backup.challenge_attempts {
        sqlx::query(
            "INSERT INTO challenge_attempt (id, run_id, element_key, part, correct, given, answered_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(a.id)
        .bind(a.run_id)
        .bind(&a.element_key)
        .bind(&a.part)
        .bind(a.correct)
        .bind(&a.given)
        .bind(&a.answered_at)
        .execute(&mut *tx)
        .await?;
    }
    for f in &backup.conjugation_forms {
        sqlx::query("INSERT INTO conjugation_form (form, known) VALUES (?, ?)")
            .bind(&f.form)
            .bind(f.known)
            .execute(&mut *tx)
            .await?;
    }

    tx.commit().await
}

// Notation des cartes "utilisation" après une traduction français => japonais (D108 A, D109 A).
// Chaque mot de ma base employé dans la phrase corrigée reçoit une note : "Bien" s'il est juste,
// "À revoir" s'il est en rouge (D106). Une phrase correcte donne "Bien" à tous ses mots.
// Essai du 2026-12-03 sur 12 phrases générées avec la vraie base : 46 mots de sens sur 48
// retrouvent leur mot de base, verbes conjugués compris (みます => みる, いきます => いく).

use chrono::{DateTime, Utc};
use sqlx::SqlitePool;

use super::correction_marks::CorrectionPart;
use crate::cards::{ReviewRating, rate_card};
use crate::conjugation::is_copula;
use crate::error::AppError;
use crate::items::Knowledge;

// Particules testées AVANT les mots et les conjugaisons : で (lieu) était pris pour une forme
// de だ, の pour le radical d'un verbe (mesure du 2026-12-03). Elles ne sont pas notées.
const PARTICLES: [&str; 18] = [
    "は", "が", "を", "に", "へ", "で", "と", "の", "も", "か", "や", "から", "まで", "ね", "よ",
    "より", "だけ", "でも",
];

// Mot sans ponctuation ni espaces.
fn clean(token: &str) -> String {
    token
        .chars()
        .filter(|c| !c.is_whitespace() && !"。、．，！？!?.,「」『』・".contains(*c))
        .collect()
}

// Mot de base (kana du dictionnaire) d'un mot de phrase. None pour une particule, la copule
// (です, じゃないです : D108, non notée) ou un mot hors de ma base.
// Limite : la forme négative d'un adjectif (たかくない) n'est pas reliée à son adjectif.
pub(super) fn base_word(token: &str, knowledge: &Knowledge) -> Option<String> {
    let token = clean(token);
    if token.is_empty() || PARTICLES.contains(&token.as_str()) || is_copula(&token) {
        return None;
    }
    let same = |kana: &str, kanji: Option<&str>| {
        kana.trim() == token || kanji.map(str::trim) == Some(token.as_str())
    };
    if let Some(word) = knowledge
        .words
        .iter()
        .find(|w| same(&w.kana, w.kanji.as_deref()))
    {
        return (!is_copula(&word.kana)).then(|| word.kana.trim().to_string());
    }
    // Forme conjuguée : la première case du tableau est la forme du dictionnaire.
    let table = knowledge
        .conjugations
        .iter()
        .find(|table| table.iter().any(|f| same(&f.kana, f.kanji.as_deref())))?;
    let dictionary = table.first()?;
    (!is_copula(&dictionary.kana)).then(|| dictionary.kana.trim().to_string())
}

// Mots de ma base employés dans la phrase, chacun avec juste (true) ou faux (false).
// Un mot employé deux fois est faux si l'une des deux fois l'est.
// - Phrase correcte : les mots de la correction, ou de la référence si la correction n'est pas
//   espacée (les garde-fous la remplacent par ma réponse, souvent écrite d'un bloc).
// - Sinon : les mots de la correction, faux s'ils sont en rouge. Correction non espacée :
//   impossible de savoir quel mot est faux, aucune note (rien plutôt qu'une note au hasard).
pub(super) fn word_notes(
    parts: &[CorrectionPart],
    correct: bool,
    correction: &str,
    reference: &str,
    knowledge: &Knowledge,
) -> Vec<(String, bool)> {
    let spaced = |text: &str| text.split_whitespace().nth(1).is_some();
    let tokens: Vec<(&str, bool)> = if correct {
        let source = if spaced(correction) {
            correction
        } else {
            reference
        };
        source.split_whitespace().map(|t| (t, true)).collect()
    } else if spaced(correction) {
        parts
            .iter()
            .flat_map(|p| p.text.split_whitespace().map(move |t| (t, !p.changed)))
            .collect()
    } else {
        Vec::new()
    };
    let mut notes: Vec<(String, bool)> = Vec::new();
    for (token, ok) in tokens {
        let Some(word) = base_word(token, knowledge) else {
            continue;
        };
        match notes.iter_mut().find(|(w, _)| *w == word) {
            Some(note) => note.1 = note.1 && ok,
            None => notes.push((word, ok)),
        }
    }
    notes
}

// Phrase où les mots ont servi, gardée avec chaque note (D114 A).
pub(super) struct UsageContext<'a> {
    pub(super) french: &'a str,
    pub(super) answer: &'a str,
    pub(super) correction: &'a str,
    pub(super) verdict: &'a str, // "correct", "almost" ou "wrong"
}

// Enregistre les notes, en une transaction. Un mot qui correspond à plusieurs éléments
// (homonymes : かみ 紙 / 髪) n'est pas noté : impossible de savoir lequel j'ai employé.
pub(super) async fn record_usage(
    pool: &SqlitePool,
    notes: &[(String, bool)],
    context: &UsageContext<'_>,
    now: DateTime<Utc>,
) -> Result<(), AppError> {
    let mut tx = pool.begin().await?;
    for (kana, ok) in notes {
        let cards: Vec<i64> = sqlx::query_scalar(
            "SELECT c.id FROM card c JOIN item i ON i.id = c.item_id
             WHERE c.direction = 'usage' AND i.kind = 'vocab' AND i.active = 1
               AND trim(i.kana) = ?",
        )
        .bind(kana)
        .fetch_all(&mut *tx)
        .await?;
        let [card_id] = cards[..] else {
            if cards.len() > 1 {
                log::info!("Utilisation non notée (homonymes) : {kana}");
            }
            continue;
        };
        let rating = if *ok {
            ReviewRating::Good
        } else {
            ReviewRating::Again
        };
        let (_, log_id) = rate_card(&mut tx, card_id, rating, now).await?;
        sqlx::query(
            "INSERT INTO usage_context (review_log_id, french, answer, correction, verdict)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(log_id)
        .bind(context.french)
        .bind(context.answer)
        .bind(context.correction)
        .bind(context.verdict)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;
    use sqlx::sqlite::SqlitePoolOptions;

    use super::*;
    use crate::conjugation::{VerbType, conjugate};
    use crate::items::KnownWord;

    fn word(kana: &str, kanji: Option<&str>) -> KnownWord {
        KnownWord {
            kana: kana.into(),
            kanji: kanji.map(String::from),
            meanings: vec!["x".into()],
            word_type: None,
        }
    }

    fn knowledge() -> Knowledge {
        Knowledge {
            words: vec![
                word("いく", Some("行く")),
                word("がっこう", Some("学校")),
                word("です", None),
                word("おとうと", None),
            ],
            conjugations: vec![
                conjugate("いく", Some("行く"), VerbType::U).unwrap(),
                conjugate("です", None, VerbType::Irregular).unwrap(),
            ],
            ..Knowledge::default()
        }
    }

    #[test]
    fn mot_de_base_des_mots_de_phrase() {
        let k = knowledge();
        assert_eq!(base_word("いきます。", &k).as_deref(), Some("いく"));
        assert_eq!(base_word("行きます", &k).as_deref(), Some("いく"));
        assert_eq!(base_word("学校", &k).as_deref(), Some("がっこう"));
        // Particules (で avant la forme en て de だ), copule et ses formes : pas notées.
        assert_eq!(base_word("で", &k), None);
        assert_eq!(base_word("です", &k), None);
        assert_eq!(base_word("じゃないです", &k), None);
        assert_eq!(base_word("ねこ", &k), None); // hors de ma base
    }

    fn part(text: &str, changed: bool) -> CorrectionPart {
        CorrectionPart {
            text: text.into(),
            changed,
        }
    }

    #[test]
    fn notes_selon_les_mots_en_rouge() {
        let k = knowledge();
        let correction = "おとうと は がっこう に いきます";
        let parts = [
            part("おとうと は ", false),
            part("がっこう", true),
            part(" に いきます", false),
        ];
        assert_eq!(
            word_notes(&parts, false, correction, correction, &k),
            [
                ("おとうと".into(), true),
                ("がっこう".into(), false),
                ("いく".into(), true)
            ]
        );
        // Correcte mais correction non espacée (remplacée par ma réponse) : la référence sert.
        let notes = word_notes(&[], true, "おとうとはがっこうにいきます", correction, &k);
        assert_eq!(notes.len(), 3);
        assert!(notes.iter().all(|(_, ok)| *ok));
        // Fausse et non espacée : aucune note.
        assert!(
            word_notes(
                &[part("x", true)],
                false,
                "おとうとはがっこう",
                correction,
                &k
            )
            .is_empty()
        );
    }

    #[test]
    fn notes_enregistrees_avec_leur_phrase() {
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
                     (1, 'vocab', 'いく', 'aller'), (1, 'vocab', 'かみ', 'papier'),
                     (1, 'vocab', 'かみ', 'cheveux');
                 INSERT INTO card (item_id, direction) VALUES (1, 'usage'), (2, 'usage'), (3, 'usage');",
            )
            .execute(&pool)
            .await
            .unwrap();
            let now = Utc.with_ymd_and_hms(2026, 12, 3, 12, 0, 0).unwrap();
            let context = UsageContext {
                french: "Je vais.",
                answer: "いきます",
                correction: "いきます",
                verdict: "correct",
            };
            let notes = [("いく".to_string(), true), ("かみ".to_string(), false)];
            record_usage(&pool, &notes, &context, now).await.unwrap();

            // いく noté "Bien" (3) avec sa phrase ; かみ (homonymes) non noté.
            let logs: Vec<(i64, i64, String)> = sqlx::query_as(
                "SELECT c.item_id, r.rating, u.french FROM review_log r
                 JOIN card c ON c.id = r.card_id JOIN usage_context u ON u.review_log_id = r.id",
            )
            .fetch_all(&pool)
            .await
            .unwrap();
            assert_eq!(logs, [(1, 3, "Je vais.".to_string())]);
        });
    }
}

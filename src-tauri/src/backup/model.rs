// Contenu d'un fichier de sauvegarde : une liste par table, colonne pour colonne.
// deny_unknown_fields : un fichier modifié à la main ou d'une autre application est refusé
// au lieu d'être importé à moitié.

use crate::error::AppError;

// Identifie nos fichiers, et leur format (à augmenter si la forme change).
pub(super) const FORMAT: &str = "kougakushin";
// 2 : manuels (book) ajoutés ; 3 : sens des mots en liste (item_meaning, D43), état "je
// connais" des emplois de particules et formes de conjugaison (card.form, conjugation_form) ;
// 4 : topics (D62) ; 5 : fiches kanji (lectures on et kun, D67 A) ; 6 : phrases des cartes
// "utilisation" (usage_context, D114 A) ; 7 : carnet de règles (cartes sans élément avec
// rule_key, parties vues en cours, D139 A) ; 8 : défis du carnet (parties et réponses, D138 A) ;
// 9 : verbe d'état choisi (item.state_verb, D156 A).
// Les fichiers v3 à v8 restent importables (sans topic, sans fiche kanji, sans phrases, sans
// carnet, sans défi, sans choix de verbe d'état).
pub(super) const VERSION: u32 = 9;
const OLDEST_SUPPORTED_VERSION: u32 = 3;

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct BookRecord {
    pub(super) id: i64,
    pub(super) title: String,
    pub(super) created_at: String,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct TopicRecord {
    pub(super) id: i64,
    pub(super) book_id: i64,
    pub(super) number: i64,
    pub(super) title: String,
    pub(super) created_at: String,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct LessonRecord {
    pub(super) id: i64,
    pub(super) book_id: Option<i64>,
    // Absent des fichiers v3 : leçon hors topic.
    #[serde(default)]
    pub(super) topic_id: Option<i64>,
    pub(super) title: String,
    pub(super) date: String,
    pub(super) notes: Option<String>,
    pub(super) created_at: String,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ItemRecord {
    pub(super) id: i64,
    pub(super) lesson_id: i64,
    pub(super) kind: String,
    pub(super) active: bool,
    pub(super) kana: Option<String>,
    pub(super) romaji: Option<String>,
    pub(super) kanji: Option<String>,
    pub(super) meaning: Option<String>,
    pub(super) word_type: Option<String>,
    pub(super) title: Option<String>,
    pub(super) explanation: Option<String>,
    // Fiche kanji (D67 A) ; absentes des fichiers v3 et v4.
    #[serde(default)]
    pub(super) on_readings: Option<String>,
    #[serde(default)]
    pub(super) kun_readings: Option<String>,
    // Verbe d'état choisi (D156 A) ; absent des fichiers v3 à v8 (= automatique).
    #[serde(default)]
    pub(super) state_verb: Option<bool>,
    pub(super) example_jp: Option<String>,
    pub(super) example_fr: Option<String>,
    pub(super) created_at: String,
    pub(super) updated_at: String,
}

// Un sens d'un mot. ItemRecord garde la colonne meaning : texte dérivé de ces sens ("je; moi").
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ItemMeaningRecord {
    pub(super) item_id: i64,
    pub(super) position: i64,
    pub(super) meaning: String,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct CardRecord {
    pub(super) id: i64,
    pub(super) item_id: Option<i64>, // None pour une carte du carnet de règles (v7)
    // Règle du carnet (v7) ; absente des fichiers plus anciens.
    #[serde(default)]
    pub(super) rule_key: Option<String>,
    pub(super) direction: String,
    pub(super) form: Option<String>, // forme de conjugaison, pour direction = "conjugation"
    pub(super) next_review_at: String,
    pub(super) stability: f64,
    pub(super) difficulty: f64,
    pub(super) elapsed_days: i64,
    pub(super) scheduled_days: i64,
    pub(super) reps: i64,
    pub(super) lapses: i64,
    pub(super) state: i64,
    pub(super) last_review: Option<String>,
    pub(super) created_at: String,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ReviewLogRecord {
    pub(super) id: i64,
    pub(super) card_id: i64,
    pub(super) rating: i64,
    pub(super) state: i64,
    pub(super) elapsed_days: i64,
    pub(super) scheduled_days: i64,
    pub(super) reviewed_at: String,
}

// Phrase d'une note de carte "utilisation" (D114 A).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct UsageContextRecord {
    pub(super) review_log_id: i64,
    pub(super) french: String,
    pub(super) answer: String,
    pub(super) correction: String,
    pub(super) verdict: String,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct SettingRecord {
    pub(super) key: String,
    pub(super) value: String,
}

// Emploi de particule. Le catalogue est corrigeable (D45) : il est sauvegardé en entier.
// Les champs de texte sont facultatifs pour relire les fichiers du 2026-11-25, qui ne
// contenaient que `id` et `active` (l'import ne remet alors que l'état coché).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ParticleUsageRecord {
    pub(super) id: i64,
    pub(super) active: bool,
    #[serde(default)]
    pub(super) particle: Option<String>,
    #[serde(default)]
    pub(super) usage: Option<String>,
    #[serde(default)]
    pub(super) explanation: Option<String>,
    #[serde(default)]
    pub(super) example_jp: Option<String>,
    #[serde(default)]
    pub(super) example_fr: Option<String>,
    #[serde(default)]
    pub(super) position: Option<i64>,
}

impl ParticleUsageRecord {
    // Vrai si la ligne contient tout l'emploi (format complet).
    pub(super) fn is_complete(&self) -> bool {
        self.particle.is_some()
            && self.usage.is_some()
            && self.explanation.is_some()
            && self.example_jp.is_some()
            && self.example_fr.is_some()
            && self.position.is_some()
    }
}

// Correction manuelle d'une forme de conjugaison (D46).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ConjugationOverrideRecord {
    pub(super) item_id: i64,
    pub(super) form: String,
    pub(super) kana: String,
    pub(super) kanji: Option<String>,
}

// Partie du carnet de règles cochée "vu en cours" (D137 A, v7).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct RulePartSeenRecord {
    pub(super) part: String,
    pub(super) seen_at: String,
}

// Partie de défi terminée (D138 A, v8).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ChallengeRunRecord {
    pub(super) id: i64,
    pub(super) challenge: String,
    pub(super) score: i64,
    pub(super) answered: i64,
    pub(super) best_streak: i64,
    pub(super) finished_at: String,
}

// Réponse donnée pendant un défi (D138 A, v8).
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ChallengeAttemptRecord {
    pub(super) id: i64,
    pub(super) run_id: i64,
    pub(super) element_key: String,
    pub(super) part: String,
    pub(super) correct: bool,
    pub(super) given: String,
    pub(super) answered_at: String,
}

// Interrupteur "je connais / pas encore" d'une forme verbale.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub(super) struct ConjugationFormRecord {
    pub(super) form: String,
    pub(super) known: bool,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Backup {
    pub(super) format: String,
    pub(super) version: u32,
    pub(super) exported_at: String, // UTC
    pub(super) books: Vec<BookRecord>,
    // Absent des fichiers v3 : aucun topic.
    #[serde(default)]
    pub(super) topics: Vec<TopicRecord>,
    pub(super) lessons: Vec<LessonRecord>,
    pub(super) items: Vec<ItemRecord>,
    pub(super) item_meanings: Vec<ItemMeaningRecord>,
    pub(super) cards: Vec<CardRecord>,
    pub(super) review_logs: Vec<ReviewLogRecord>,
    // Absent des fichiers v3 à v5 : aucune phrase.
    #[serde(default)]
    pub(super) usage_contexts: Vec<UsageContextRecord>,
    pub(super) settings: Vec<SettingRecord>,
    pub(super) particle_usages: Vec<ParticleUsageRecord>,
    pub(super) conjugation_forms: Vec<ConjugationFormRecord>,
    // Absent des fichiers du 2026-11-25 : liste vide.
    #[serde(default)]
    pub(super) conjugation_overrides: Vec<ConjugationOverrideRecord>,
    // Absent des fichiers v3 à v6 : aucune partie du carnet cochée.
    #[serde(default)]
    pub(super) rule_parts_seen: Vec<RulePartSeenRecord>,
    // Absent des fichiers v3 à v7 : aucun défi joué.
    #[serde(default)]
    pub(super) challenge_runs: Vec<ChallengeRunRecord>,
    #[serde(default)]
    pub(super) challenge_attempts: Vec<ChallengeAttemptRecord>,
}

impl Backup {
    // Texte JSON => sauvegarde, refusée si ce n'est pas un fichier Kōgakushin de version connue.
    pub(super) fn from_json(text: &str) -> Result<Backup, AppError> {
        let backup: Backup =
            serde_json::from_str(text).map_err(|e| AppError::InvalidBackup(e.to_string()))?;
        if backup.format != FORMAT {
            return Err(AppError::InvalidBackup(
                "ce n'est pas un fichier de sauvegarde Kōgakushin".into(),
            ));
        }
        if !(OLDEST_SUPPORTED_VERSION..=VERSION).contains(&backup.version) {
            return Err(AppError::InvalidBackup(format!(
                "version {} non prise en charge (attendue : {OLDEST_SUPPORTED_VERSION} à {VERSION})",
                backup.version
            )));
        }
        Ok(backup)
    }
}

// Nombre d'éléments importés, affiché après l'import.
#[derive(Debug, serde::Serialize)]
pub(crate) struct ImportReport {
    pub(super) books: usize,
    pub(super) topics: usize,
    pub(super) lessons: usize,
    pub(super) items: usize,
    pub(super) cards: usize,
    pub(super) review_logs: usize,
    // Sauvegarde automatique de l'état d'avant l'import (D23).
    pub(super) safety_backup: String,
}

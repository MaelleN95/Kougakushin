// Structures de données des cartes, règle de génération et conversions vers rs_fsrs.

use chrono::{DateTime, Local, NaiveDateTime, Utc};

use crate::conjugation::{
    self, AdjectiveForm, AdjectiveType, CardForm, ConjugationOverride, VerbForm, VerbType,
};
use crate::error::AppError;
use crate::items::ItemContent;
use crate::rules::{self, RuleElement};

// Format des dates en base : celui de datetime('now') de SQLite, en UTC.
// Toujours le même, pour que la comparaison de textes `next_review_at <= ?` reste chronologique.
const DB_DATE_FORMAT: &str = "%Y-%m-%d %H:%M:%S";

pub(crate) fn to_db_date(date: DateTime<Utc>) -> String {
    date.format(DB_DATE_FORMAT).to_string()
}

pub(crate) fn from_db_date(text: &str, field: &'static str) -> Result<DateTime<Utc>, AppError> {
    NaiveDateTime::parse_from_str(text, DB_DATE_FORMAT)
        .map(|naive| naive.and_utc())
        .map_err(|_| AppError::InvalidData(field))
}

// Minuit (heure locale) du jour de `now`, exprimé en UTC : début du "aujourd'hui" de l'utilisatrice.
pub(crate) fn start_of_local_day(now: DateTime<Utc>) -> DateTime<Utc> {
    now.with_timezone(&Local)
        .date_naive()
        .and_hms_opt(0, 0, 0)
        // earliest : en cas de changement d'heure, minuit peut être ambigu ou inexistant.
        .and_then(|midnight| midnight.and_local_timezone(Local).earliest())
        .map(|midnight| midnight.with_timezone(&Utc))
        .unwrap_or(now) // repli improbable : on compte alors à partir de maintenant
}

// Sens d'une carte (SPEC.md 3.3).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Direction {
    FrJp,      // français => japonais
    JpFr,      // japonais (kana) => français
    KanjiRead, // kanji => lecture + sens
    // forme du dictionnaire => forme conjuguée (D41) ; la forme est dans la colonne `form`
    Conjugation,
    KanjiMeaning,  // fiche kanji (D67 A) : caractère => sens
    KanjiReadings, // fiche kanji : caractère => lectures on et kun
    // Utilisation dans une phrase (D108 A) : notée par les séries de traduction, jamais
    // proposée dans Réviser.
    Usage,
    // Carnet de règles (D136 B) : consigne en français => japonais ("avril" => しがつ),
    // et japonais => consigne. La règle est dans la colonne `rule_key`.
    RuleProduce,
    RuleRecognize,
}

impl Direction {
    // Tous les sens possibles.
    pub(super) const ALL: [Direction; 9] = [
        Direction::FrJp,
        Direction::JpFr,
        Direction::KanjiRead,
        Direction::Conjugation,
        Direction::KanjiMeaning,
        Direction::KanjiReadings,
        Direction::Usage,
        Direction::RuleProduce,
        Direction::RuleRecognize,
    ];

    // Valeur de la colonne `direction` (plus de CHECK en base depuis la migration 20261126000200 :
    // cet enum est la seule liste des valeurs permises).
    pub(super) fn as_str(self) -> &'static str {
        match self {
            Direction::FrJp => "fr_jp",
            Direction::JpFr => "jp_fr",
            Direction::KanjiRead => "kanji_read",
            Direction::Conjugation => "conjugation",
            Direction::KanjiMeaning => "kanji_meaning",
            Direction::KanjiReadings => "kanji_readings",
            Direction::Usage => "usage",
            Direction::RuleProduce => "rule_produce",
            Direction::RuleRecognize => "rule_recognize",
        }
    }

    // Inverse de as_str ; texte inconnu => None.
    fn from_db(value: &str) -> Option<Direction> {
        Direction::ALL.into_iter().find(|d| d.as_str() == value)
    }
}

// Identité d'une carte pour un élément : son sens, et sa forme pour une carte de conjugaison.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct CardKey {
    pub(super) direction: Direction,
    pub(super) form: Option<CardForm>,
}

impl CardKey {
    fn plain(direction: Direction) -> CardKey {
        CardKey {
            direction,
            form: None,
        }
    }

    pub(super) fn conjugation(form: VerbForm) -> CardKey {
        CardKey {
            direction: Direction::Conjugation,
            form: Some(CardForm::Verb(form)),
        }
    }

    // Carte d'une forme polie d'adjectif (D142 A).
    pub(super) fn adjective(form: AdjectiveForm) -> CardKey {
        CardKey {
            direction: Direction::Conjugation,
            form: Some(CardForm::Adjective(form)),
        }
    }

    // Colonnes direction + form => clé ; None si une valeur est inconnue ou incohérente.
    pub(super) fn from_db(direction: &str, form: Option<&str>) -> Option<CardKey> {
        let direction = Direction::from_db(direction)?;
        match (direction, form) {
            (Direction::Conjugation, Some(form)) => CardForm::from_db(form).map(|form| CardKey {
                direction,
                form: Some(form),
            }),
            (Direction::Conjugation, None) | (_, Some(_)) => None,
            (direction, None) => Some(CardKey::plain(direction)),
        }
    }
}

// Cartes qu'un élément doit avoir : 2 par mot, 3 s'il a un kanji, aucune pour la grammaire,
// plus une carte de conjugaison par forme connue pour un verbe conjugable (D41), plus les 4
// formes polies d'un adjectif dont le type est coché dans le carnet (D142 A, D144 B), plus la
// carte "utilisation" de chaque mot sauf la copule (D108 A, migration 20261203000100).
// Même règle que les rattrapages SQL des migrations 20261122100000 et 20261126000200.
pub(super) fn wanted_cards(
    content: &ItemContent,
    known_forms: &[VerbForm],
    known_adjectives: &[AdjectiveType],
) -> Vec<CardKey> {
    match content {
        ItemContent::Vocab {
            kana,
            kanji,
            word_type,
            ..
        } => {
            let mut cards = vec![
                CardKey::plain(Direction::FrJp),
                CardKey::plain(Direction::JpFr),
            ];
            // is_some_and : Some avec une condition vraie ; un kanji vide ne compte pas.
            if kanji.as_deref().is_some_and(|k| !k.trim().is_empty()) {
                cards.push(CardKey::plain(Direction::KanjiRead));
            }
            // and_then : None si ce n'est pas un verbe. Un verbe dont la terminaison ne
            // correspond pas au type n'a pas de cartes de conjugaison (signalé dans Éléments).
            let verb_type = word_type.and_then(VerbType::from_word_type);
            if verb_type.is_some_and(|t| conjugation::conjugate(kana, None, t).is_ok()) {
                // Formes en ている : pas pour tous les verbes (D154 A, verb_has_form).
                cards.extend(
                    known_forms
                        .iter()
                        .copied()
                        .filter(|&f| conjugation::verb_has_form(kana, f))
                        .map(CardKey::conjugation),
                );
            }
            // Adjectif d'un type vu en cours, dont les formes se calculent.
            let adjective_type = word_type
                .and_then(AdjectiveType::from_word_type)
                .filter(|t| known_adjectives.contains(t));
            if adjective_type
                .is_some_and(|t| conjugation::adjective_polite(kana, None, t, &[]).is_ok())
            {
                cards.extend(AdjectiveForm::ALL.map(CardKey::adjective));
            }
            if !conjugation::is_copula(kana) {
                cards.push(CardKey::plain(Direction::Usage));
            }
            cards
        }
        ItemContent::Grammar { .. } => Vec::new(),
        // Lectures : carte seulement si au moins une lecture est saisie.
        ItemContent::Kanji {
            on_readings,
            kun_readings,
            ..
        } => {
            let mut cards = vec![CardKey::plain(Direction::KanjiMeaning)];
            let has_reading = [on_readings, kun_readings]
                .iter()
                .any(|r| r.as_deref().is_some_and(|r| !r.trim().is_empty()));
            if has_reading {
                cards.push(CardKey::plain(Direction::KanjiReadings));
            }
            cards
        }
    }
}

// --- État FSRS ---

// Colonnes FSRS d'une carte, telles que stockées.
#[derive(Debug, sqlx::FromRow)]
pub(super) struct FsrsRow {
    next_review_at: String,
    stability: f64,
    difficulty: f64,
    elapsed_days: i64,
    scheduled_days: i64,
    reps: i64,
    lapses: i64,
    state: i64,
    last_review: Option<String>,
}

fn state_from_db(value: i64) -> Result<rs_fsrs::State, AppError> {
    match value {
        0 => Ok(rs_fsrs::State::New),
        1 => Ok(rs_fsrs::State::Learning),
        2 => Ok(rs_fsrs::State::Review),
        3 => Ok(rs_fsrs::State::Relearning),
        _ => Err(AppError::InvalidData("state")),
    }
}

// Valeur stockée pour un état (0 à 3, comme les discriminants de rs_fsrs::State).
pub(super) fn state_to_db(state: rs_fsrs::State) -> i64 {
    state as i64
}

impl FsrsRow {
    // Ligne => carte rs_fsrs prête à être planifiée.
    pub(super) fn to_fsrs(&self, now: DateTime<Utc>) -> Result<rs_fsrs::Card, AppError> {
        Ok(rs_fsrs::Card {
            due: from_db_date(&self.next_review_at, "next_review_at")?,
            stability: self.stability,
            difficulty: self.difficulty,
            elapsed_days: self.elapsed_days,
            scheduled_days: self.scheduled_days,
            reps: i32::try_from(self.reps).map_err(|_| AppError::InvalidData("reps"))?,
            lapses: i32::try_from(self.lapses).map_err(|_| AppError::InvalidData("lapses"))?,
            state: state_from_db(self.state)?,
            // Jamais révisée : rs_fsrs ignore cette date pour une carte nouvelle.
            last_review: match &self.last_review {
                Some(text) => from_db_date(text, "last_review")?,
                None => now,
            },
        })
    }
}

// Note donnée par l'utilisatrice. En JSON : "again", "hard", "good", "easy".
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ReviewRating {
    Again, // À revoir
    Hard,  // Difficile
    Good,  // Bien
    Easy,  // Facile
}

impl ReviewRating {
    pub(super) fn to_fsrs(self) -> rs_fsrs::Rating {
        match self {
            ReviewRating::Again => rs_fsrs::Rating::Again,
            ReviewRating::Hard => rs_fsrs::Rating::Hard,
            ReviewRating::Good => rs_fsrs::Rating::Good,
            ReviewRating::Easy => rs_fsrs::Rating::Easy,
        }
    }
}

// --- Session de révision ---

// Cartes concernées par une session : une leçon, un topic (D62), un manuel entier (D30), ou
// tout. Copy : trois Option<i64>, copiés sans coût à chaque requête.
#[derive(Debug, Clone, Copy, Default)]
pub(super) struct SessionScope {
    pub(super) lesson_id: Option<i64>,
    pub(super) book_id: Option<i64>,
    pub(super) topic_id: Option<i64>,
    // Session de l'onglet Kanji (D70 B) : seulement les cartes des fiches kanji.
    pub(super) kanji_only: bool,
    // Session "Carnet de règles" (D140 A) : seulement les cartes du carnet. Sans portée, les
    // cartes du carnet sont mêlées aux mots ; avec une leçon, un topic, un manuel ou les
    // kanji, elles sont exclues.
    pub(super) rules_only: bool,
}

// Ligne brute : carte + champs utiles de son élément, ou la clé de sa règle du carnet.
#[derive(Debug, sqlx::FromRow)]
pub(super) struct SessionRow {
    card_id: i64,
    item_id: Option<i64>,     // None pour une carte du carnet de règles
    rule_key: Option<String>, // seulement pour une carte du carnet
    direction: String,
    form: Option<String>,
    state: i64,
    word_type: Option<String>,
    kana: Option<String>,
    romaji: Option<String>,
    kanji: Option<String>,
    on_readings: Option<String>,
    kun_readings: Option<String>,
    example_jp: Option<String>,
    example_fr: Option<String>,
    // Sens de l'élément (table item_meaning), en tableau JSON décodé par sqlx.
    #[sqlx(json)]
    meanings: Vec<String>,
    // Corrections manuelles de conjugaison du verbe (D46), en tableau JSON.
    #[sqlx(json)]
    overrides: Vec<ConjugationOverride>,
}

// Question d'une carte de conjugaison, calculée par le code : "たべる - forme en て ?" => たべて.
// Pour la forme du dictionnaire, la question part de la forme en ます (たべます => たべる).
#[derive(Debug, serde::Serialize)]
pub(crate) struct ConjugationQuiz {
    form: CardForm,
    question_kana: String,
    question_kanji: Option<String>,
    answer_kana: String,
    answer_kanji: Option<String>,
}

impl ConjugationQuiz {
    // None si le verbe ne se conjugue pas (type absent ou terminaison incompatible).
    fn build(
        kana: &str,
        kanji: Option<&str>,
        word_type: Option<&str>,
        overrides: &[ConjugationOverride],
        form: CardForm,
    ) -> Option<ConjugationQuiz> {
        let form = match form {
            CardForm::Verb(form) => form,
            CardForm::Adjective(form) => {
                return Self::build_adjective(kana, kanji, word_type, overrides, form);
            }
        };
        let verb_type = word_type.and_then(VerbType::from_db)?;
        let mut forms = conjugation::conjugate(kana, kanji, verb_type).ok()?;
        conjugation::apply_overrides(&mut forms, overrides);
        let find = |wanted: VerbForm| forms.iter().find(|f| f.form == wanted);
        let question_form = if form == VerbForm::Dictionary {
            VerbForm::Masu
        } else {
            VerbForm::Dictionary
        };
        let question = find(question_form)?;
        let answer = find(form)?;
        Some(ConjugationQuiz {
            form: CardForm::Verb(form),
            question_kana: question.kana.clone(),
            question_kanji: question.kanji.clone(),
            answer_kana: answer.kana.clone(),
            answer_kanji: answer.kanji.clone(),
        })
    }
}

impl ConjugationQuiz {
    // Adjectif : la question est le mot tel qu'il est enregistré (たかい, しずか), la réponse
    // sa forme polie demandée. None si le mot n'est pas un adjectif qui se conjugue.
    fn build_adjective(
        kana: &str,
        kanji: Option<&str>,
        word_type: Option<&str>,
        overrides: &[ConjugationOverride],
        form: AdjectiveForm,
    ) -> Option<ConjugationQuiz> {
        let adjective_type = word_type.and_then(AdjectiveType::from_db)?;
        let forms = conjugation::adjective_polite(kana, kanji, adjective_type, overrides).ok()?;
        let answer = forms.into_iter().find(|f| f.form == form)?;
        Some(ConjugationQuiz {
            form: CardForm::Adjective(form),
            question_kana: kana.trim().to_string(),
            question_kanji: kanji
                .map(str::trim)
                .filter(|k| !k.is_empty())
                .map(str::to_string),
            answer_kana: answer.kana,
            answer_kanji: answer.kanji,
        })
    }
}

// Carte du carnet de règles : l'élément du catalogue et le nom de sa partie ("Les mois").
// flatten : en JSON, les champs de l'élément sont au même niveau que part_name.
#[derive(Debug, serde::Serialize)]
pub(crate) struct RuleQuiz {
    part_name: &'static str,
    #[serde(flatten)]
    element: RuleElement,
}

// Où en est une carte, pour les compteurs sous la carte de révision (D100 A).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ReviewState {
    New,      // jamais révisée (state FSRS 0)
    Learning, // en apprentissage ou réapprentissage (state 1 ou 3)
    Review,   // apprise, revenue à son échéance (state 2)
}

impl ReviewState {
    fn from_db(state: i64) -> Result<ReviewState, AppError> {
        match state {
            0 => Ok(ReviewState::New),
            1 | 3 => Ok(ReviewState::Learning),
            2 => Ok(ReviewState::Review),
            _ => Err(AppError::InvalidData("state")),
        }
    }
}

// Carte à réviser, envoyée au front : de quoi poser la question et montrer la réponse.
#[derive(Debug, serde::Serialize)]
pub(crate) struct ReviewCard {
    card_id: i64,
    // Élément de la carte : sert au front à retrouver son grade dans l'instantané (D100 A).
    // None pour une carte du carnet, qui n'a pas de grade (D141 A).
    item_id: Option<i64>,
    direction: Direction,
    // Rempli seulement pour direction = conjugation.
    conjugation: Option<ConjugationQuiz>,
    // Rempli seulement pour une carte du carnet (rule_produce, rule_recognize).
    rule: Option<RuleQuiz>,
    state: ReviewState,
    kana: Option<String>, // None pour une fiche kanji
    romaji: Option<String>,
    kanji: Option<String>, // le caractère, pour une fiche kanji
    meanings: Vec<String>, // au moins un, dans l'ordre de saisie
    on_readings: Option<String>,
    kun_readings: Option<String>,
    example_jp: Option<String>,
    example_fr: Option<String>,
}

impl SessionRow {
    // Ok(None) : carte de conjugaison d'un verbe qui ne se conjugue pas (ex. données importées
    // incohérentes), ou carte du carnet dont la règle n'existe plus ; écartée de la session
    // plutôt que de bloquer toutes les révisions.
    pub(super) fn into_review_card(self) -> Result<Option<ReviewCard>, AppError> {
        let key = CardKey::from_db(&self.direction, self.form.as_deref())
            .ok_or(AppError::InvalidData("direction"))?;
        if let Some(rule_key) = self.rule_key.clone() {
            return self.into_rule_card(key.direction, rule_key);
        }
        let item_id = self.item_id.ok_or(AppError::InvalidData("item_id"))?;
        // Fiche kanji : pas de kana, le caractère est dans `kanji`. Mot : kana obligatoire.
        let is_kanji_card = matches!(
            key.direction,
            Direction::KanjiMeaning | Direction::KanjiReadings
        );
        if is_kanji_card && self.kanji.is_none() {
            return Err(AppError::InvalidData("kanji"));
        }
        if !is_kanji_card && self.kana.is_none() {
            return Err(AppError::InvalidData("kana"));
        }
        // Une carte sans sens ne pourrait être ni posée (fr_jp) ni corrigée (jp_fr).
        if self.meanings.is_empty() {
            return Err(AppError::InvalidData("meanings"));
        }
        let conjugation = match key.form {
            Some(form) => {
                let quiz = ConjugationQuiz::build(
                    self.kana.as_deref().unwrap_or_default(),
                    self.kanji.as_deref(),
                    self.word_type.as_deref(),
                    &self.overrides,
                    form,
                );
                if quiz.is_none() {
                    log::warn!(
                        "Carte de conjugaison {} écartée : mot non conjugable",
                        self.card_id
                    );
                    return Ok(None);
                }
                quiz
            }
            None => None,
        };
        Ok(Some(ReviewCard {
            card_id: self.card_id,
            item_id: Some(item_id),
            direction: key.direction,
            conjugation,
            rule: None,
            state: ReviewState::from_db(self.state)?,
            kana: self.kana,
            romaji: self.romaji,
            kanji: self.kanji,
            meanings: self.meanings,
            on_readings: self.on_readings,
            kun_readings: self.kun_readings,
            example_jp: self.example_jp,
            example_fr: self.example_fr,
        }))
    }
}

impl SessionRow {
    // Carte du carnet : la question et la réponse viennent du catalogue (module rules).
    fn into_rule_card(
        self,
        direction: Direction,
        rule_key: String,
    ) -> Result<Option<ReviewCard>, AppError> {
        if !matches!(direction, Direction::RuleProduce | Direction::RuleRecognize) {
            return Err(AppError::InvalidData("direction"));
        }
        let Some((part, element)) = rules::find_element(&rule_key) else {
            log::warn!(
                "Carte du carnet {} écartée : règle inconnue ({rule_key})",
                self.card_id
            );
            return Ok(None);
        };
        Ok(Some(ReviewCard {
            card_id: self.card_id,
            item_id: None,
            direction,
            conjugation: None,
            rule: Some(RuleQuiz {
                part_name: part.name,
                element,
            }),
            state: ReviewState::from_db(self.state)?,
            kana: None,
            romaji: None,
            kanji: None,
            meanings: Vec::new(),
            on_readings: None,
            kun_readings: None,
            example_jp: None,
            example_fr: None,
        }))
    }
}

// --- Progression des fiches kanji (onglet Kanji, D70 B) ---

// Où en est un kanji : jamais révisé, à revoir aujourd'hui, ou appris et pas encore dû.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum KanjiStatus {
    New,      // aucune de ses cartes n'a été révisée
    Due,      // au moins une carte vue est à réviser maintenant
    Learning, // cartes vues, aucune due pour l'instant
}

// Ligne brute : une fiche kanji et le résumé de ses cartes.
#[derive(Debug, sqlx::FromRow)]
pub(super) struct KanjiProgressRow {
    pub(super) id: i64,
    pub(super) character: String,
    pub(super) active: bool,
    pub(super) lesson_id: i64,
    #[sqlx(json)]
    pub(super) meanings: Vec<String>,
    pub(super) on_readings: Option<String>,
    pub(super) kun_readings: Option<String>,
    pub(super) seen: i64, // cartes déjà révisées
    pub(super) due: i64,  // cartes révisées et dues maintenant
}

// Case de la grille des kanji, envoyée au front, avec de quoi remplir sa fiche (lectures).
// Le grade n'est pas ici : il vient de list_word_progress (module stats, D77 A).
#[derive(Debug, serde::Serialize)]
pub(crate) struct KanjiProgress {
    id: i64,
    character: String,
    active: bool,
    lesson_id: i64,
    meanings: Vec<String>,
    on_readings: Option<String>,
    kun_readings: Option<String>,
    status: KanjiStatus,
}

impl From<KanjiProgressRow> for KanjiProgress {
    fn from(row: KanjiProgressRow) -> Self {
        let status = if row.seen == 0 {
            KanjiStatus::New
        } else if row.due > 0 {
            KanjiStatus::Due
        } else {
            KanjiStatus::Learning
        };
        KanjiProgress {
            id: row.id,
            character: row.character,
            active: row.active,
            lesson_id: row.lesson_id,
            meanings: row.meanings,
            on_readings: row.on_readings,
            kun_readings: row.kun_readings,
            status,
        }
    }
}

// Session de révision envoyée au front.
#[derive(Debug, serde::Serialize)]
pub(crate) struct ReviewSession {
    pub(super) cards: Vec<ReviewCard>,
    // Vrai s'il existe d'autres nouvelles cartes que celles proposées (limite du jour atteinte).
    pub(super) more_new_available: bool,
}

// Résultat d'une révision : date de prochaine révision (UTC, format de la base).
#[derive(Debug, serde::Serialize)]
pub(crate) struct ReviewResult {
    pub(super) next_review_at: String,
}

#[cfg(test)]
mod tests {
    use chrono::{Duration, Utc};

    use super::{
        CardKey, ConjugationQuiz, Direction, from_db_date, start_of_local_day, state_from_db,
        state_to_db, to_db_date, wanted_cards,
    };
    use crate::conjugation::{AdjectiveForm, AdjectiveType, CardForm, VerbForm};
    use crate::items::{ItemContent, WordType};

    fn vocab(kanji: Option<&str>) -> ItemContent {
        verb("たべる", kanji, None)
    }

    fn verb(kana: &str, kanji: Option<&str>, word_type: Option<WordType>) -> ItemContent {
        ItemContent::Vocab {
            kana: kana.into(),
            romaji: None,
            kanji: kanji.map(String::from),
            meanings: vec!["manger".into()],
            word_type,
        }
    }

    // Sens seuls (sans forme), pour comparer simplement.
    fn directions(content: &ItemContent, known: &[VerbForm]) -> Vec<Direction> {
        wanted_cards(content, known, &[])
            .into_iter()
            .map(|k| k.direction)
            .collect()
    }

    #[test]
    fn fiche_kanji_carte_sens_et_carte_lectures_si_saisies() {
        let kanji = |on: Option<&str>, kun: Option<&str>| ItemContent::Kanji {
            character: "食".into(),
            meanings: vec!["manger".into()],
            on_readings: on.map(String::from),
            kun_readings: kun.map(String::from),
        };
        let directions = |content: &ItemContent| -> Vec<Direction> {
            wanted_cards(content, &[VerbForm::Masu], &[])
                .into_iter()
                .map(|k| k.direction)
                .collect()
        };
        assert_eq!(
            directions(&kanji(Some("ショク"), None)),
            [Direction::KanjiMeaning, Direction::KanjiReadings]
        );
        // Aucune lecture (ou que des espaces) : pas de carte de lectures.
        assert_eq!(
            directions(&kanji(None, Some("  "))),
            [Direction::KanjiMeaning]
        );
        assert_eq!(
            CardKey::from_db("kanji_readings", None).map(|k| k.direction),
            Some(Direction::KanjiReadings)
        );
    }

    #[test]
    fn regle_de_generation() {
        use Direction::*;
        let known = [VerbForm::Masu];
        assert_eq!(directions(&vocab(None), &known), vec![FrJp, JpFr, Usage]);
        assert_eq!(
            directions(&vocab(Some("  ")), &known),
            vec![FrJp, JpFr, Usage]
        );
        assert_eq!(
            directions(&vocab(Some("食べる")), &known),
            vec![FrJp, JpFr, KanjiRead, Usage]
        );
        // La copule n'a pas de carte "utilisation" (D108 A).
        assert_eq!(
            directions(&verb("です", None, None), &known),
            vec![FrJp, JpFr]
        );
        let grammar = ItemContent::Grammar {
            title: "t".into(),
            explanation: "e".into(),
        };
        assert!(wanted_cards(&grammar, &known, &[]).is_empty());
    }

    #[test]
    fn une_carte_de_conjugaison_par_forme_connue() {
        let known = [VerbForm::Masu, VerbForm::Te];
        let ru = verb("たべる", None, Some(WordType::RuVerb));
        assert_eq!(
            wanted_cards(&ru, &known, &[])[2..4],
            [
                CardKey::conjugation(VerbForm::Masu),
                CardKey::conjugation(VerbForm::Te)
            ]
        );
        // Aucune forme connue, ou terminaison incompatible avec le type : pas de carte.
        // (2 cartes principales + la carte "utilisation")
        assert_eq!(wanted_cards(&ru, &[], &[]).len(), 3);
        let broken = verb("たべ", None, Some(WordType::RuVerb));
        assert_eq!(wanted_cards(&broken, &known, &[]).len(), 3);
        // Un nom n'a pas de conjugaison.
        let noun = verb("ほん", None, Some(WordType::Noun));
        assert_eq!(wanted_cards(&noun, &known, &[]).len(), 3);
    }

    #[test]
    fn cle_de_carte_depuis_la_base() {
        assert_eq!(
            CardKey::from_db("conjugation", Some("te")),
            Some(CardKey::conjugation(VerbForm::Te))
        );
        assert_eq!(
            CardKey::from_db("fr_jp", None).map(|k| k.direction),
            Some(Direction::FrJp)
        );
        // Incohérences : forme manquante, forme sur une carte ordinaire, valeurs inconnues.
        assert_eq!(CardKey::from_db("conjugation", None), None);
        assert_eq!(CardKey::from_db("fr_jp", Some("te")), None);
        assert_eq!(CardKey::from_db("conjugation", Some("volitive")), None);
        assert_eq!(CardKey::from_db("kanji", None), None);
    }

    #[test]
    fn question_de_conjugaison() {
        let te = ConjugationQuiz::build(
            "たべる",
            Some("食べる"),
            Some("ru_verb"),
            &[],
            CardForm::Verb(VerbForm::Te),
        )
        .unwrap();
        assert_eq!(
            (te.question_kana.as_str(), te.answer_kana.as_str()),
            ("たべる", "たべて")
        );
        assert_eq!(te.answer_kanji.as_deref(), Some("食べて"));
        // Forme du dictionnaire : la question part de la forme en ます.
        let dico = ConjugationQuiz::build(
            "いく",
            None,
            Some("u_verb"),
            &[],
            CardForm::Verb(VerbForm::Dictionary),
        )
        .unwrap();
        assert_eq!(
            (dico.question_kana.as_str(), dico.answer_kana.as_str()),
            ("いきます", "いく")
        );
        assert!(
            ConjugationQuiz::build(
                "たべる",
                None,
                Some("noun"),
                &[],
                CardForm::Verb(VerbForm::Te)
            )
            .is_none()
        );

        // Correction manuelle (D46) : いらっしゃる fait いらっしゃいます, pas いらっしゃります.
        let fix = [crate::conjugation::ConjugationOverride {
            form: "masu".into(),
            kana: "いらっしゃいます".into(),
            kanji: None,
        }];
        let masu = ConjugationQuiz::build(
            "いらっしゃる",
            None,
            Some("u_verb"),
            &fix,
            CardForm::Verb(VerbForm::Masu),
        )
        .unwrap();
        assert_eq!(masu.answer_kana, "いらっしゃいます");
    }

    #[test]
    fn direction_as_str_et_from_db_sont_inverses() {
        for direction in Direction::ALL {
            assert_eq!(Direction::from_db(direction.as_str()), Some(direction));
        }
        assert_eq!(Direction::from_db("kanji"), None);
    }

    #[test]
    fn etat_aller_retour() {
        for value in 0..=3 {
            assert_eq!(state_from_db(value).map(state_to_db).ok(), Some(value));
        }
        assert!(state_from_db(4).is_err());
    }

    #[test]
    fn etat_de_revision_pour_les_compteurs() {
        use super::ReviewState;
        assert_eq!(ReviewState::from_db(0).ok(), Some(ReviewState::New));
        assert_eq!(ReviewState::from_db(1).ok(), Some(ReviewState::Learning));
        assert_eq!(ReviewState::from_db(3).ok(), Some(ReviewState::Learning));
        assert_eq!(ReviewState::from_db(2).ok(), Some(ReviewState::Review));
        assert!(ReviewState::from_db(4).is_err());
    }

    #[test]
    fn date_aller_retour_a_la_seconde() {
        let text = "2026-11-22 08:30:05";
        let date = from_db_date(text, "next_review_at");
        assert_eq!(date.map(to_db_date).ok().as_deref(), Some(text));
        assert!(from_db_date("2026-11-22T08:30:05Z", "next_review_at").is_err());
    }

    #[test]
    fn debut_de_journee_locale_dans_les_24_dernieres_heures() {
        let now = Utc::now();
        let start = start_of_local_day(now);
        assert!(start <= now);
        assert!(now - start < Duration::hours(24));
    }

    #[test]
    fn cartes_d_un_adjectif_selon_les_types_coches() {
        let adjective = |kana: &str, t| ItemContent::Vocab {
            kana: kana.to_string(),
            kanji: None,
            romaji: None,
            word_type: Some(t),
            meanings: vec!["sens".to_string()],
        };
        let count = |content: &ItemContent, known: &[AdjectiveType]| {
            wanted_cards(content, &[], known)
                .iter()
                .filter(|k| k.direction == Direction::Conjugation)
                .count()
        };
        let high = adjective("たかい", WordType::IAdjective);
        assert_eq!(count(&high, &[]), 0);
        assert_eq!(count(&high, &[AdjectiveType::Na]), 0);
        assert_eq!(count(&high, &[AdjectiveType::I]), 4);
        // Adjectif en -i mal saisi : pas de cartes (rien à calculer).
        assert_eq!(
            count(
                &adjective("しずか", WordType::IAdjective),
                &[AdjectiveType::I]
            ),
            0
        );
        assert_eq!(
            count(
                &adjective("しずか", WordType::NaAdjective),
                &[AdjectiveType::Na]
            ),
            4
        );
        assert_eq!(
            CardKey::from_db("conjugation", Some("adj_past")),
            Some(CardKey::adjective(AdjectiveForm::Past))
        );
    }

    #[test]
    fn question_d_une_carte_d_adjectif() {
        let quiz = ConjugationQuiz::build(
            "いい",
            Some("良い"),
            Some("i_adjective"),
            &[],
            CardForm::Adjective(AdjectiveForm::Past),
        )
        .unwrap();
        assert_eq!(quiz.question_kana, "いい");
        assert_eq!(quiz.answer_kana, "よかったです");
        assert_eq!(quiz.answer_kanji.as_deref(), Some("良かったです"));
        // Un verbe n'a pas de forme d'adjectif.
        assert!(
            ConjugationQuiz::build(
                "たべる",
                None,
                Some("ru_verb"),
                &[],
                CardForm::Adjective(AdjectiveForm::Past)
            )
            .is_none()
        );
    }
}

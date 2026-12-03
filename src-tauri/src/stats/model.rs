// Grades par mot (D49 à D53) et statistiques de régularité (V2, point 3).
// Tout est calculé à l'affichage depuis l'état FSRS des cartes : rien n'est stocké.

use std::collections::HashMap;

use chrono::{DateTime, Duration, Local, NaiveDate, Utc};

// Seuils de stabilité FSRS, en jours (SPEC.md, V2 point 3).
const LEAF_DAYS: f64 = 7.0;
const FLOWER_DAYS: f64 = 21.0;
const SAKURA_DAYS: f64 = 90.0;

// Nombre de jours du calendrier de régularité (12 semaines).
pub(super) const CALENDAR_DAYS: i64 = 84;
// Fenêtre du taux de réussite, en jours.
const SUCCESS_WINDOW_DAYS: i64 = 30;

// Les 5 grades, du plus faible au plus fort : l'ordre de déclaration sert aux comparaisons
// (`Ord` dérivé), comme une échelle.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, serde::Serialize, serde::Deserialize,
)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Grade {
    Seed,   // 種 たね : jamais révisé
    Sprout, // 芽 め : en apprentissage, ou stabilité de moins de 7 jours
    Leaf,   // 葉 は : 7 à 21 jours
    Flower, // 花 はな : 21 à 90 jours, avec un vrai rappel
    Sakura, // 桜 さくら : 90 jours et plus, avec un vrai rappel
}

impl Grade {
    // Kanji du grade, pour le texte "Pour atteindre 花 : ..." (D112 A).
    fn kanji(self) -> &'static str {
        match self {
            Grade::Seed => "種",
            Grade::Sprout => "芽",
            Grade::Leaf => "葉",
            Grade::Flower => "花",
            Grade::Sakura => "桜",
        }
    }

    fn next(self) -> Option<Grade> {
        match self {
            Grade::Seed => Some(Grade::Sprout),
            Grade::Sprout => Some(Grade::Leaf),
            Grade::Leaf => Some(Grade::Flower),
            Grade::Flower => Some(Grade::Sakura),
            Grade::Sakura => None,
        }
    }

    // Stabilité minimale du grade, en jours (texte "le retenir ~21 jours").
    fn days(self) -> f64 {
        match self {
            Grade::Seed | Grade::Sprout => 0.0,
            Grade::Leaf => LEAF_DAYS,
            Grade::Flower => FLOWER_DAYS,
            Grade::Sakura => SAKURA_DAYS,
        }
    }
}

// Une carte d'un élément, telle que lue pour les statistiques.
#[derive(Debug, Clone, PartialEq, serde::Serialize, sqlx::FromRow)]
pub(crate) struct CardProgress {
    #[serde(skip)]
    pub(super) item_id: i64,
    pub(super) direction: String,
    pub(super) form: Option<String>, // forme de conjugaison, sinon None
    pub(super) state: i64,           // 0 nouvelle, 1 apprentissage, 2 révision, 3 réapprentissage
    pub(super) stability: f64,       // en jours
    pub(super) next_review_at: String,
    pub(super) reps: i64,
    // Au moins une note "Difficile" ou mieux alors que la carte était en révision (state 2) :
    // le mot a été retrouvé après une vraie pause.
    pub(super) real_recall: bool,
    pub(super) again_count: i64, // nombre de "À revoir"
    // Au moins une note "Difficile" ou mieux, à n'importe quel moment : pour la carte
    // "utilisation", au moins une phrase où le mot était juste (D111 A).
    pub(super) has_success: bool,
    // 5 dernières notes (1 À revoir ... 4 Facile), la plus récente d'abord.
    #[sqlx(json)]
    pub(super) recent_ratings: Vec<i64>,
}

// Grade d'une seule carte.
fn card_grade(card: &CardProgress) -> Grade {
    match card.state {
        0 => Grade::Seed,
        1 | 3 => Grade::Sprout,
        _ if card.stability < LEAF_DAYS => Grade::Sprout,
        _ if card.stability < FLOWER_DAYS => Grade::Leaf,
        // Sans vrai rappel, la stabilité seule ne prouve rien (ex. "Facile" à la 1re vue).
        _ if !card.real_recall => Grade::Leaf,
        _ if card.stability < SAKURA_DAYS => Grade::Flower,
        _ => Grade::Sakura,
    }
}

// Cartes qui donnent le grade : fr_jp et jp_fr pour un mot, sens et lectures pour une fiche
// kanji (D77 A). La conjugaison est à part.
fn is_main_card(kind: &str, direction: &str) -> bool {
    match kind {
        "vocab" => matches!(direction, "fr_jp" | "jp_fr"),
        "kanji" => matches!(direction, "kanji_meaning" | "kanji_readings"),
        _ => false,
    }
}

fn card_of<'a>(cards: &'a [CardProgress], direction: &str) -> Option<&'a CardProgress> {
    cards.iter().find(|c| c.direction == direction)
}

// Grade des cartes principales seules (D51) : la plus faible. None si aucune carte principale.
fn main_grade(kind: &str, cards: &[CardProgress]) -> Option<Grade> {
    cards
        .iter()
        .filter(|c| is_main_card(kind, &c.direction))
        .map(card_grade)
        .min()
}

// Vrai si la carte "utilisation" retient le mot à 葉 : ses cartes principales permettraient 花,
// mais il n'a encore jamais été juste dans une phrase (D111 A).
pub(super) fn waits_for_usage(kind: &str, cards: &[CardProgress]) -> bool {
    main_grade(kind, cards).is_some_and(|g| g >= Grade::Flower)
        && card_of(cards, "usage").is_some_and(|u| !u.has_success)
}

// Grade d'un élément = celui de sa carte principale la plus faible (D51), avec deux plafonds :
// - la carte kanji d'un mot ne compte que pour 桜 ;
// - la carte "utilisation" (D111 A) : 花 demande au moins une phrase juste, 桜 une utilisation
//   elle-même au niveau 花. "Un mot fleurit quand tu as su t'en servir."
// Un élément sans carte "utilisation" (fiche kanji, copule) n'a que le premier plafond.
// None si l'élément n'a aucune carte principale.
pub(super) fn grade_of(kind: &str, cards: &[CardProgress]) -> Option<Grade> {
    let mut grade = main_grade(kind, cards)?;
    let kanji_behind = card_of(cards, "kanji_read").is_some_and(|c| card_grade(c) < Grade::Sakura);
    if grade == Grade::Sakura && kanji_behind {
        grade = Grade::Flower;
    }
    if let Some(usage) = card_of(cards, "usage") {
        if grade == Grade::Sakura && card_grade(usage) < Grade::Flower {
            grade = Grade::Flower;
        }
        if grade >= Grade::Flower && !usage.has_success {
            grade = Grade::Leaf;
        }
    }
    Some(grade)
}

// Les trois compétences d'un mot (D112 A) : Comprendre (jp_fr), Produire (fr_jp), Utiliser
// (carte "utilisation"). None pour une fiche kanji, ou une compétence sans carte.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub(crate) struct Skills {
    pub(super) comprehension: Option<Grade>,
    pub(super) production: Option<Grade>,
    pub(super) usage: Option<Grade>,
}

pub(super) fn skills_of(cards: &[CardProgress]) -> Skills {
    let level = |direction| card_of(cards, direction).map(card_grade);
    Skills {
        comprehension: level("jp_fr"),
        production: level("fr_jp"),
        usage: level("usage"),
    }
}

// Ce qui manque pour le grade suivant, en français courant (D112 A) :
// "Pour atteindre 花 : le retenir ~21 jours (Produire) et l'employer une fois sans faute dans
// une traduction (Utiliser)." None pour une fiche kanji, un mot sans grade ou déjà 桜.
pub(super) fn next_step(
    kind: &str,
    cards: &[CardProgress],
    grade: Option<Grade>,
) -> Option<String> {
    if kind != "vocab" {
        return None;
    }
    let target = grade?.next()?;
    let mut missing: Vec<String> = Vec::new();
    if target == Grade::Sprout {
        missing.push("le découvrir dans Réviser".into());
    } else {
        // Action à faire, avec les compétences concernées : deux compétences qui demandent la
        // même chose sont regroupées ("le retenir ~21 jours (Comprendre et Produire)").
        let mut actions: Vec<(String, Vec<&str>)> = Vec::new();
        for (direction, skill) in [("jp_fr", "Comprendre"), ("fr_jp", "Produire")] {
            let Some(card) = card_of(cards, direction) else {
                continue;
            };
            if card_grade(card) >= target {
                continue;
            }
            // Stabilité suffisante mais pas encore de vrai rappel : il faut le retrouver à son
            // échéance, pas le retenir plus longtemps.
            let action = if target >= Grade::Flower
                && card.stability >= target.days()
                && !card.real_recall
            {
                "le retrouver une fois à son échéance".to_string()
            } else {
                format!("le retenir ~{} jours", target.days())
            };
            match actions.iter_mut().find(|(a, _)| *a == action) {
                Some((_, skills)) => skills.push(skill),
                None => actions.push((action, vec![skill])),
            }
        }
        for (action, skills) in actions {
            missing.push(format!("{action} ({})", skills.join(" et ")));
        }
        if target == Grade::Sakura
            && card_of(cards, "kanji_read").is_some_and(|c| card_grade(c) < Grade::Sakura)
        {
            missing.push(format!("lire son kanji ~{} jours", SAKURA_DAYS));
        }
        if let Some(usage) = card_of(cards, "usage") {
            if target == Grade::Flower && !usage.has_success {
                missing
                    .push("l'employer une fois sans faute dans une traduction (Utiliser)".into());
            }
            if target == Grade::Sakura && card_grade(usage) < Grade::Flower {
                missing.push(format!(
                    "l'employer en traduction jusqu'à le retenir ~{} jours (Utiliser)",
                    FLOWER_DAYS
                ));
            }
        }
    }
    // Liste française : "a, b et c".
    let list = match missing.split_last() {
        None => return None,
        Some((last, [])) => last.clone(),
        Some((last, rest)) => format!("{} et {last}", rest.join(", ")),
    };
    Some(format!("Pour atteindre {} : {list}.", target.kanji()))
}

// Stabilité de la carte principale la plus faible : sert au tri "les plus fragiles d'abord".
pub(super) fn weakest_stability(kind: &str, cards: &[CardProgress]) -> f64 {
    cards
        .iter()
        .filter(|c| is_main_card(kind, &c.direction))
        .map(|c| c.stability)
        .fold(f64::INFINITY, f64::min)
}

// Prochaine révision de l'élément : la plus proche parmi ses cartes principales déjà vues.
pub(super) fn next_review(kind: &str, cards: &[CardProgress]) -> Option<String> {
    cards
        .iter()
        .filter(|c| is_main_card(kind, &c.direction) && c.state != 0)
        .map(|c| c.next_review_at.clone())
        .min() // format de la base : l'ordre des textes est chronologique
}

// Un élément (mot ou fiche kanji) avec son grade et ses cartes.
#[derive(Debug, Clone, serde::Serialize)]
pub(crate) struct WordProgress {
    pub(super) item_id: i64,
    pub(super) kind: String, // "vocab" ou "kanji"
    pub(super) kana: Option<String>,
    pub(super) kanji: Option<String>, // le caractère pour une fiche kanji
    pub(super) meanings: Vec<String>,
    pub(super) lesson_id: i64,
    pub(super) active: bool,
    pub(super) grade: Option<Grade>,
    pub(super) weakest_stability: f64,
    pub(super) next_review_at: Option<String>,
    pub(super) again_count: i64,
    pub(super) skills: Skills,
    pub(super) next_step: Option<String>,
    pub(super) cards: Vec<CardProgress>,
}

// Ligne d'élément lue en base, avant d'y joindre ses cartes.
#[derive(Debug, sqlx::FromRow)]
pub(super) struct ItemRow {
    pub(super) id: i64,
    pub(super) kind: String,
    pub(super) kana: Option<String>,
    pub(super) kanji: Option<String>,
    #[sqlx(json)]
    pub(super) meanings: Vec<String>,
    pub(super) lesson_id: i64,
    pub(super) active: bool,
}

impl WordProgress {
    pub(super) fn new(item: ItemRow, cards: Vec<CardProgress>) -> Self {
        let grade = grade_of(&item.kind, &cards);
        WordProgress {
            grade,
            skills: skills_of(&cards),
            next_step: next_step(&item.kind, &cards, grade),
            weakest_stability: weakest_stability(&item.kind, &cards),
            next_review_at: next_review(&item.kind, &cards),
            // "À revoir" de Réviser seulement : les phrases ratées ont leur propre détail.
            again_count: cards
                .iter()
                .filter(|c| c.direction != "usage")
                .map(|c| c.again_count)
                .sum(),
            item_id: item.id,
            kind: item.kind,
            kana: item.kana,
            kanji: item.kanji,
            meanings: item.meanings,
            lesson_id: item.lesson_id,
            active: item.active,
            cards,
        }
    }
}

// Nombre d'éléments par grade (clés "seed"... côté JS).
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize)]
pub(crate) struct GradeCounts {
    seed: i64,
    sprout: i64,
    leaf: i64,
    flower: i64,
    sakura: i64,
}

impl GradeCounts {
    pub(super) fn add(&mut self, grade: Grade) {
        let slot = match grade {
            Grade::Seed => &mut self.seed,
            Grade::Sprout => &mut self.sprout,
            Grade::Leaf => &mut self.leaf,
            Grade::Flower => &mut self.flower,
            Grade::Sakura => &mut self.sakura,
        };
        *slot += 1;
    }
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct LessonGrades {
    pub(super) lesson_id: i64,
    pub(super) grades: GradeCounts,
}

// Révisions d'un jour (date locale "AAAA-MM-JJ").
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct DayCount {
    pub(super) date: String,
    pub(super) count: i64,
}

#[derive(Debug, Clone, serde::Serialize)]
pub(crate) struct StatsOverview {
    pub(super) active_words: i64,
    pub(super) reviews_today: i64,
    pub(super) due_now: i64,
    pub(super) streak_days: i64,
    // Part des notes "Difficile" ou mieux sur 30 jours, cartes nouvelles exclues (0 à 1).
    // None s'il n'y a encore aucune révision de ce genre.
    pub(super) success_rate: Option<f64>,
    pub(super) days: Vec<DayCount>, // CALENDAR_DAYS jours, le plus ancien d'abord
    pub(super) word_grades: GradeCounts,
    pub(super) kanji_grades: GradeCounts,
    pub(super) lessons: Vec<LessonGrades>, // mots actifs seulement, par leçon
    pub(super) next_step: UsageStep,
}

// Bloc "Prochaine étape" de l'onglet Statistiques (D113 A), mots actifs seulement.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize)]
pub(crate) struct UsageStep {
    pub(super) waiting_usage: i64, // n'attendent qu'une phrase juste pour passer à 花
    pub(super) usage_due: i64,     // déjà employés, à réemployer maintenant
    pub(super) never_used: i64,    // vus dans Réviser, jamais employés en traduction
}

// Une phrase où le mot a servi, avec sa note (D114 A), pour le détail d'un mot (D112 A).
#[derive(Debug, Clone, PartialEq, serde::Serialize, sqlx::FromRow)]
pub(crate) struct UsageSentence {
    pub(super) reviewed_at: String, // UTC, format de la base
    pub(super) rating: i64,         // 3 = juste, 1 = en rouge
    pub(super) french: String,
    pub(super) answer: String,
    pub(super) correction: String,
    pub(super) verdict: String, // verdict de toute la phrase
}

// Une révision de l'historique, pour la régularité.
#[derive(Debug, Clone, sqlx::FromRow)]
pub(super) struct ReviewRow {
    pub(super) reviewed_at: String,
    pub(super) rating: i64,
    pub(super) state: i64, // état de la carte avant la révision
}

// Jour local d'une date de la base (UTC).
fn local_day(date: DateTime<Utc>) -> NaiveDate {
    date.with_timezone(&Local).date_naive()
}

// Régularité calculée depuis l'historique : calendrier, révisions du jour, série, réussite.
pub(super) struct Activity {
    pub(super) days: Vec<DayCount>,
    pub(super) reviews_today: i64,
    pub(super) streak_days: i64,
    pub(super) success_rate: Option<f64>,
}

// `reviews` : dates déjà converties depuis la base (UTC), avec la note et l'état d'avant.
pub(super) fn activity(reviews: &[(DateTime<Utc>, i64, i64)], now: DateTime<Utc>) -> Activity {
    let today = local_day(now);
    let mut per_day: HashMap<NaiveDate, i64> = HashMap::new();
    let (mut successes, mut graded) = (0, 0);
    let window_start = today - Duration::days(SUCCESS_WINDOW_DAYS - 1);
    for (date, rating, state) in reviews {
        let day = local_day(*date);
        *per_day.entry(day).or_insert(0) += 1;
        // Taux de réussite : seulement les cartes déjà vues (state <> 0), sur 30 jours.
        if *state != 0 && day >= window_start && day <= today {
            graded += 1;
            if *rating >= 2 {
                successes += 1;
            }
        }
    }

    let days = (0..CALENDAR_DAYS)
        .rev()
        .map(|back| {
            let day = today - Duration::days(back);
            DayCount {
                date: day.format("%Y-%m-%d").to_string(),
                count: per_day.get(&day).copied().unwrap_or(0),
            }
        })
        .collect();

    // Série : jours consécutifs avec au moins une révision. Un jour en cours sans révision ne
    // la casse pas encore : on compte alors à partir d'hier.
    let reviews_today = per_day.get(&today).copied().unwrap_or(0);
    let mut day = if reviews_today > 0 {
        today
    } else {
        today - Duration::days(1)
    };
    let mut streak_days = 0;
    while per_day.get(&day).copied().unwrap_or(0) > 0 {
        streak_days += 1;
        day -= Duration::days(1);
    }

    Activity {
        days,
        reviews_today,
        streak_days,
        success_rate: (graded > 0).then(|| successes as f64 / graded as f64),
    }
}

// Grade d'un élément à un instant donné, pour comparer avant / après une session (D78 A),
// avec le niveau de sa carte "utilisation" (D115 A).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ItemGrade {
    pub(super) item_id: i64,
    pub(super) grade: Grade,
    pub(super) usage: Option<Grade>,
}

// Ce qui a changé : le grade du mot, ou le niveau de sa compétence "Utiliser".
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ChangeKind {
    Grade,
    Usage,
}

// Élément dont le grade (ou l'utilisation) a monté ou baissé pendant la session.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub(crate) struct GradeChange {
    pub(super) item_id: i64,
    pub(super) kana: Option<String>,
    pub(super) kanji: Option<String>,
    // Premier sens, affiché à côté du mot dans le bilan (D102 A).
    pub(super) meaning: Option<String>,
    pub(super) kind: ChangeKind,
    pub(super) from: Grade,
    pub(super) to: Grade,
}

// Montées ET descentes (D115 A ; dans Réviser aussi, décision du 2026-12-03 qui remplace D52).
pub(super) fn grade_changes(before: &[ItemGrade], now: &[WordProgress]) -> Vec<GradeChange> {
    let previous: HashMap<i64, ItemGrade> = before.iter().map(|g| (g.item_id, *g)).collect();
    let mut changes = Vec::new();
    for w in now {
        let Some(old) = previous.get(&w.item_id) else {
            continue;
        };
        let pairs = [
            (ChangeKind::Grade, Some(old.grade), w.grade),
            (ChangeKind::Usage, old.usage, w.skills.usage),
        ];
        for (kind, from, to) in pairs {
            if let (Some(from), Some(to)) = (from, to)
                && from != to
            {
                changes.push(GradeChange {
                    item_id: w.item_id,
                    kana: w.kana.clone(),
                    kanji: w.kanji.clone(),
                    meaning: w.meanings.first().cloned(),
                    kind,
                    from,
                    to,
                });
            }
        }
    }
    changes
}

#[cfg(test)]
mod tests {
    use chrono::{Local, TimeZone, Utc};

    use super::*;

    fn card(direction: &str, state: i64, stability: f64, real_recall: bool) -> CardProgress {
        CardProgress {
            item_id: 1,
            direction: direction.into(),
            form: None,
            state,
            stability,
            next_review_at: "2026-12-10 08:00:00".into(),
            reps: 1,
            real_recall,
            again_count: 0,
            has_success: real_recall,
            recent_ratings: vec![],
        }
    }

    fn usage(state: i64, stability: f64, has_success: bool) -> CardProgress {
        CardProgress {
            has_success,
            ..card("usage", state, stability, has_success)
        }
    }

    fn word(fr_jp: CardProgress, jp_fr: CardProgress) -> Option<Grade> {
        grade_of("vocab", &[fr_jp, jp_fr])
    }

    #[test]
    fn seuils_des_grades() {
        let both =
            |s: f64, recall: bool| word(card("fr_jp", 2, s, recall), card("jp_fr", 2, s, recall));
        assert_eq!(both(6.9, true), Some(Grade::Sprout));
        assert_eq!(both(7.0, true), Some(Grade::Leaf));
        assert_eq!(both(20.9, true), Some(Grade::Leaf));
        assert_eq!(both(21.0, true), Some(Grade::Flower));
        assert_eq!(both(89.9, true), Some(Grade::Flower));
        assert_eq!(both(90.0, true), Some(Grade::Sakura));
        // Sans vrai rappel : plafond à 葉, quelle que soit la stabilité.
        assert_eq!(both(30.0, false), Some(Grade::Leaf));
        assert_eq!(both(120.0, false), Some(Grade::Leaf));
    }

    #[test]
    fn carte_la_plus_faible_et_etats() {
        // Une carte nouvelle suffit à faire un 種.
        assert_eq!(
            word(card("fr_jp", 2, 30.0, true), card("jp_fr", 0, 0.0, false)),
            Some(Grade::Seed)
        );
        // En apprentissage ou réapprentissage : 芽, même avec une stabilité élevée.
        assert_eq!(
            word(card("fr_jp", 3, 40.0, true), card("jp_fr", 2, 40.0, true)),
            Some(Grade::Sprout)
        );
        assert_eq!(
            word(card("fr_jp", 1, 15.0, false), card("jp_fr", 2, 40.0, true)),
            Some(Grade::Sprout)
        );
        // La conjugaison ne compte pas.
        let cards = [
            card("fr_jp", 2, 10.0, true),
            card("jp_fr", 2, 10.0, true),
            card("conjugation", 0, 0.0, false),
        ];
        assert_eq!(grade_of("vocab", &cards), Some(Grade::Leaf));
        assert_eq!(
            grade_of("vocab", &[card("conjugation", 2, 9.0, true)]),
            None
        );
    }

    #[test]
    fn carte_kanji_seulement_pour_sakura() {
        let strong = || [card("fr_jp", 2, 100.0, true), card("jp_fr", 2, 100.0, true)];
        let with_kanji = |s: f64| {
            let mut cards = strong().to_vec();
            cards.push(card("kanji_read", 2, s, true));
            grade_of("vocab", &cards)
        };
        assert_eq!(with_kanji(100.0), Some(Grade::Sakura));
        assert_eq!(with_kanji(10.0), Some(Grade::Flower));
        // Un 葉 avec une carte kanji faible reste 葉 : elle ne fait pas baisser le grade.
        let leaf = [
            card("fr_jp", 2, 10.0, true),
            card("jp_fr", 2, 10.0, true),
            card("kanji_read", 0, 0.0, false),
        ];
        assert_eq!(grade_of("vocab", &leaf), Some(Grade::Leaf));
    }

    #[test]
    fn grade_d_une_fiche_kanji() {
        let cards = [
            card("kanji_meaning", 2, 25.0, true),
            card("kanji_readings", 2, 8.0, true),
        ];
        assert_eq!(grade_of("kanji", &cards), Some(Grade::Leaf));
        assert_eq!(weakest_stability("kanji", &cards), 8.0);
    }

    fn at(y: i32, m: u32, d: u32, h: u32, min: u32) -> DateTime<Utc> {
        Local
            .with_ymd_and_hms(y, m, d, h, min, 0)
            .earliest()
            .unwrap()
            .with_timezone(&Utc)
    }

    #[test]
    fn regularite_en_jours_locaux() {
        let now = at(2026, 12, 10, 12, 0);
        let reviews = [
            // 8 décembre : une juste avant minuit local, l'autre juste après (9 décembre).
            (at(2026, 12, 8, 23, 59), 3, 2),
            (at(2026, 12, 9, 0, 1), 1, 2),
            (at(2026, 12, 9, 10, 0), 3, 0), // carte nouvelle : hors taux de réussite
            (at(2026, 12, 6, 10, 0), 4, 2), // trou le 7 : la série s'arrête
        ];
        let a = activity(&reviews, now);
        assert_eq!(a.days.len(), CALENDAR_DAYS as usize);
        assert_eq!(a.days.last().unwrap().date, "2026-12-10");
        let count = |date: &str| a.days.iter().find(|d| d.date == date).unwrap().count;
        assert_eq!((count("2026-12-08"), count("2026-12-09")), (1, 2));
        assert_eq!(a.reviews_today, 0);
        // Aujourd'hui sans révision ne casse pas la série : 9 et 8 décembre.
        assert_eq!(a.streak_days, 2);
        // 3 notes sur des cartes déjà vues, dont 2 réussies.
        assert_eq!(a.success_rate, Some(2.0 / 3.0));

        let with_today = [(at(2026, 12, 10, 9, 0), 3, 2)];
        let b = activity(&[&reviews[..], &with_today[..]].concat(), now);
        assert_eq!((b.reviews_today, b.streak_days), (1, 3));
        assert_eq!(activity(&[], now).success_rate, None);
    }

    #[test]
    fn utilisation_plafonne_le_grade() {
        let main = |s: f64| vec![card("fr_jp", 2, s, true), card("jp_fr", 2, s, true)];
        let with_usage = |s: f64, u: CardProgress| {
            let mut cards = main(s);
            cards.push(u);
            grade_of("vocab", &cards)
        };
        // 花 : il faut au moins une phrase juste.
        assert_eq!(with_usage(30.0, usage(0, 0.0, false)), Some(Grade::Leaf));
        assert_eq!(with_usage(30.0, usage(1, 1.0, true)), Some(Grade::Flower));
        // 桜 : l'utilisation doit être elle-même au niveau 花.
        assert_eq!(with_usage(100.0, usage(2, 10.0, true)), Some(Grade::Flower));
        assert_eq!(with_usage(100.0, usage(2, 25.0, true)), Some(Grade::Sakura));
        // L'utilisation ne fait jamais baisser un grade inférieur à 花.
        assert_eq!(with_usage(10.0, usage(0, 0.0, false)), Some(Grade::Leaf));
        assert_eq!(with_usage(3.0, usage(0, 0.0, false)), Some(Grade::Sprout));
        // Sans carte "utilisation" (copule) : pas de plafond.
        assert_eq!(grade_of("vocab", &main(30.0)), Some(Grade::Flower));
        let mut cards = main(30.0);
        cards.push(usage(0, 0.0, false));
        assert!(waits_for_usage("vocab", &cards));
        assert!(!waits_for_usage("vocab", &main(30.0)));
    }

    #[test]
    fn competences_et_prochaine_etape() {
        let cards = [
            card("fr_jp", 2, 10.0, true),
            card("jp_fr", 2, 30.0, true),
            usage(0, 0.0, false),
        ];
        let skills = skills_of(&cards);
        assert_eq!(
            (skills.comprehension, skills.production, skills.usage),
            (Some(Grade::Flower), Some(Grade::Leaf), Some(Grade::Seed))
        );
        let grade = grade_of("vocab", &cards);
        assert_eq!(grade, Some(Grade::Leaf));
        assert_eq!(
            next_step("vocab", &cards, grade).as_deref(),
            Some(
                "Pour atteindre 花 : le retenir ~21 jours (Produire) et l'employer une fois sans faute dans une traduction (Utiliser)."
            )
        );
        // Même action pour deux compétences : regroupées (cas réel de la copie du 2026-12-03).
        let both = [
            card("fr_jp", 2, 10.0, true),
            card("jp_fr", 2, 12.0, true),
            usage(1, 1.0, true),
        ];
        assert_eq!(
            next_step("vocab", &both, grade_of("vocab", &both)).as_deref(),
            Some("Pour atteindre 花 : le retenir ~21 jours (Comprendre et Produire).")
        );
        // Stabilité atteinte mais jamais retrouvé à l'échéance.
        let cards = [
            card("fr_jp", 2, 25.0, false),
            card("jp_fr", 2, 25.0, true),
            usage(1, 1.0, true),
        ];
        assert_eq!(
            next_step("vocab", &cards, grade_of("vocab", &cards)).as_deref(),
            Some("Pour atteindre 花 : le retrouver une fois à son échéance (Produire).")
        );
        let seed = [card("fr_jp", 0, 0.0, false), card("jp_fr", 0, 0.0, false)];
        assert_eq!(
            next_step("vocab", &seed, Some(Grade::Seed)).as_deref(),
            Some("Pour atteindre 芽 : le découvrir dans Réviser.")
        );
        assert_eq!(next_step("kanji", &seed, Some(Grade::Seed)), None);
        assert_eq!(next_step("vocab", &seed, Some(Grade::Sakura)), None);
    }

    #[test]
    fn montees_et_descentes_annoncees() {
        let progress = |id: i64, grade: Grade, usage: Option<Grade>| WordProgress {
            item_id: id,
            kind: "vocab".into(),
            kana: Some(format!("m{id}")),
            kanji: None,
            meanings: vec![format!("sens {id}"), "autre sens".into()],
            lesson_id: 1,
            active: true,
            grade: Some(grade),
            weakest_stability: 0.0,
            next_review_at: None,
            again_count: 0,
            skills: Skills {
                comprehension: None,
                production: None,
                usage,
            },
            next_step: None,
            cards: vec![],
        };
        let item = |item_id: i64, grade: Grade, usage: Option<Grade>| ItemGrade {
            item_id,
            grade,
            usage,
        };
        let before = [
            item(1, Grade::Seed, Some(Grade::Seed)),
            item(2, Grade::Leaf, Some(Grade::Sprout)),
            item(3, Grade::Sprout, None),
        ];
        let now = [
            progress(1, Grade::Sprout, Some(Grade::Seed)), // grade qui monte
            progress(2, Grade::Sprout, Some(Grade::Leaf)), // grade qui baisse, usage qui monte
            progress(3, Grade::Sprout, None),              // inchangé
            progress(4, Grade::Leaf, None),                // absent avant : ignoré
        ];
        let changes = grade_changes(&before, &now);
        let summary: Vec<_> = changes
            .iter()
            .map(|c| (c.item_id, c.kind, c.from, c.to))
            .collect();
        assert_eq!(
            summary,
            [
                (1, ChangeKind::Grade, Grade::Seed, Grade::Sprout),
                (2, ChangeKind::Grade, Grade::Leaf, Grade::Sprout),
                (2, ChangeKind::Usage, Grade::Sprout, Grade::Leaf),
            ]
        );
        // Seul le premier sens accompagne le mot (D102 A).
        assert_eq!(changes[0].meaning.as_deref(), Some("sens 1"));
    }
}

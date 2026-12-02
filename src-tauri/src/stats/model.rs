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

// Grade d'un élément = celui de sa carte principale la plus faible (D51). Pour un mot, la carte
// kanji ne compte que pour 桜. None si l'élément n'a aucune carte principale.
pub(super) fn grade_of(kind: &str, cards: &[CardProgress]) -> Option<Grade> {
    let grade = cards
        .iter()
        .filter(|c| is_main_card(kind, &c.direction))
        .map(card_grade)
        .min()?;
    let kanji_behind = cards
        .iter()
        .any(|c| c.direction == "kanji_read" && card_grade(c) < Grade::Sakura);
    if grade == Grade::Sakura && kanji_behind {
        Some(Grade::Flower)
    } else {
        Some(grade)
    }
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
        WordProgress {
            grade: grade_of(&item.kind, &cards),
            weakest_stability: weakest_stability(&item.kind, &cards),
            next_review_at: next_review(&item.kind, &cards),
            again_count: cards.iter().map(|c| c.again_count).sum(),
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

// Grade d'un élément à un instant donné, pour comparer avant / après une session (D78 A).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ItemGrade {
    pub(super) item_id: i64,
    pub(super) grade: Grade,
}

// Élément dont le grade a monté pendant la session.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub(crate) struct GradeUp {
    pub(super) item_id: i64,
    pub(super) kana: Option<String>,
    pub(super) kanji: Option<String>,
    // Premier sens, affiché à côté du mot dans le bilan (D102 A).
    pub(super) meaning: Option<String>,
    pub(super) from: Grade,
    pub(super) to: Grade,
}

// Montées seulement (D52) : un grade qui baisse n'est pas annoncé.
pub(super) fn grade_ups(before: &[ItemGrade], now: &[WordProgress]) -> Vec<GradeUp> {
    let previous: HashMap<i64, Grade> = before.iter().map(|g| (g.item_id, g.grade)).collect();
    now.iter()
        .filter_map(|w| {
            let to = w.grade?;
            let from = *previous.get(&w.item_id)?;
            (to > from).then(|| GradeUp {
                item_id: w.item_id,
                kana: w.kana.clone(),
                kanji: w.kanji.clone(),
                meaning: w.meanings.first().cloned(),
                from,
                to,
            })
        })
        .collect()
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
            recent_ratings: vec![],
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
    fn seules_les_montees_sont_annoncees() {
        let progress = |id: i64, grade: Grade| WordProgress {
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
            cards: vec![],
        };
        let before = [
            ItemGrade {
                item_id: 1,
                grade: Grade::Seed,
            },
            ItemGrade {
                item_id: 2,
                grade: Grade::Leaf,
            },
            ItemGrade {
                item_id: 3,
                grade: Grade::Sprout,
            },
        ];
        let now = [
            progress(1, Grade::Sprout), // monte
            progress(2, Grade::Sprout), // baisse : pas annoncé
            progress(3, Grade::Sprout), // inchangé
            progress(4, Grade::Leaf),   // absent avant : ignoré
        ];
        let ups = grade_ups(&before, &now);
        assert_eq!(ups.len(), 1);
        assert_eq!(
            (ups[0].item_id, ups[0].from, ups[0].to),
            (1, Grade::Seed, Grade::Sprout)
        );
        // Seul le premier sens accompagne le mot (D102 A).
        assert_eq!(ups[0].meaning.as_deref(), Some("sens 1"));
    }
}

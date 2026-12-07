// Grades par mot (D49 à D53) et statistiques de régularité (V2, point 3).
// Tout est calculé à l'affichage depuis l'état FSRS des cartes : rien n'est stocké.

use std::collections::HashMap;

use chrono::{DateTime, Duration, Local, NaiveDate, Utc};

// Seuils de stabilité FSRS, en jours (SPEC.md, V2 point 3).
const LEAF_DAYS: f64 = 7.0;
const FLOWER_DAYS: f64 = 21.0;
const SAKURA_DAYS: f64 = 90.0;

// Série de jours (D92 A) : un jour sans révision est toléré s'il n'y en a pas eu d'autre dans
// les 6 jours d'avant (au plus un jour de repos par semaine glissante).
const REST_EVERY_DAYS: i64 = 7;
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

    // Grades dans l'ordre : l'indice est le niveau (種 = 0 ... 桜 = 4).
    const ALL: [Grade; 5] = [
        Grade::Seed,
        Grade::Sprout,
        Grade::Leaf,
        Grade::Flower,
        Grade::Sakura,
    ];

    fn level(self) -> usize {
        self as usize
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
    // Plus long intervalle jamais donné par FSRS (jours) : sert aux sceaux 葉 et 花 (D91 A).
    #[serde(skip)]
    pub(super) max_interval: i64,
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

// Compétence "Conjuguer" d'un verbe (D157 A) : à part du grade du mot (D51).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct ConjugationSkill {
    pub(super) grade: Grade, // moyenne des niveaux des formes, arrondie vers le bas
    pub(super) forms: usize, // nombre de formes connues (une carte chacune)
    pub(super) weakest_form: String, // forme la plus fragile ("masen"), à travailler
    pub(super) weakest_grade: Grade,
}

// Une carte par forme connue (les cartes suivent les interrupteurs). Niveaux 種 = 0 ... 桜 = 4 :
// moyenne arrondie vers le bas (2,7 reste 葉), carte jamais vue comprise (種 = 0). La forme la
// plus fragile : le niveau le plus bas, puis la stabilité la plus courte. None sans carte.
pub(super) fn conjugation_skill(cards: &[CardProgress]) -> Option<ConjugationSkill> {
    let forms: Vec<(&CardProgress, Grade)> = cards
        .iter()
        .filter(|c| c.direction == "conjugation")
        .map(|c| (c, card_grade(c)))
        .collect();
    let (weakest, weakest_grade) = forms
        .iter()
        .min_by(|(a, ga), (b, gb)| ga.cmp(gb).then(a.stability.total_cmp(&b.stability)))?;
    let total: usize = forms.iter().map(|(_, g)| g.level()).sum();
    // Division entière : l'arrondi vers le bas. La moyenne reste entre 0 et 4.
    let grade = Grade::ALL[(total / forms.len()).min(Grade::ALL.len() - 1)];
    Some(ConjugationSkill {
        grade,
        forms: forms.len(),
        weakest_form: weakest.form.clone().unwrap_or_default(),
        weakest_grade: *weakest_grade,
    })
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
    pub(super) conjugation: Option<ConjugationSkill>, // D157 A ; None hors verbe conjugué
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
            conjugation: conjugation_skill(&cards),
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
    pub(super) count: i64,     // révisions (Réviser)
    pub(super) sentences: i64, // phrases traduites qui ont noté des mots
}

#[derive(Debug, Clone, serde::Serialize)]
pub(crate) struct StatsOverview {
    pub(super) active_words: i64,
    pub(super) reviews_today: i64,
    pub(super) due_now: i64,
    pub(super) streak_days: i64,
    pub(super) record_days: i64, // plus longue série depuis le début (D90 A)
    pub(super) review_days: i64, // jours d'étude : au moins une révision ou une phrase traduite
    pub(super) total_reviews: i64, // révisions depuis le début (hors utilisation)
    // Part des notes "Difficile" ou mieux sur 30 jours, cartes nouvelles exclues (0 à 1).
    // None s'il n'y a encore aucune révision de ce genre.
    pub(super) success_rate: Option<f64>,
    // Du premier jour de révision à aujourd'hui (D90 A), le plus ancien d'abord ; vide sans
    // aucune révision.
    pub(super) days: Vec<DayCount>,
    pub(super) seals: Vec<SealStatus>, // carnet de sceaux (D91 A), dans l'ordre d'affichage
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

// Un sceau du carnet (D91 A) : 8 paliers définitifs, recalculés depuis l'historique.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct SealStatus {
    pub(super) kanji: &'static str,
    pub(super) label: &'static str,
    pub(super) earned: bool,
    // Ce qui reste pour l'obtenir ("encore 5 jours") ; None s'il est obtenu, ou si le reste ne
    // se compte pas simplement (premier mot en feuille, en fleur).
    pub(super) remaining: Option<String>,
}

// Ce que le carnet regarde : régularité et premiers mots en feuille, en fleur.
pub(super) struct SealFacts {
    pub(super) total_reviews: i64,
    pub(super) review_days: i64,
    pub(super) streak_days: i64,
    pub(super) record_days: i64,
    pub(super) leaf_reached: bool,
    pub(super) flower_reached: bool,
}

// "encore 5 jours", "encore 1 révision".
fn remaining(target: i64, current: i64, one: &str, many: &str) -> String {
    let left = (target - current).max(0);
    format!("encore {left} {}", if left > 1 { many } else { one })
}

// Les 8 sceaux, dans l'ordre d'affichage (fixe : aucun sceau ne change de place en s'obtenant).
// Les séries se jugent sur le record : un sceau obtenu ne se perd pas.
pub(super) fn seals(f: &SealFacts) -> Vec<SealStatus> {
    let streak = |n: i64, kanji, label| SealStatus {
        kanji,
        label,
        earned: f.record_days >= n,
        remaining: (f.record_days < n).then(|| remaining(n, f.streak_days, "jour", "jours")),
    };
    let reviews = |n: i64, kanji, label| SealStatus {
        kanji,
        label,
        earned: f.total_reviews >= n,
        remaining: (f.total_reviews < n)
            .then(|| remaining(n, f.total_reviews, "révision", "révisions")),
    };
    vec![
        reviews(1, "初", "Première révision"),
        streak(3, "三", "3 jours d'affilée"),
        streak(7, "七", "7 jours d'affilée"),
        SealStatus {
            kanji: "月",
            label: "30 jours d'étude",
            earned: f.review_days >= 30,
            remaining: (f.review_days < 30).then(|| remaining(30, f.review_days, "jour", "jours")),
        },
        reviews(100, "百", "100 révisions"),
        reviews(1000, "千", "1 000 révisions"),
        SealStatus {
            kanji: "葉",
            label: "Premier mot en feuille",
            earned: f.leaf_reached,
            remaining: None,
        },
        SealStatus {
            kanji: "花",
            label: "Premier mot en fleur",
            earned: f.flower_reached,
            remaining: None,
        },
    ]
}

// Vrai si au moins un mot a, un jour, atteint `grade` (葉 ou 花) : ses deux cartes principales
// ont reçu un intervalle d'au moins le seuil (intervalle FSRS ~ stabilité à 90 % de rétention),
// avec, pour 花, un vrai rappel et une utilisation réussie (D111 A). Calcul depuis l'historique,
// pour qu'un sceau obtenu ne se perde pas quand le mot redescend.
pub(super) fn grade_reached(progress: &[WordProgress], grade: Grade) -> bool {
    progress.iter().filter(|w| w.kind == "vocab").any(|w| {
        let main: Vec<&CardProgress> = w
            .cards
            .iter()
            .filter(|c| is_main_card("vocab", &c.direction))
            .collect();
        let usage_ok = card_of(&w.cards, "usage").is_none_or(|u| u.has_success);
        !main.is_empty()
            && main.iter().all(|c| {
                c.max_interval as f64 >= grade.days() && (grade < Grade::Flower || c.real_recall)
            })
            && (grade < Grade::Flower || usage_ok)
    })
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
    pub(super) record_days: i64,
    pub(super) review_days: i64,
    pub(super) total_reviews: i64,
    pub(super) success_rate: Option<f64>,
}

// Série en cours et record (D92 A). Une série compte les jours AVEC révision ; un jour de repos
// (au plus un par semaine glissante) ne la casse pas mais ne compte pas. Aujourd'hui sans
// révision ne la casse pas non plus : la journée n'est pas finie.
fn streaks(per_day: &HashMap<NaiveDate, i64>, today: NaiveDate) -> (i64, i64) {
    let Some(first) = per_day.keys().copied().filter(|d| *d <= today).min() else {
        return (0, 0);
    };
    let (mut current, mut record) = (0, 0);
    let mut last_rest: Option<NaiveDate> = None;
    let mut day = first;
    while day <= today {
        if per_day.get(&day).copied().unwrap_or(0) > 0 {
            current += 1;
            record = record.max(current);
        } else if day != today && current > 0 {
            let rest_allowed =
                last_rest.is_none_or(|rest| (day - rest).num_days() >= REST_EVERY_DAYS);
            if rest_allowed {
                last_rest = Some(day);
            } else {
                current = 0;
                last_rest = None;
            }
        }
        day += Duration::days(1);
    }
    (current, record)
}

// `reviews` : dates déjà converties depuis la base (UTC), avec la note et l'état d'avant.
// `sentences` : moments des phrases traduites. Elles comptent pour la régularité (calendrier,
// série, record, jours d'étude), pas pour le taux de réussite ni le nombre de révisions.
pub(super) fn activity(
    reviews: &[(DateTime<Utc>, i64, i64)],
    sentences: &[DateTime<Utc>],
    now: DateTime<Utc>,
) -> Activity {
    let today = local_day(now);
    let mut per_day: HashMap<NaiveDate, i64> = HashMap::new();
    let mut sentences_per_day: HashMap<NaiveDate, i64> = HashMap::new();
    for at in sentences {
        *sentences_per_day.entry(local_day(*at)).or_insert(0) += 1;
    }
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

    // Jours d'étude : révisions et phrases traduites confondues.
    let mut studied = per_day.clone();
    for (day, n) in &sentences_per_day {
        *studied.entry(*day).or_insert(0) += n;
    }

    // Calendrier depuis le premier jour d'étude (D90 A), sans limite de durée.
    let mut days = Vec::new();
    if let Some(first) = studied.keys().copied().filter(|d| *d <= today).min() {
        let mut day = first;
        while day <= today {
            days.push(DayCount {
                date: day.format("%Y-%m-%d").to_string(),
                count: per_day.get(&day).copied().unwrap_or(0),
                sentences: sentences_per_day.get(&day).copied().unwrap_or(0),
            });
            day += Duration::days(1);
        }
    }

    let (streak_days, record_days) = streaks(&studied, today);
    Activity {
        days,
        reviews_today: per_day.get(&today).copied().unwrap_or(0),
        streak_days,
        record_days,
        review_days: studied.len() as i64,
        total_reviews: reviews.len() as i64,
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
            max_interval: stability as i64,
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
            (at(2026, 12, 6, 10, 0), 4, 2), // trou le 7 : jour de repos toléré (D92 A)
        ];
        let a = activity(&reviews, &[], now);
        // Calendrier du premier jour (6 décembre) à aujourd'hui (D90 A).
        assert_eq!(a.days.len(), 5);
        assert_eq!(a.days[0].date, "2026-12-06");
        assert_eq!(a.days.last().unwrap().date, "2026-12-10");
        let count = |date: &str| a.days.iter().find(|d| d.date == date).unwrap().count;
        assert_eq!((count("2026-12-08"), count("2026-12-09")), (1, 2));
        assert_eq!(a.reviews_today, 0);
        // Aujourd'hui sans révision ne casse pas la série : 9, 8 et 6 décembre (repos le 7).
        assert_eq!(a.streak_days, 3);
        assert_eq!((a.record_days, a.review_days, a.total_reviews), (3, 3, 4));
        // 3 notes sur des cartes déjà vues, dont 2 réussies.
        assert_eq!(a.success_rate, Some(2.0 / 3.0));

        let with_today = [(at(2026, 12, 10, 9, 0), 3, 2)];
        let b = activity(&[&reviews[..], &with_today[..]].concat(), &[], now);
        assert_eq!((b.reviews_today, b.streak_days), (1, 4));
        assert_eq!(activity(&[], &[], now).success_rate, None);
        assert!(activity(&[], &[], now).days.is_empty());

        // Les phrases traduites comptent comme jours d'étude : le 7 n'est plus un jour de repos
        // et aujourd'hui (le 10) est étudié. Les révisions, elles, ne changent pas.
        let c = activity(
            &reviews,
            &[at(2026, 12, 7, 20, 0), at(2026, 12, 10, 8, 0)],
            now,
        );
        assert_eq!((c.streak_days, c.record_days, c.review_days), (5, 5, 5));
        assert_eq!((c.reviews_today, c.total_reviews), (0, 4));
        assert_eq!(c.days.last().map(|d| (d.count, d.sentences)), Some((0, 1)));
    }

    #[test]
    fn serie_avec_un_jour_de_repos_par_semaine() {
        let day = |d: u32| (at(2026, 12, d, 10, 0), 3, 2);
        let now = at(2026, 12, 20, 12, 0);
        // 1-3, repos le 4, 5-7, repos le 8 (moins de 7 jours après le 4) : série cassée.
        // Puis 9-12, repos le 13 (7 jours après... aucun repos depuis la cassure), 14-20.
        let reviews: Vec<_> = [1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20]
            .into_iter()
            .map(day)
            .collect();
        let a = activity(&reviews, &[], now);
        assert_eq!(a.streak_days, 11); // 9-12 et 14-20
        assert_eq!(a.record_days, 11);
        // Deux jours de suite sans révision : série cassée.
        let reviews: Vec<_> = [1, 2, 5, 6].into_iter().map(day).collect();
        let a = activity(&reviews, &[], at(2026, 12, 6, 12, 0));
        assert_eq!((a.streak_days, a.record_days), (2, 2));
    }

    #[test]
    fn premier_mot_en_feuille_ou_en_fleur() {
        let word = |cards: Vec<CardProgress>| WordProgress {
            item_id: 1,
            kind: "vocab".into(),
            kana: None,
            kanji: None,
            meanings: vec![],
            lesson_id: 1,
            active: true,
            grade: None,
            weakest_stability: 0.0,
            next_review_at: None,
            again_count: 0,
            skills: skills_of(&cards),
            conjugation: None,
            next_step: None,
            cards,
        };
        // Intervalles passés de 25 jours sur les deux cartes, aujourd'hui redescendu : 葉
        // reste acquis ; 花 non, faute de phrase juste.
        let mut fr = card("fr_jp", 3, 2.0, true);
        fr.max_interval = 25;
        let mut jp = card("jp_fr", 2, 3.0, true);
        jp.max_interval = 25;
        let w = word(vec![fr.clone(), jp.clone(), usage(0, 0.0, false)]);
        assert!(grade_reached(std::slice::from_ref(&w), Grade::Leaf));
        assert!(!grade_reached(std::slice::from_ref(&w), Grade::Flower));
        let w = word(vec![fr, jp, usage(2, 1.0, true)]);
        assert!(grade_reached(&[w], Grade::Flower));
        // Une seule carte à 25 jours : pas encore 葉.
        let w = word(vec![
            card("fr_jp", 2, 25.0, true),
            card("jp_fr", 2, 3.0, true),
        ]);
        assert!(!grade_reached(&[w], Grade::Leaf));
    }

    #[test]
    fn carnet_de_sceaux() {
        let facts = SealFacts {
            total_reviews: 120,
            review_days: 12,
            streak_days: 2,
            record_days: 5,
            leaf_reached: true,
            flower_reached: false,
        };
        let s = seals(&facts);
        let earned: Vec<&str> = s.iter().filter(|s| s.earned).map(|s| s.kanji).collect();
        assert_eq!(earned, ["初", "三", "百", "葉"]);
        let left = |k: &str| s.iter().find(|s| s.kanji == k).unwrap().remaining.clone();
        assert_eq!(left("七").as_deref(), Some("encore 5 jours")); // série en cours : 2
        assert_eq!(left("月").as_deref(), Some("encore 18 jours"));
        assert_eq!(left("千").as_deref(), Some("encore 880 révisions"));
        assert_eq!(left("花"), None);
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
            conjugation: None,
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

    // D157 A : moyenne des niveaux arrondie vers le bas, forme la plus fragile désignée.
    #[test]
    fn conjuguer_moyenne_arrondie_vers_le_bas() {
        use super::conjugation_skill;
        let form = |name: &str, state, stability, recall| CardProgress {
            form: Some(name.into()),
            ..card("conjugation", state, stability, recall)
        };
        // Pas de carte de conjugaison : pas de compétence.
        assert_eq!(conjugation_skill(&[card("fr_jp", 2, 30.0, true)]), None);

        // 桜 (4) + 芽 (1) + 芽 (1) = 6 / 3 = 2 : 葉.
        let cards = [
            card("fr_jp", 2, 30.0, true),
            form("masu", 2, 120.0, true),
            form("masen", 2, 3.0, true),
            form("te", 1, 1.0, false),
        ];
        let skill = conjugation_skill(&cards).unwrap();
        assert_eq!((skill.grade, skill.forms), (Grade::Leaf, 3));
        // Deux 芽 : la stabilité la plus courte départage.
        assert_eq!(skill.weakest_form, "te");
        assert_eq!(skill.weakest_grade, Grade::Sprout);

        // 花 (3) + 葉 (2) = 2,5 : arrondi vers le bas, 葉.
        assert_eq!(
            conjugation_skill(&[form("masu", 2, 30.0, true), form("ta", 2, 10.0, true)])
                .unwrap()
                .grade,
            Grade::Leaf
        );
        // Une forme jamais vue compte pour 種 (0) : 葉 + 種 = 1 : 芽.
        let skill =
            conjugation_skill(&[form("masu", 2, 10.0, true), form("nai", 0, 0.0, false)]).unwrap();
        assert_eq!(
            (skill.grade, skill.weakest_form.as_str()),
            (Grade::Sprout, "nai")
        );
    }
}

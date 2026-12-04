// Défis de 60 s du carnet (D132 A, D138 A) : questions à 4 choix, tirées des parties cochées.
// Ce fichier ne lit pas la base : il fabrique les questions et leurs pièges à partir du
// catalogue et des adjectifs, et calcule la série. Les enregistrements sont dans repository.rs.
//
// Un piège est une erreur que l'on fait vraiment, pas un mot tiré au hasard :
// - la lecture "naïve", le chiffre suivi du suffixe sans les changements de son (さんほん pour
//   3本, よんがつ pour avril) ;
// - un mot voisin de la même partie (mars pour avril), ou de la même famille (ここ pour これ) ;
// - pour un adjectif, ses 3 autres formes et la règle de l'autre type (きれくないです).

use super::catalog::{self, PARTS, Part, RuleElement, RuleModule};
use crate::conjugation::{AdjectiveForm, AdjectiveForms, AdjectiveType};

// Durée d'un défi, et record à atteindre pour gagner son sceau (D132 A).
pub(crate) const DURATION_SECONDS: u32 = 60;
pub(crate) const SEAL_GOAL: i64 = 20;

// Nombre de pièges par question : 4 choix en tout.
const TRAPS: usize = 3;

// Un défi : un module du carnet, ou "Mes erreurs". En JSON et en base : "calendar"...
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ChallengeKind {
    Calendar,
    Numbers,
    Tools,
    Adjectives,
    Errors, // éléments ratés à leur dernière réponse d'abord, puis tout le reste
}

impl ChallengeKind {
    pub(crate) const ALL: [ChallengeKind; 5] = [
        ChallengeKind::Calendar,
        ChallengeKind::Numbers,
        ChallengeKind::Tools,
        ChallengeKind::Adjectives,
        ChallengeKind::Errors,
    ];

    pub(crate) fn as_str(self) -> &'static str {
        match self {
            ChallengeKind::Calendar => "calendar",
            ChallengeKind::Numbers => "numbers",
            ChallengeKind::Tools => "tools",
            ChallengeKind::Adjectives => "adjectives",
            ChallengeKind::Errors => "errors",
        }
    }

    pub(crate) fn name(self) -> &'static str {
        match self {
            ChallengeKind::Calendar => "Calendrier",
            ChallengeKind::Numbers => "Compter",
            ChallengeKind::Tools => "Mots-outils",
            ChallengeKind::Adjectives => "Adjectifs",
            ChallengeKind::Errors => "Mes erreurs",
        }
    }

    // Module dont le défi tire ses questions ; None pour "Mes erreurs" (tous les modules).
    pub(crate) fn module(self) -> Option<RuleModule> {
        match self {
            ChallengeKind::Calendar => Some(RuleModule::Calendar),
            ChallengeKind::Numbers => Some(RuleModule::Numbers),
            ChallengeKind::Tools => Some(RuleModule::Tools),
            ChallengeKind::Adjectives => Some(RuleModule::Adjectives),
            ChallengeKind::Errors => None,
        }
    }
}

// Une question, envoyée au front. `choices` contient la bonne réponse et les pièges, dans cet
// ordre : le front les mélange (pas de tirage au hasard côté Rust, pas de crate rand).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct ChallengeQuestion {
    pub(crate) key: String, // "counters.hon:3" ou "adjectives.i:12:adj_past"
    pub(crate) part: &'static str, // "counters.hon"
    pub(crate) module: RuleModule, // pour "Mes erreurs" : d'où vient la question
    pub(crate) prompt: String, // "3 objets longs (本)"
    pub(crate) written: Option<String>, // "三本", seulement s'il diffère de la réponse
    pub(crate) answer: String,
    pub(crate) choices: Vec<String>,
    pub(crate) rule: String, // règle de l'élément, sinon celle de la partie
    // "Mes erreurs" : élément raté à sa dernière réponse, posé en premier.
    pub(crate) priority: bool,
}

// --- Lectures des nombres, pour les pièges ---

// Lectures d'un chiffre de 1 à 10, la plus courante d'abord.
fn digit_readings(n: u32) -> &'static [&'static str] {
    match n {
        1 => &["いち"],
        2 => &["に"],
        3 => &["さん"],
        4 => &["よん", "し"],
        5 => &["ご"],
        6 => &["ろく"],
        7 => &["なな", "しち"],
        8 => &["はち"],
        9 => &["きゅう", "く"],
        10 => &["じゅう"],
        _ => &[],
    }
}

// Lectures d'un nombre de 1 à 99 : 17 => じゅうなな, じゅうしち.
fn number_readings(n: u32) -> Vec<String> {
    if n <= 10 {
        return digit_readings(n).iter().map(|r| r.to_string()).collect();
    }
    let tens = match n / 10 {
        1 => String::new(),
        t => digit_readings(t).first().copied().unwrap_or("").to_string(),
    };
    let base = format!("{tens}じゅう");
    match n % 10 {
        0 => vec![base],
        u => digit_readings(u)
            .iter()
            .map(|r| format!("{base}{r}"))
            .collect(),
    }
}

// Forme contractée d'un nombre devant certains compteurs : いち => いっ, じゅう => じゅっ.
fn contracted(n: u32) -> Option<String> {
    let reading = number_readings(n).into_iter().next()?;
    ["いち", "ろく", "はち", "じゅう"]
        .iter()
        .find_map(|end| reading.strip_suffix(end).map(|start| (start, *end)))
        .map(|(start, end)| {
            let short = match end {
                "いち" => "いっ",
                "ろく" => "ろっ",
                "はち" => "はっ",
                _ => "じゅっ",
            };
            format!("{start}{short}")
        })
}

// Toutes les combinaisons début + fin : ["さん"] × ["ほん", "ぽん"] => さんほん, さんぽん.
fn combine(starts: &[String], ends: &[&str]) -> Vec<String> {
    starts
        .iter()
        .flat_map(|s| ends.iter().map(move |e| format!("{s}{e}")))
        .collect()
}

// Fins possibles d'un compteur, la forme de base d'abord (本 : ほん, puis ぽん et ぼん).
fn counter_ends(part: &str) -> &'static [&'static str] {
    match part {
        "counters.tsu" => &["つ"],
        "counters.ko" => &["こ"],
        "counters.nin" => &["にん"],
        "counters.satsu" => &["さつ"],
        "counters.hon" => &["ほん", "ぽん", "ぼん"],
        "counters.mai" => &["まい"],
        "counters.sai" => &["さい"],
        _ => &[],
    }
}

// Lectures "naïves" d'un élément : ce que l'on dit en appliquant la règle générale là où
// l'élément est une exception. Certaines peuvent être justes : elles sont écartées ensuite si
// elles égalent la réponse. Les lectures acceptées aussi (しちにん, にじゅっさい) n'y sont pas.
fn naive_readings(part: &str, value: u32) -> Vec<String> {
    match part {
        "calendar.months" => combine(&number_readings(value), &["がつ"]),
        "calendar.days" => combine(&number_readings(value), &["にち"]),
        "numbers.tens" => match value {
            90 => vec!["くじゅう".into()],
            11 => vec!["いちじゅういち".into()],
            _ => Vec::new(),
        },
        "numbers.hundreds" | "numbers.thousands" => {
            let digit = value
                / if part == "numbers.hundreds" {
                    100
                } else {
                    1000
                };
            let ends: &[&str] = if part == "numbers.hundreds" {
                &["ひゃく", "びゃく", "ぴゃく"]
            } else {
                &["せん", "ぜん"]
            };
            let mut starts: Vec<String> = digit_readings(digit)
                .iter()
                .take(1)
                .map(|r| r.to_string())
                .collect();
            starts.extend(contracted(digit));
            combine(&starts, ends)
        }
        "numbers.man" => match value {
            10_000 => vec!["まん".into(), "じゅっせん".into()],
            100_000 => vec!["いちじゅうまん".into(), "ひゃくせん".into()],
            1_000_000 => vec!["いちひゃくまん".into(), "せんまん".into()],
            _ => Vec::new(),
        },
        // 20 ans : にじゅっさい est accepté aussi, pas de piège.
        "counters.sai" if value == 20 => Vec::new(),
        p if p.starts_with("counters.") => {
            let mut starts: Vec<String> = number_readings(value).into_iter().take(1).collect();
            // Pas de petit っ devant な ou ま : いっにん, ろっまい seraient trop faciles à écarter.
            if !matches!(p, "counters.nin" | "counters.mai") {
                starts.extend(contracted(value));
            }
            if value == 4 {
                starts.push("し".into()); // しにん, しほん : 4 ne se lit pas し devant un compteur
            }
            combine(&starts, counter_ends(p))
        }
        "kosoado.place" if value == 2 => vec!["あこ".into()],
        "adjectives.noun" => match value {
            0 => vec!["だです".into()],
            1 => vec!["くないです".into()],
            2 => vec!["だったです".into()],
            3 => vec!["じゃないでした".into()],
            _ => Vec::new(),
        },
        _ => Vec::new(),
    }
}

// Valeur d'un élément d'après sa clé : "counters.hon:3" => 3.
fn value_of(key: &str) -> Option<u32> {
    key.rsplit_once(':')?.1.parse().ok()
}

// Mots de la même famille, hors de la partie : pour こそあど, la même colonne dans les autres
// lignes (これ => ここ, この) ; pour un mot interrogatif, les autres, du plus proche au plus loin.
fn family(part: &Part, index: usize) -> Vec<String> {
    let prefix = match part.id.split_once('.') {
        Some(("kosoado", _)) => "kosoado.",
        Some(("questions", _)) => "questions.",
        _ => return Vec::new(),
    };
    let siblings: Vec<&Part> = PARTS
        .iter()
        .filter(|p| p.id.starts_with(prefix) && p.id != part.id)
        .collect();
    if prefix == "kosoado." {
        return siblings
            .iter()
            .filter_map(|p| catalog::elements(p.id).into_iter().nth(index))
            .map(|e| e.kana)
            .collect();
    }
    // Mots interrogatifs : un seul élément par partie, rangés par distance dans le catalogue.
    let position = PARTS.iter().position(|p| p.id == part.id).unwrap_or(0);
    let mut words: Vec<(usize, String)> = siblings
        .iter()
        .filter_map(|p| {
            let at = PARTS.iter().position(|q| q.id == p.id)?;
            let word = catalog::elements(p.id).into_iter().next()?.kana;
            Some((at.abs_diff(position), word))
        })
        .collect();
    words.sort_by_key(|(distance, _)| *distance);
    words.into_iter().map(|(_, w)| w).collect()
}

// Éléments de la même partie, du plus proche au plus loin : 4 => 3, 5, 2, 6...
fn neighbours(elements: &[RuleElement], index: usize) -> Vec<String> {
    let mut others: Vec<(usize, &RuleElement)> = elements
        .iter()
        .enumerate()
        .filter(|(i, _)| *i != index)
        .map(|(i, e)| (i.abs_diff(index), e))
        .collect();
    others.sort_by_key(|(distance, _)| *distance);
    others.into_iter().map(|(_, e)| e.kana.clone()).collect()
}

// Bonne réponse puis jusqu'à 3 pièges, sans doublon : d'abord 2 erreurs "typiques" au plus,
// puis les voisins, puis le reste des erreurs typiques s'il manque des choix.
fn choices(answer: &str, typical: Vec<String>, others: Vec<String>) -> Vec<String> {
    let mut result = vec![answer.to_string()];
    let mut typical = typical.into_iter();
    let push = |result: &mut Vec<String>, candidate: String| {
        if result.len() <= TRAPS && !candidate.is_empty() && !result.contains(&candidate) {
            result.push(candidate);
        }
    };
    for candidate in typical.by_ref() {
        if result.len() == 3 {
            break;
        }
        push(&mut result, candidate);
    }
    for candidate in others.into_iter().chain(typical) {
        push(&mut result, candidate);
    }
    result
}

// Questions d'une partie du catalogue (sans les adjectifs de la base).
pub(crate) fn catalog_questions(part: &'static Part) -> Vec<ChallengeQuestion> {
    let elements = catalog::elements(part.id);
    elements
        .iter()
        .enumerate()
        .map(|(index, e)| {
            let naive = value_of(&e.key)
                .map(|v| naive_readings(part.id, v))
                .unwrap_or_default();
            let mut others = family(part, index);
            others.extend(neighbours(&elements, index));
            ChallengeQuestion {
                key: e.key.clone(),
                part: part.id,
                module: part.module,
                prompt: e.prompt.clone(),
                written: (e.written != e.kana).then(|| e.written.clone()),
                answer: e.kana.clone(),
                choices: choices(&e.kana, naive, others),
                rule: e
                    .rule
                    .filter(|r| !r.is_empty())
                    .unwrap_or(part.summary)
                    .to_string(),
                priority: false,
            }
        })
        .collect()
}

// --- Adjectifs de la base (D142 A) ---

fn form_label(form: AdjectiveForm) -> &'static str {
    match form {
        AdjectiveForm::Present => "au présent poli",
        AdjectiveForm::Negative => "au négatif poli",
        AdjectiveForm::Past => "au passé poli",
        AdjectiveForm::PastNegative => "au passé négatif poli",
    }
}

// Règle des adjectifs en い appliquée sans exception : いい => いくないです.
fn i_rule(word: &str, form: AdjectiveForm) -> Option<String> {
    let stem = word.strip_suffix('い')?;
    Some(match form {
        AdjectiveForm::Present => format!("{word}です"),
        AdjectiveForm::Negative => format!("{stem}くないです"),
        AdjectiveForm::Past => format!("{stem}かったです"),
        AdjectiveForm::PastNegative => format!("{stem}くなかったです"),
    })
}

// Règle des adjectifs en な (et du nom + です) : たかい => たかいじゃないです.
fn na_rule(word: &str, form: AdjectiveForm) -> String {
    match form {
        AdjectiveForm::Present => format!("{word}です"),
        AdjectiveForm::Negative => format!("{word}じゃないです"),
        AdjectiveForm::Past => format!("{word}でした"),
        AdjectiveForm::PastNegative => format!("{word}じゃなかったです"),
    }
}

// Partie du carnet d'un type d'adjectif.
pub(crate) fn adjective_part(adjective_type: AdjectiveType) -> &'static str {
    match adjective_type {
        AdjectiveType::I => "adjectives.i",
        AdjectiveType::Na => "adjectives.na",
    }
}

// Les 4 questions d'un adjectif : une par forme polie. Aucune s'il ne se conjugue pas.
pub(crate) fn adjective_questions(adjective: &AdjectiveForms) -> Vec<ChallengeQuestion> {
    let part_id = adjective_part(adjective.adjective_type);
    let Some(part) = catalog::find_part(part_id) else {
        return Vec::new();
    };
    let word = adjective.kana.as_str();
    adjective
        .forms
        .iter()
        .map(|cell| {
            let form = cell.form;
            // Erreur typique : la règle de l'autre type, ou la règle sans son exception.
            let typical: Vec<String> = match adjective.adjective_type {
                AdjectiveType::I => i_rule(word, form)
                    .into_iter()
                    .chain([na_rule(word, form)])
                    .collect(),
                AdjectiveType::Na => i_rule(word, form)
                    .into_iter()
                    .chain((form == AdjectiveForm::Present).then(|| format!("{word}なです")))
                    .collect(),
            };
            let others: Vec<String> = adjective
                .forms
                .iter()
                .filter(|c| c.form != form)
                .map(|c| c.kana.clone())
                .collect();
            let meaning = if adjective.meaning.is_empty() {
                String::new()
            } else {
                format!(" ({})", adjective.meaning)
            };
            ChallengeQuestion {
                key: format!("{part_id}:{}:{}", adjective.item_id, form.as_str()),
                part: part.id,
                module: part.module,
                prompt: format!("{word}{meaning}, {}", form_label(form)),
                written: adjective.kanji.clone(),
                answer: cell.kana.clone(),
                choices: choices(&cell.kana, typical, others),
                rule: part.summary.to_string(),
                priority: false,
            }
        })
        .collect()
}

// Plus longue suite de bonnes réponses.
pub(crate) fn best_streak(results: &[bool]) -> i64 {
    let mut best = 0;
    let mut current = 0;
    for &correct in results {
        current = if correct { current + 1 } else { 0 };
        best = best.max(current);
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::conjugation::adjective_polite;

    fn question(key: &str) -> ChallengeQuestion {
        let (part_id, _) = key.split_once(':').unwrap();
        let part = catalog::find_part(part_id).unwrap();
        catalog_questions(part)
            .into_iter()
            .find(|q| q.key == key)
            .unwrap()
    }

    #[test]
    fn chaque_question_a_quatre_choix_distincts_dont_la_reponse() {
        for part in PARTS.iter() {
            for q in catalog_questions(part) {
                assert_eq!(q.choices.len(), 4, "{}", q.key);
                assert_eq!(q.choices[0], q.answer);
                let mut unique = q.choices.clone();
                unique.sort();
                unique.dedup();
                assert_eq!(unique.len(), 4, "{} : {:?}", q.key, q.choices);
                assert!(!q.rule.is_empty(), "{}", q.key);
            }
        }
    }

    #[test]
    fn les_pieges_sont_les_lectures_naives() {
        let april = question("calendar.months:4");
        assert_eq!(april.answer, "しがつ");
        assert_eq!(
            april.choices[1..3],
            ["よんがつ".to_string(), "さんがつ".into()]
        );
        assert_eq!(april.written.as_deref(), Some("四月"));

        let three = question("counters.hon:3");
        assert_eq!(three.answer, "さんぼん");
        assert_eq!(
            three.choices[1..3],
            ["さんほん".to_string(), "さんぽん".into()]
        );

        let seventeen = question("calendar.days:17");
        assert!(seventeen.choices.contains(&"じゅうななにち".to_string()));

        let six_hundred = question("numbers.hundreds:600");
        assert_eq!(six_hundred.choices[1], "ろくひゃく");

        let four_people = question("counters.nin:4");
        assert!(four_people.choices.contains(&"よんにん".to_string()));
        assert!(four_people.choices.contains(&"しにん".to_string()));
    }

    #[test]
    fn les_lectures_acceptees_ne_sont_jamais_des_pieges() {
        // 20 ans : はたち, mais にじゅっさい est accepté aussi.
        let twenty = question("counters.sai:20");
        assert!(!twenty.choices.contains(&"にじゅっさい".to_string()));
        // 7 personnes : ななにん ou しちにん.
        let seven = question("counters.nin:7");
        assert!(!seven.choices.contains(&"しちにん".to_string()));
    }

    #[test]
    fn kosoado_et_questions_piochent_dans_leur_famille() {
        let kore = question("kosoado.thing:0");
        assert_eq!(kore.answer, "これ");
        assert!(kore.choices.contains(&"ここ".to_string()));
        assert!(kore.written.is_none()); // écrit comme il se lit : rien à montrer

        let asoko = question("kosoado.place:2");
        assert_eq!(asoko.choices[1], "あこ");

        let dare = question("questions.dare:0");
        assert!(
            dare.choices[1..]
                .iter()
                .all(|c| c != "だれ" && !c.is_empty())
        );
    }

    #[test]
    fn questions_d_un_adjectif_avec_les_pieges_de_l_autre_type() {
        let forms = |kana: &str, t| AdjectiveForms {
            item_id: 7,
            kana: kana.into(),
            kanji: None,
            adjective_type: t,
            meaning: "sens".into(),
            forms: adjective_polite(kana, None, t, &[]).unwrap(),
        };
        let ii = adjective_questions(&forms("いい", AdjectiveType::I));
        assert_eq!(ii.len(), 4);
        let negative = &ii[1];
        assert_eq!(negative.key, "adjectives.i:7:adj_negative");
        assert_eq!(negative.answer, "よくないです");
        assert_eq!(negative.choices[1], "いくないです");
        assert_eq!(negative.choices[2], "いいじゃないです");
        assert_eq!(negative.prompt, "いい (sens), au négatif poli");

        let kirei = adjective_questions(&forms("きれい", AdjectiveType::Na));
        assert_eq!(kirei[1].answer, "きれいじゃないです");
        assert_eq!(kirei[1].choices[1], "きれくないです");
        assert!(kirei[0].choices.contains(&"きれいなです".to_string()));
        assert!(kirei.iter().all(|q| q.choices.len() == 4));
    }

    #[test]
    fn plus_longue_serie() {
        assert_eq!(best_streak(&[]), 0);
        assert_eq!(
            best_streak(&[true, true, false, true, true, true, false]),
            3
        );
        assert_eq!(best_streak(&[false, false]), 0);
    }
}

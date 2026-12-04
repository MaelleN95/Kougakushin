// Catalogue du carnet de règles (D131 A) : les éléments à apprendre, écrits dans le code
// d'après le récapitulatif du manuel (calendrier, nombres). La base ne garde que les parties
// cochées et l'état FSRS des cartes ; tout le contenu vient d'ici.
//
// Une partie (D137 A) est l'unité que l'on coche "vu en cours" : "Les mois", "Centaines"...
// Un élément est une chose à savoir dire : "avril" => しがつ (四月). Il a deux cartes (D136 B).

// Module du carnet, c'est-à-dire un onglet de Grammaire. En JSON : "calendar", "numbers".
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum RuleModule {
    Calendar,
    Numbers,
}

// Une partie du carnet. `lessons` : leçons du manuel où elle est vue, quand le récapitulatif
// les donne (vide sinon).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Part {
    pub(crate) id: &'static str,
    pub(crate) module: RuleModule,
    pub(crate) name: &'static str,
    pub(crate) summary: &'static str, // la règle de la partie en une phrase
    pub(crate) lessons: &'static [&'static str],
}

// Toutes les parties, dans l'ordre d'affichage.
pub(crate) const PARTS: [Part; 8] = [
    Part {
        id: "calendar.months",
        module: RuleModule::Calendar,
        name: "Les mois",
        summary: "Le chiffre suivi de がつ. Seuls 4, 7 et 9 changent de lecture.",
        lessons: &[],
    },
    Part {
        id: "calendar.weekdays",
        module: RuleModule::Calendar,
        name: "Les jours de la semaine",
        summary: "Le kanji du jour suivi de ようび.",
        lessons: &[],
    },
    Part {
        id: "calendar.days",
        module: RuleModule::Calendar,
        name: "Les jours du mois",
        summary: "Du 1er au 10, puis le 14, le 20 et le 24 : lectures à part, à apprendre par cœur. Les autres jours : le nombre suivi de にち.",
        lessons: &[],
    },
    Part {
        id: "numbers.units",
        module: RuleModule::Numbers,
        name: "De 1 à 10",
        summary: "Les chiffres de base. 4, 7 et 9 ont deux lectures.",
        lessons: &[],
    },
    Part {
        id: "numbers.tens",
        module: RuleModule::Numbers,
        name: "De 11 à 99",
        summary: "Le chiffre des dizaines suivi de じゅう, puis les unités : にじゅういち = 21.",
        lessons: &[],
    },
    Part {
        id: "numbers.hundreds",
        module: RuleModule::Numbers,
        name: "Centaines",
        summary: "Le chiffre suivi de ひゃく. 300, 600 et 800 changent de son.",
        lessons: &[],
    },
    Part {
        id: "numbers.thousands",
        module: RuleModule::Numbers,
        name: "Milliers",
        summary: "Le chiffre suivi de せん. 3 000 et 8 000 changent de son.",
        lessons: &[],
    },
    Part {
        id: "numbers.man",
        module: RuleModule::Numbers,
        name: "Dizaines de milliers (万)",
        summary: "Au-delà de 9 999, on compte par 万 (10 000) : 100 000 = 10 × 万 = じゅうまん.",
        lessons: &[],
    },
];

pub(crate) fn find_part(id: &str) -> Option<&'static Part> {
    PARTS.iter().find(|p| p.id == id)
}

// Un élément du carnet, envoyé au front pour la fiche et pour les cartes de Réviser.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct RuleElement {
    pub(crate) key: String,    // "calendar.months:4" : partie, deux-points, valeur
    pub(crate) prompt: String, // consigne en français : "avril", "le 4 du mois", "300"
    pub(crate) kana: String,   // lecture ; deux lectures possibles : "よん / し"
    pub(crate) written: String, // écriture : "四月", "三百"
    pub(crate) irregular: bool, // sceau rouge 例 (D136 B)
    pub(crate) rule: Option<&'static str>, // explication propre à l'élément
}

// --- Données ---

const MONTHS_FR: [&str; 12] = [
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
];
// Lecture des mois : le chiffre (4, 7, 9 à part) suivi de がつ.
const MONTHS_KANA: [&str; 12] = [
    "いちがつ",
    "にがつ",
    "さんがつ",
    "しがつ",
    "ごがつ",
    "ろくがつ",
    "しちがつ",
    "はちがつ",
    "くがつ",
    "じゅうがつ",
    "じゅういちがつ",
    "じゅうにがつ",
];
const MONTH_RULE: &str =
    "Pour les mois, 4, 7 et 9 se lisent し, しち et く (jamais よん, なな ou きゅう).";

// Du dimanche au samedi, comme les colonnes d'un calendrier japonais.
const WEEKDAYS: [(&str, &str, &str); 7] = [
    ("日曜日", "にちようび", "dimanche"),
    ("月曜日", "げつようび", "lundi"),
    ("火曜日", "かようび", "mardi"),
    ("水曜日", "すいようび", "mercredi"),
    ("木曜日", "もくようび", "jeudi"),
    ("金曜日", "きんようび", "vendredi"),
    ("土曜日", "どようび", "samedi"),
];

// Lecture des jours du mois, du 1er (indice 0) au 31.
const DAYS_KANA: [&str; 31] = [
    "ついたち",
    "ふつか",
    "みっか",
    "よっか",
    "いつか",
    "むいか",
    "なのか",
    "ようか",
    "ここのか",
    "とおか",
    "じゅういちにち",
    "じゅうににち",
    "じゅうさんにち",
    "じゅうよっか",
    "じゅうごにち",
    "じゅうろくにち",
    "じゅうしちにち",
    "じゅうはちにち",
    "じゅうくにち",
    "はつか",
    "にじゅういちにち",
    "にじゅうににち",
    "にじゅうさんにち",
    "にじゅうよっか",
    "にじゅうごにち",
    "にじゅうろくにち",
    "にじゅうしちにち",
    "にじゅうはちにち",
    "にじゅうくにち",
    "さんじゅうにち",
    "さんじゅういちにち",
];

fn day_rule(day: u32) -> Option<&'static str> {
    match day {
        1 => Some("Le 1er du mois : ついたち, un mot à part (rien à voir avec いち)."),
        2..=10 => Some(
            "Du 2 au 10 : série japonaise ancienne, proche de ふたつ, みっつ… À apprendre par cœur.",
        ),
        14 | 24 => Some("Les jours en 4 gardent よっか : じゅうよっか, にじゅうよっか."),
        20 => Some("Le 20 : はつか, un mot à part."),
        17 | 19 | 27 | 29 => Some("Régulier, mais 7 se lit しち et 9 se lit く."),
        _ => None,
    }
}

fn day_is_irregular(day: u32) -> bool {
    day <= 10 || matches!(day, 14 | 20 | 24)
}

// (valeur, lecture, irrégulier, explication) pour chaque partie des nombres.
type NumberRow = (u32, &'static str, bool, Option<&'static str>);

const UNITS: [NumberRow; 10] = [
    (1, "いち", false, None),
    (2, "に", false, None),
    (3, "さん", false, None),
    (
        4,
        "よん / し",
        true,
        Some("Deux lectures : よん, la plus courante, et し."),
    ),
    (5, "ご", false, None),
    (6, "ろく", false, None),
    (
        7,
        "なな / しち",
        true,
        Some("Deux lectures : なな, la plus courante, et しち."),
    ),
    (8, "はち", false, None),
    (
        9,
        "きゅう / く",
        true,
        Some("Deux lectures : きゅう, la plus courante, et く."),
    ),
    (10, "じゅう", false, None),
];

const TENS: [NumberRow; 10] = [
    (
        11,
        "じゅういち",
        false,
        Some("Dix puis un : じゅう + いち."),
    ),
    (20, "にじゅう", false, None),
    (30, "さんじゅう", false, None),
    (40, "よんじゅう", false, Some("Pour 40, on dit よんじゅう.")),
    (50, "ごじゅう", false, None),
    (60, "ろくじゅう", false, None),
    (
        70,
        "ななじゅう",
        false,
        Some("Pour 70, on dit ななじゅう (しちじゅう existe aussi)."),
    ),
    (80, "はちじゅう", false, None),
    (
        90,
        "きゅうじゅう",
        false,
        Some("Pour 90, on dit きゅうじゅう (pas くじゅう)."),
    ),
    (
        99,
        "きゅうじゅうきゅう",
        false,
        Some("Dizaines puis unités : きゅうじゅう + きゅう."),
    ),
];

const HUNDREDS: [NumberRow; 9] = [
    (100, "ひゃく", false, Some("100 se dit ひゃく, sans いち.")),
    (200, "にひゃく", false, None),
    (
        300,
        "さんびゃく",
        true,
        Some("Après さん, ひゃく devient びゃく."),
    ),
    (400, "よんひゃく", false, None),
    (500, "ごひゃく", false, None),
    (
        600,
        "ろっぴゃく",
        true,
        Some("ろく + ひゃく se contractent : ろっぴゃく."),
    ),
    (700, "ななひゃく", false, None),
    (
        800,
        "はっぴゃく",
        true,
        Some("はち + ひゃく se contractent : はっぴゃく."),
    ),
    (900, "きゅうひゃく", false, None),
];

const THOUSANDS: [NumberRow; 9] = [
    (1000, "せん", false, Some("1 000 se dit せん, sans いち.")),
    (2000, "にせん", false, None),
    (
        3000,
        "さんぜん",
        true,
        Some("Après さん, せん devient ぜん."),
    ),
    (4000, "よんせん", false, None),
    (5000, "ごせん", false, None),
    (6000, "ろくせん", false, None),
    (7000, "ななせん", false, None),
    (
        8000,
        "はっせん",
        true,
        Some("はち + せん se contractent : はっせん."),
    ),
    (9000, "きゅうせん", false, None),
];

const MAN: [NumberRow; 3] = [
    (
        10_000,
        "いちまん",
        true,
        Some("10 000 se dit いちまん : le いち est obligatoire, contrairement à ひゃく et せん."),
    ),
    (
        100_000,
        "じゅうまん",
        false,
        Some("On compte par 万 : 100 000 = 10 × 万."),
    ),
    (
        1_000_000,
        "ひゃくまん",
        false,
        Some("1 000 000 = 100 × 万."),
    ),
];

// --- Écritures ---

const KANJI_DIGITS: [&str; 10] = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

// Nombre en chiffres kanji, de 1 à 99 999 999 : 三百, 千, 二千五百, 一万, 十万, 百万.
// Comme à l'écrit : pas de 一 devant 十, 百 et 千, mais 一万.
pub(crate) fn kanji_number(n: u32) -> String {
    let mut out = String::new();
    let man = n / 10_000;
    if man > 0 {
        out.push_str(&kanji_number(man));
        out.push('万');
    }
    let rest = n % 10_000;
    for (unit, sign) in [(1000, "千"), (100, "百"), (10, "十")] {
        let digit = (rest / unit % 10) as usize;
        if digit > 1 {
            out.push_str(KANJI_DIGITS[digit]);
        }
        if digit > 0 {
            out.push_str(sign);
        }
    }
    out.push_str(KANJI_DIGITS[(rest % 10) as usize]);
    out
}

// Nombre avec des espaces entre les milliers, comme en français : 12 800.
pub(crate) fn french_number(n: u32) -> String {
    let digits = n.to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push(' ');
        }
        out.push(c);
    }
    out
}

fn day_prompt(day: u32) -> String {
    if day == 1 {
        "le 1er du mois".to_string()
    } else {
        format!("le {day} du mois")
    }
}

// --- Éléments ---

fn element(part: &str, value: u32, prompt: String, kana: &str, written: String) -> RuleElement {
    RuleElement {
        key: format!("{part}:{value}"),
        prompt,
        kana: kana.to_string(),
        written,
        irregular: false,
        rule: None,
    }
}

fn number_elements(part: &str, rows: &[NumberRow]) -> Vec<RuleElement> {
    rows.iter()
        .map(|&(n, kana, irregular, rule)| RuleElement {
            irregular,
            rule,
            ..element(part, n, french_number(n), kana, kanji_number(n))
        })
        .collect()
}

// Éléments d'une partie, dans l'ordre ; vide si la partie est inconnue.
pub(crate) fn elements(part: &str) -> Vec<RuleElement> {
    match part {
        "calendar.months" => (1..=12u32)
            .map(|m| {
                let i = (m - 1) as usize;
                let irregular = matches!(m, 4 | 7 | 9);
                RuleElement {
                    irregular,
                    rule: irregular.then_some(MONTH_RULE),
                    ..element(
                        part,
                        m,
                        MONTHS_FR[i].to_string(),
                        MONTHS_KANA[i],
                        format!("{}月", kanji_number(m)),
                    )
                }
            })
            .collect(),
        "calendar.weekdays" => (0..7u32)
            .map(|d| {
                let (written, kana, french) = WEEKDAYS[d as usize];
                element(part, d, french.to_string(), kana, written.to_string())
            })
            .collect(),
        "calendar.days" => (1..=31u32)
            .map(|d| RuleElement {
                irregular: day_is_irregular(d),
                rule: day_rule(d),
                ..element(
                    part,
                    d,
                    day_prompt(d),
                    DAYS_KANA[(d - 1) as usize],
                    format!("{}日", kanji_number(d)),
                )
            })
            .collect(),
        "numbers.units" => number_elements(part, &UNITS),
        "numbers.tens" => number_elements(part, &TENS),
        "numbers.hundreds" => number_elements(part, &HUNDREDS),
        "numbers.thousands" => number_elements(part, &THOUSANDS),
        "numbers.man" => number_elements(part, &MAN),
        _ => Vec::new(),
    }
}

// Élément d'après sa clé ("calendar.months:4") ; None si la clé ne correspond à rien
// (ex. catalogue modifié depuis la création de la carte).
pub(crate) fn find_element(key: &str) -> Option<(&'static Part, RuleElement)> {
    let (part_id, _) = key.split_once(':')?;
    let part = find_part(part_id)?;
    let element = elements(part.id).into_iter().find(|e| e.key == key)?;
    Some((part, element))
}

// --- Date du jour (bandeau de Réviser et du Calendrier) ---

// La date du jour en japonais : 十二月四日（金）, じゅうにがつ よっか きんようび.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct JapaneseDate {
    pub(crate) written: String,
    pub(crate) kana: String,
    pub(crate) french: String, // "vendredi 4 décembre"
}

// `weekday` : 0 = dimanche, comme WEEKDAYS.
pub(crate) fn japanese_date(month: u32, day: u32, weekday: u32) -> Option<JapaneseDate> {
    let month_index = month.checked_sub(1)? as usize;
    let day_index = day.checked_sub(1)? as usize;
    let (weekday_written, weekday_kana, weekday_french) = *WEEKDAYS.get(weekday as usize)?;
    let month_kana = MONTHS_KANA.get(month_index)?;
    let day_kana = DAYS_KANA.get(day_index)?;
    // Premier caractère du jour de la semaine : 金 pour 金曜日.
    let short = weekday_written.chars().next()?;
    Some(JapaneseDate {
        written: format!(
            "{}月{}日（{short}）",
            kanji_number(month),
            kanji_number(day)
        ),
        kana: format!("{month_kana} {day_kana} {weekday_kana}"),
        french: format!("{weekday_french} {day} {}", MONTHS_FR[month_index]),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chiffres_kanji() {
        let cases = [
            (1, "一"),
            (10, "十"),
            (11, "十一"),
            (20, "二十"),
            (31, "三十一"),
            (100, "百"),
            (300, "三百"),
            (1000, "千"),
            (3800, "三千八百"),
            (10_000, "一万"),
            (12_800, "一万二千八百"),
            (100_000, "十万"),
            (1_000_000, "百万"),
        ];
        for (n, expected) in cases {
            assert_eq!(kanji_number(n), expected, "{n}");
        }
    }

    #[test]
    fn nombres_a_la_francaise() {
        assert_eq!(french_number(300), "300");
        assert_eq!(french_number(1000), "1 000");
        assert_eq!(french_number(12_800), "12 800");
        assert_eq!(french_number(1_000_000), "1 000 000");
    }

    #[test]
    fn chaque_partie_a_ses_elements_et_des_cles_uniques() {
        let mut keys = std::collections::HashSet::new();
        for part in PARTS {
            let list = elements(part.id);
            assert!(!list.is_empty(), "{}", part.id);
            for e in list {
                assert!(e.key.starts_with(&format!("{}:", part.id)));
                assert!(!e.kana.is_empty() && !e.prompt.is_empty() && !e.written.is_empty());
                // Une forme irrégulière est toujours expliquée.
                assert!(!e.irregular || e.rule.is_some(), "{}", e.key);
                assert!(keys.insert(e.key.clone()), "clé en double : {}", e.key);
            }
        }
        // 12 mois, 7 jours, 31 jours, puis 10 + 10 + 9 + 9 + 3 nombres.
        assert_eq!(keys.len(), 12 + 7 + 31 + 10 + 10 + 9 + 9 + 3);
    }

    #[test]
    fn mois_et_jours() {
        let (part, april) = find_element("calendar.months:4").unwrap();
        assert_eq!(part.name, "Les mois");
        assert_eq!(
            (
                april.prompt.as_str(),
                april.kana.as_str(),
                april.written.as_str()
            ),
            ("avril", "しがつ", "四月")
        );
        assert!(april.irregular);
        let (_, may) = find_element("calendar.months:5").unwrap();
        assert!(!may.irregular && may.rule.is_none());

        let day = |d: u32| find_element(&format!("calendar.days:{d}")).unwrap().1;
        assert_eq!(
            (day(1).kana, day(1).prompt),
            ("ついたち".into(), "le 1er du mois".into())
        );
        assert_eq!(
            (day(20).kana, day(20).written),
            ("はつか".into(), "二十日".into())
        );
        assert!(day(24).irregular && !day(25).irregular);
        assert_eq!(day(31).written, "三十一日");

        let (_, monday) = find_element("calendar.weekdays:1").unwrap();
        assert_eq!(
            (monday.prompt, monday.kana),
            ("lundi".into(), "げつようび".into())
        );
    }

    #[test]
    fn nombres_irreguliers() {
        let (_, n300) = find_element("numbers.hundreds:300").unwrap();
        assert_eq!(
            (n300.kana.as_str(), n300.written.as_str()),
            ("さんびゃく", "三百")
        );
        assert!(n300.irregular);
        let (_, n8000) = find_element("numbers.thousands:8000").unwrap();
        assert_eq!(
            (n8000.prompt.as_str(), n8000.kana.as_str()),
            ("8 000", "はっせん")
        );
        assert!(!find_element("numbers.hundreds:200").unwrap().1.irregular);
    }

    #[test]
    fn cles_inconnues() {
        assert!(find_element("calendar.months:13").is_none());
        assert!(find_element("inconnu:1").is_none());
        assert!(find_element("sans-deux-points").is_none());
    }

    #[test]
    fn date_du_jour() {
        // Vendredi 4 décembre 2026 (5 = vendredi, dimanche = 0).
        let date = japanese_date(12, 4, 5).unwrap();
        assert_eq!(date.written, "十二月四日（金）");
        assert_eq!(date.kana, "じゅうにがつ よっか きんようび");
        assert_eq!(date.french, "vendredi 4 décembre");
        assert_eq!(japanese_date(1, 1, 0).unwrap().written, "一月一日（日）");
        assert!(japanese_date(13, 1, 0).is_none());
        assert!(japanese_date(1, 0, 0).is_none());
        assert!(japanese_date(1, 1, 7).is_none());
    }
}

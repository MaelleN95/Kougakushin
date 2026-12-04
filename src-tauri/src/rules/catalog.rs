// Catalogue du carnet de règles (D131 A) : les éléments à apprendre, écrits dans le code
// d'après le récapitulatif du manuel (calendrier, nombres). La base ne garde que les parties
// cochées et l'état FSRS des cartes ; tout le contenu vient d'ici.
//
// Une partie (D137 A) est l'unité que l'on coche "vu en cours" : "Les mois", "Centaines"...
// Un élément est une chose à savoir dire : "avril" => しがつ (四月). Il a deux cartes (D136 B).

use crate::conjugation::AdjectiveType;

// Module du carnet, c'est-à-dire un onglet de Grammaire. En JSON : "calendar", "numbers",
// "tools", "adjectives".
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum RuleModule {
    Calendar,
    Numbers,
    Tools,      // mots-outils : こそあど et mots interrogatifs
    Adjectives, // adjectifs en い et en な, nom + です (D135 A, D144 B)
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
    pub(crate) counter: Option<Counter>, // seulement pour un compteur (本, 人...)
}

// Ce qu'un compteur ajoute à sa partie, pour la case de l'onglet Compter.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub(crate) struct Counter {
    pub(crate) symbol: &'static str,   // "本"
    pub(crate) reading: &'static str,  // lecture du symbole seul, pour ses furigana : "ほん"
    pub(crate) what: &'static str,     // "objets longs : stylos, bouteilles"
    pub(crate) question: &'static str, // pour demander combien : "なんぼん"
}

// Toutes les parties, dans l'ordre d'affichage.
pub(crate) const PARTS: [Part; 32] = [
    Part {
        id: "calendar.months",
        module: RuleModule::Calendar,
        name: "Les mois",
        summary: "Le chiffre suivi de がつ. Seuls 4, 7 et 9 changent de lecture.",
        lessons: &[],
        counter: None,
    },
    Part {
        id: "calendar.weekdays",
        module: RuleModule::Calendar,
        name: "Les jours de la semaine",
        summary: "Le kanji du jour suivi de ようび.",
        lessons: &[],
        counter: None,
    },
    Part {
        id: "calendar.days",
        module: RuleModule::Calendar,
        name: "Les jours du mois",
        summary: "Du 1er au 10, puis le 14, le 20 et le 24 : lectures à part, à apprendre par cœur. Les autres jours : le nombre suivi de にち.",
        lessons: &[],
        counter: None,
    },
    Part {
        id: "numbers.units",
        module: RuleModule::Numbers,
        name: "De 1 à 10",
        summary: "Les chiffres de base. 4, 7 et 9 ont deux lectures.",
        lessons: &[],
        counter: None,
    },
    Part {
        id: "numbers.tens",
        module: RuleModule::Numbers,
        name: "De 11 à 99",
        summary: "Le chiffre des dizaines suivi de じゅう, puis les unités : にじゅういち = 21.",
        lessons: &[],
        counter: None,
    },
    Part {
        id: "numbers.hundreds",
        module: RuleModule::Numbers,
        name: "Centaines",
        summary: "Le chiffre suivi de ひゃく. 300, 600 et 800 changent de son.",
        lessons: &[],
        counter: None,
    },
    Part {
        id: "numbers.thousands",
        module: RuleModule::Numbers,
        name: "Milliers",
        summary: "Le chiffre suivi de せん. 3 000 et 8 000 changent de son.",
        lessons: &[],
        counter: None,
    },
    Part {
        id: "numbers.man",
        module: RuleModule::Numbers,
        name: "Dizaines de milliers (万)",
        summary: "Au-delà de 9 999, on compte par 万 (10 000) : 100 000 = 10 × 万 = じゅうまん.",
        lessons: &[],
        counter: None,
    },
    counter_part(
        "counters.tsu",
        "Compteur つ (choses)",
        Counter {
            symbol: "つ",
            reading: "つ",
            what: "choses, sans compteur précis",
            question: "いくつ",
        },
        "Série japonaise ancienne (ひとつ, ふたつ, みっつ...) : elle s'apprend d'un bloc et s'arrête à 10. Au-delà, on dit じゅういち, sans つ.",
        &["L7"],
    ),
    counter_part(
        "counters.ko",
        "Compteur 個 (こ, objets compacts)",
        Counter {
            symbol: "個",
            reading: "こ",
            what: "objets compacts : pommes, gâteaux",
            question: "なんこ",
        },
        "Le chiffre suivi de こ. 1, 6, 8 et 10 se contractent avec un petit っ.",
        &[],
    ),
    counter_part(
        "counters.nin",
        "Compteur 人 (にん, personnes)",
        Counter {
            symbol: "人",
            reading: "にん",
            what: "personnes",
            question: "なんにん",
        },
        "Le chiffre suivi de にん, sauf 1 et 2 (ひとり, ふたり) et 4 (よにん).",
        &["L4"],
    ),
    counter_part(
        "counters.satsu",
        "Compteur 冊 (さつ, livres)",
        Counter {
            symbol: "冊",
            reading: "さつ",
            what: "livres, cahiers",
            question: "なんさつ",
        },
        "Le chiffre suivi de さつ. 1, 8 et 10 se contractent avec un petit っ.",
        &[],
    ),
    counter_part(
        "counters.hon",
        "Compteur 本 (ほん, objets longs)",
        Counter {
            symbol: "本",
            reading: "ほん",
            what: "objets longs : stylos, bouteilles",
            question: "なんぼん",
        },
        "Le chiffre suivi de ほん. 1, 6, 8 et 10 se contractent et ほ devient ぽ ; après さん, ほ devient ぼ.",
        &[],
    ),
    counter_part(
        "counters.mai",
        "Compteur 枚 (まい, objets plats)",
        Counter {
            symbol: "枚",
            reading: "まい",
            what: "objets plats : feuilles, t-shirts",
            question: "なんまい",
        },
        "Le chiffre suivi de まい, sans aucun changement.",
        &[],
    ),
    counter_part(
        "counters.sai",
        "Compteur 歳 (さい, âge)",
        Counter {
            symbol: "歳",
            reading: "さい",
            what: "l'âge",
            question: "なんさい",
        },
        "Le chiffre suivi de さい. 1, 8 et 10 se contractent avec un petit っ. 20 ans se dit はたち.",
        &["L4"],
    ),
    tools_part(
        "kosoado.thing",
        "これ, それ, あれ, どれ (une chose)",
        "これ, それ, あれ, どれ : la chose près de moi, près de toi, loin de nous deux, ou laquelle.",
        &[],
    ),
    tools_part(
        "kosoado.place",
        "ここ, そこ, あそこ, どこ (un lieu)",
        "ここ, そこ, あそこ, どこ : ici, là près de toi, là-bas, ou où. あそこ prend un そ en plus.",
        &[],
    ),
    tools_part(
        "kosoado.noun",
        "この, その, あの, どの (+ nom)",
        "この, その, あの, どの : toujours suivis d'un nom (この ほん).",
        &[],
    ),
    question_part(&QUESTIONS[0]),
    question_part(&QUESTIONS[1]),
    question_part(&QUESTIONS[2]),
    question_part(&QUESTIONS[3]),
    question_part(&QUESTIONS[4]),
    question_part(&QUESTIONS[5]),
    question_part(&QUESTIONS[6]),
    question_part(&QUESTIONS[7]),
    question_part(&QUESTIONS[8]),
    question_part(&QUESTIONS[9]),
    question_part(&QUESTIONS[10]),
    adjective_part(
        "adjectives.i",
        "Adjectifs en い",
        "Présent : たかいです. Négatif : い devient くないです. Passé : い devient かったです. Passé négatif : くなかったです. Piège : いい devient よ (よくないです, よかったです).",
    ),
    adjective_part(
        "adjectives.na",
        "Adjectifs en な",
        "Même règle que le nom + です : しずかです, じゃないです, でした, じゃなかったです. Attention : な ne sert que devant un nom. Piège : きれい et ゆうめい finissent par い mais sont des adjectifs en な.",
    ),
    adjective_part(
        "adjectives.noun",
        "Nom + です",
        "Le nom ne change pas, seule la fin change : です, じゃないです, でした, じゃなかったです.",
    ),
];

// Partie du module Adjectifs. Les parties en い et en な n'ont pas d'élément dans le
// catalogue : leurs cartes sont celles des adjectifs de la base (4 formes polies, D142 A).
const fn adjective_part(id: &'static str, name: &'static str, summary: &'static str) -> Part {
    Part {
        id,
        module: RuleModule::Adjectives,
        name,
        summary,
        lessons: &[],
        counter: None,
    }
}

// Type d'adjectif d'une partie du module Adjectifs ; None pour les autres parties.
pub(crate) fn adjective_type_of(part_id: &str) -> Option<AdjectiveType> {
    match part_id {
        "adjectives.i" => Some(AdjectiveType::I),
        "adjectives.na" => Some(AdjectiveType::Na),
        _ => None,
    }
}

// Nom + です : les 4 fins, avec un exemple sur がくせい (D143 A).
// (consigne, fin, règle avec l'exemple)
const NOUN_DESU: [(&str, &str, &str); 4] = [
    (
        "nom + です, au présent",
        "です",
        "がくせいです : je suis étudiant(e).",
    ),
    (
        "nom + です, au négatif",
        "じゃないです",
        "がくせいじゃないです : je ne suis pas étudiant(e). Plus soutenu : じゃありません.",
    ),
    (
        "nom + です, au passé",
        "でした",
        "がくせいでした : j'étais étudiant(e).",
    ),
    (
        "nom + です, au passé négatif",
        "じゃなかったです",
        "がくせいじゃなかったです : je n'étais pas étudiant(e). Plus soutenu : じゃありませんでした.",
    ),
];

// Partie du module Mots-outils.
const fn tools_part(
    id: &'static str,
    name: &'static str,
    summary: &'static str,
    lessons: &'static [&'static str],
) -> Part {
    Part {
        id,
        module: RuleModule::Tools,
        name,
        summary,
        lessons,
        counter: None,
    }
}

// Un mot interrogatif : une partie à lui seul (D137 A), avec un seul élément.
// Les exemples sont écrits pour l'application, pas recopiés du manuel.
pub(crate) struct Question {
    id: &'static str,
    name: &'static str,   // "だれ (qui)", nom de la partie
    word: &'static str,   // "だれ"
    prompt: &'static str, // consigne de la carte : "qui ?"
    lessons: &'static [&'static str],
    example_jp: &'static str,
    example_fr: &'static str,
    tip: Option<&'static str>,
}

// どこ n'est pas ici : il a ses cartes dans la ligne "un lieu" de こそあど.
const QUESTIONS: [Question; 11] = [
    Question {
        id: "questions.dare",
        name: "だれ (qui)",
        word: "だれ",
        prompt: "qui ?",
        lessons: &["L4", "L15"],
        example_jp: "あの ひと は だれ ですか。",
        example_fr: "Qui est cette personne ?",
        tip: Some("Plus poli : どなた."),
    },
    Question {
        id: "questions.nani",
        name: "なに / なん (quoi)",
        word: "なに / なん",
        prompt: "quoi ?",
        lessons: &["L3", "L5"],
        example_jp: "あさ なに を たべますか。",
        example_fr: "Que manges-tu le matin ?",
        tip: Some("なん devant です, の et un compteur ; なに ailleurs."),
    },
    Question {
        id: "questions.itsu",
        name: "いつ (quand)",
        word: "いつ",
        prompt: "quand ?",
        lessons: &["L9", "L10"],
        example_jp: "たんじょうび は いつ ですか。",
        example_fr: "Quand est ton anniversaire ?",
        tip: Some("Jamais de に après いつ."),
    },
    Question {
        id: "questions.nanji",
        name: "なんじ (quelle heure)",
        word: "なんじ",
        prompt: "quelle heure ?",
        lessons: &["L9"],
        example_jp: "いま なんじ ですか。",
        example_fr: "Quelle heure est-il ?",
        tip: None,
    },
    Question {
        id: "questions.nanjikan",
        name: "なんじかん (combien d'heures)",
        word: "なんじかん",
        prompt: "combien d'heures ?",
        lessons: &["L10"],
        example_jp: "まいにち なんじかん ねますか。",
        example_fr: "Combien d'heures dors-tu par nuit ?",
        tip: None,
    },
    Question {
        id: "questions.ikutsu",
        name: "いくつ (combien, quel âge)",
        word: "いくつ",
        prompt: "combien (d'objets) ? quel âge ?",
        lessons: &["L7"],
        example_jp: "たまご を いくつ かいますか。",
        example_fr: "Combien d'œufs achètes-tu ?",
        tip: Some("Va avec la série ひとつ, ふたつ..."),
    },
    Question {
        id: "questions.nan_counter",
        name: "なん + compteur (combien de...)",
        word: "なん〜",
        prompt: "combien de... ? (avec un compteur)",
        lessons: &["L4"],
        example_jp: "きょうだい は なんにん ですか。",
        example_fr: "Combien as-tu de frères et sœurs ?",
        tip: Some("なん suivi du compteur : なんにん, なんさい, なんぼん..."),
    },
    Question {
        id: "questions.ikura",
        name: "いくら (combien, prix)",
        word: "いくら",
        prompt: "combien ? (prix)",
        lessons: &["L13"],
        example_jp: "この ぼうし は いくら ですか。",
        example_fr: "Combien coûte ce chapeau ?",
        tip: None,
    },
    Question {
        id: "questions.douyatte",
        name: "どうやって (comment, moyen)",
        word: "どうやって",
        prompt: "comment ? (par quel moyen)",
        lessons: &["L13"],
        example_jp: "うち まで どうやって かえりますか。",
        example_fr: "Comment rentres-tu chez toi ?",
        tip: None,
    },
    Question {
        id: "questions.dou",
        name: "どう (comment, avis)",
        word: "どう",
        prompt: "comment ? (ton avis)",
        lessons: &["L10", "L17"],
        example_jp: "あたらしい へや は どう ですか。",
        example_fr: "Comment est ta nouvelle chambre ?",
        tip: None,
    },
    Question {
        id: "questions.donna",
        name: "どんな (quel genre de)",
        word: "どんな",
        prompt: "quel genre de... ?",
        lessons: &["L11"],
        example_jp: "どんな えいが が すき ですか。",
        example_fr: "Quel genre de films aimes-tu ?",
        tip: Some("Toujours suivi d'un nom."),
    },
];

const fn question_part(q: &'static Question) -> Part {
    tools_part(q.id, q.name, q.prompt, q.lessons)
}

// こそあど : (partie, mots こ そ あ ど avec la partie qui change entre crochets, consignes).
type KosoadoRow = (&'static str, [&'static str; 4], [&'static str; 4]);
const KOSOADO: [KosoadoRow; 3] = [
    (
        "kosoado.thing",
        ["これ", "それ", "あれ", "どれ"],
        [
            "cette chose (près de moi)",
            "cette chose (près de toi)",
            "cette chose-là (loin de nous deux)",
            "laquelle ? (une chose)",
        ],
    ),
    (
        "kosoado.place",
        ["ここ", "そこ", "あ[そ]こ", "どこ"],
        [
            "ici (près de moi)",
            "là (près de toi)",
            "là-bas (loin de nous deux)",
            "où ?",
        ],
    ),
    (
        "kosoado.noun",
        ["この", "その", "あの", "どの"],
        [
            "ce... (+ nom, près de moi)",
            "ce... (+ nom, près de toi)",
            "ce...-là (+ nom, loin de nous deux)",
            "quel... ? (+ nom)",
        ],
    ),
];
const KOSOADO_NOUN_RULE: &str = "Toujours suivi d'un nom : この ほん, あの ひと.";

// Partie d'un compteur, rangée dans le module Compter (avec les nombres).
const fn counter_part(
    id: &'static str,
    name: &'static str,
    counter: Counter,
    summary: &'static str,
    lessons: &'static [&'static str],
) -> Part {
    Part {
        id,
        module: RuleModule::Numbers,
        name,
        summary,
        lessons,
        counter: Some(counter),
    }
}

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
    // Lecture avec la partie qui change entre crochets : "い[っぽ]ん" (fiche, D132 A).
    pub(crate) marked: Option<&'static str>,
    // Phrase d'exemple écrite pour l'application, et sa traduction (mots interrogatifs).
    pub(crate) example_jp: Option<&'static str>,
    pub(crate) example_fr: Option<&'static str>,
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

// Un compteur pour chaque valeur : (nombre, lecture avec la partie qui change entre crochets,
// règle propre). Une lecture avec des crochets est irrégulière (sceau 例).
type CounterRow = (u32, &'static str, Option<&'static str>);

const CONTRACT_RULE: &str =
    "Le chiffre se contracte avec un petit っ : いち → いっ, はち → はっ, じゅう → じゅっ.";
const PEOPLE_RULE: &str = "Une et deux personnes : mots à part, à apprendre tels quels.";

const TSU: [CounterRow; 10] = [
    (1, "ひとつ", None),
    (2, "ふたつ", None),
    (3, "みっつ", None),
    (4, "よっつ", None),
    (5, "いつつ", None),
    (6, "むっつ", None),
    (7, "ななつ", None),
    (8, "やっつ", None),
    (9, "ここのつ", None),
    (10, "[とお]", Some("10 se dit とお, sans つ.")),
];

const KO: [CounterRow; 10] = [
    (1, "い[っ]こ", None),
    (2, "にこ", None),
    (3, "さんこ", None),
    (4, "よんこ", None),
    (5, "ごこ", None),
    (
        6,
        "ろ[っ]こ",
        Some("Avec 個, ろく se contracte aussi : ろっこ."),
    ),
    (7, "ななこ", None),
    (8, "は[っ]こ", None),
    (9, "きゅうこ", None),
    (10, "じゅ[っ]こ", None),
];

const NIN: [CounterRow; 10] = [
    (1, "[ひとり]", Some(PEOPLE_RULE)),
    (2, "[ふたり]", Some(PEOPLE_RULE)),
    (3, "さんにん", None),
    (
        4,
        "[よ]にん",
        Some("Quatre personnes : よにん, ni よんにん ni しにん."),
    ),
    (5, "ごにん", None),
    (6, "ろくにん", None),
    (7, "ななにん", None),
    (8, "はちにん", None),
    (9, "きゅうにん", None),
    (10, "じゅうにん", None),
];

const SATSU: [CounterRow; 10] = [
    (1, "い[っ]さつ", None),
    (2, "にさつ", None),
    (3, "さんさつ", None),
    (4, "よんさつ", None),
    (5, "ごさつ", None),
    (6, "ろくさつ", None),
    (7, "ななさつ", None),
    (8, "は[っ]さつ", None),
    (9, "きゅうさつ", None),
    (10, "じゅ[っ]さつ", None),
];

const HON: [CounterRow; 10] = [
    (1, "い[っぽ]ん", None),
    (2, "にほん", None),
    (
        3,
        "さん[ぼ]ん",
        Some(
            "Après さん, ほ devient ぼ : さんぼん. C'est aussi pour ça que la question est なんぼん.",
        ),
    ),
    (4, "よんほん", None),
    (5, "ごほん", None),
    (6, "ろ[っぽ]ん", None),
    (7, "ななほん", None),
    (8, "は[っぽ]ん", None),
    (9, "きゅうほん", None),
    (10, "じゅ[っぽ]ん", None),
];
const HON_RULE: &str = "1, 6, 8 et 10 se contractent (petit っ) et ほ devient ぽ.";

const MAI: [CounterRow; 10] = [
    (1, "いちまい", None),
    (2, "にまい", None),
    (3, "さんまい", None),
    (4, "よんまい", None),
    (5, "ごまい", None),
    (6, "ろくまい", None),
    (7, "ななまい", None),
    (8, "はちまい", None),
    (9, "きゅうまい", None),
    (10, "じゅうまい", None),
];

const SAI: [CounterRow; 11] = [
    (1, "い[っ]さい", None),
    (2, "にさい", None),
    (3, "さんさい", None),
    (4, "よんさい", None),
    (5, "ごさい", None),
    (6, "ろくさい", None),
    (7, "ななさい", None),
    (8, "は[っ]さい", None),
    (9, "きゅうさい", None),
    (10, "じゅ[っ]さい", None),
    (
        20,
        "[はたち]",
        Some("20 ans : はたち, un mot à part (にじゅっさい existe aussi)."),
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

// --- Lecture d'un prix par blocs (fiche "les grands nombres, par les prix") ---

// Un bloc : 万, puis milliers, centaines, dizaines, unités. `why` : seulement pour un bloc
// irrégulier (さんびゃく, はっせん...).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct NumberBlock {
    pub(crate) value: String, // "3 000"
    pub(crate) kana: String,  // "さんぜん"
    pub(crate) why: Option<&'static str>,
}

const DIGITS_KANA: [&str; 10] = [
    "",
    "いち",
    "に",
    "さん",
    "よん",
    "ご",
    "ろく",
    "なな",
    "はち",
    "きゅう",
];

// Bloc des centaines ou des milliers, lu dans la table de la partie (mêmes irrégularités).
fn table_block(rows: &[NumberRow], value: u32) -> Option<NumberBlock> {
    let &(n, kana, irregular, rule) = rows.iter().find(|row| row.0 == value)?;
    Some(NumberBlock {
        value: french_number(n),
        kana: kana.to_string(),
        why: if irregular { rule } else { None },
    })
}

// Blocs d'un nombre de 1 à 99 999 ; None en dehors.
pub(crate) fn read_number(n: u32) -> Option<Vec<NumberBlock>> {
    if !(1..=99_999).contains(&n) {
        return None;
    }
    let mut blocks = Vec::new();
    let man = n / 10_000;
    if man > 0 {
        blocks.push(NumberBlock {
            value: french_number(man * 10_000),
            kana: format!("{}まん", DIGITS_KANA[man as usize]),
            why: (man == 1).then_some("10 000 se dit いちまん : le いち est obligatoire."),
        });
    }
    let thousands = n / 1000 % 10;
    if thousands > 0 {
        blocks.push(table_block(&THOUSANDS, thousands * 1000)?);
    }
    let hundreds = n / 100 % 10;
    if hundreds > 0 {
        blocks.push(table_block(&HUNDREDS, hundreds * 100)?);
    }
    let tens = n / 10 % 10;
    if tens > 0 {
        let prefix = if tens == 1 {
            ""
        } else {
            DIGITS_KANA[tens as usize]
        };
        blocks.push(NumberBlock {
            value: (tens * 10).to_string(),
            kana: format!("{prefix}じゅう"),
            why: None,
        });
    }
    let units = n % 10;
    if units > 0 {
        blocks.push(NumberBlock {
            value: units.to_string(),
            kana: DIGITS_KANA[units as usize].to_string(),
            why: None,
        });
    }
    Some(blocks)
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
        marked: None,
        example_jp: None,
        example_fr: None,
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

// Éléments d'un compteur. `noun` : (singulier, pluriel) pour la consigne "3 stylos (本)".
// `default_rule` : explication d'une lecture irrégulière sans règle propre.
fn counter_elements(
    part: &str,
    symbol: &str,
    noun: (&str, &str),
    rows: &[CounterRow],
    default_rule: &'static str,
) -> Vec<RuleElement> {
    rows.iter()
        .map(|&(n, marked, rule)| {
            let irregular = marked.contains('[');
            let kana: String = marked.chars().filter(|c| *c != '[' && *c != ']').collect();
            let noun = if n > 1 { noun.1 } else { noun.0 };
            // つ s'arrête à 9 : 10 s'écrit 十, sans つ.
            let written = if symbol == "つ" && n == 10 {
                kanji_number(n)
            } else {
                format!("{}{symbol}", kanji_number(n))
            };
            RuleElement {
                irregular,
                rule: rule.or(irregular.then_some(default_rule)),
                marked: irregular.then_some(marked),
                ..element(part, n, format!("{n} {noun} ({symbol})"), &kana, written)
            }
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
        "counters.tsu" => counter_elements(part, "つ", ("chose", "choses"), &TSU, ""),
        "counters.ko" => counter_elements(
            part,
            "個",
            ("objet compact", "objets compacts"),
            &KO,
            CONTRACT_RULE,
        ),
        "counters.nin" => counter_elements(part, "人", ("personne", "personnes"), &NIN, ""),
        "counters.satsu" => {
            counter_elements(part, "冊", ("livre", "livres"), &SATSU, CONTRACT_RULE)
        }
        "counters.hon" => {
            counter_elements(part, "本", ("objet long", "objets longs"), &HON, HON_RULE)
        }
        "counters.mai" => counter_elements(part, "枚", ("objet plat", "objets plats"), &MAI, ""),
        "counters.sai" => counter_elements(part, "歳", ("an", "ans"), &SAI, CONTRACT_RULE),
        id if id.starts_with("kosoado.") => kosoado_elements(id),
        id if id.starts_with("questions.") => question_elements(id),
        "adjectives.noun" => NOUN_DESU
            .iter()
            .zip(0u32..)
            .map(|(&(prompt, ending, rule), value)| RuleElement {
                rule: Some(rule),
                ..element(part, value, prompt.to_string(), ending, ending.to_string())
            })
            .collect(),
        _ => Vec::new(),
    }
}

// Une ligne de こそあど : こ, そ, あ, ど (valeurs 0 à 3).
fn kosoado_elements(part: &str) -> Vec<RuleElement> {
    let Some((_, words, prompts)) = KOSOADO.iter().find(|row| row.0 == part) else {
        return Vec::new();
    };
    words
        .iter()
        .zip(prompts)
        .zip(0u32..)
        .map(|((&marked, &prompt), value)| {
            let irregular = marked.contains('[');
            let word: String = marked.chars().filter(|c| *c != '[' && *c != ']').collect();
            RuleElement {
                irregular,
                rule: if irregular {
                    Some("Pour un lieu loin de nous deux, あそこ prend un そ en plus.")
                } else if part == "kosoado.noun" {
                    Some(KOSOADO_NOUN_RULE)
                } else {
                    None
                },
                marked: irregular.then_some(marked),
                ..element(part, value, prompt.to_string(), &word, word.clone())
            }
        })
        .collect()
}

// Un mot interrogatif : un seul élément, avec son exemple.
fn question_elements(part: &str) -> Vec<RuleElement> {
    QUESTIONS
        .iter()
        .filter(|q| q.id == part)
        .map(|q| RuleElement {
            rule: q.tip,
            example_jp: Some(q.example_jp),
            example_fr: Some(q.example_fr),
            ..element(part, 0, q.prompt.to_string(), q.word, q.word.to_string())
        })
        .collect()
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
            // Adjectifs en い et en な : leurs cartes sont celles des mots de la base.
            assert_eq!(
                list.is_empty(),
                adjective_type_of(part.id).is_some(),
                "{}",
                part.id
            );
            for e in list {
                assert!(e.key.starts_with(&format!("{}:", part.id)));
                assert!(!e.kana.is_empty() && !e.prompt.is_empty() && !e.written.is_empty());
                // Une forme irrégulière est toujours expliquée.
                assert!(!e.irregular || e.rule.is_some(), "{}", e.key);
                assert!(keys.insert(e.key.clone()), "clé en double : {}", e.key);
            }
        }
        // 12 mois, 7 jours, 31 jours, puis 10 + 10 + 9 + 9 + 3 nombres, 7 compteurs de 10
        // formes et はたち, 3 lignes de こそあど, 11 mots interrogatifs, 4 fins du nom + です.
        assert_eq!(
            keys.len(),
            12 + 7 + 31 + 10 + 10 + 9 + 9 + 3 + 7 * 10 + 1 + 3 * 4 + 11 + 4
        );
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
    fn compteurs() {
        let (part, three) = find_element("counters.hon:3").unwrap();
        assert_eq!(part.counter.map(|c| c.question), Some("なんぼん"));
        assert_eq!(three.prompt, "3 objets longs (本)");
        assert_eq!(three.kana, "さんぼん");
        assert_eq!(three.written, "三本");
        assert!(three.irregular);
        assert_eq!(three.marked, Some("さん[ぼ]ん"));

        let (_, one) = find_element("counters.hon:1").unwrap();
        assert_eq!((one.kana.as_str(), one.rule), ("いっぽん", Some(HON_RULE)));
        let (_, two) = find_element("counters.hon:2").unwrap();
        assert!(!two.irregular && two.rule.is_none() && two.marked.is_none());

        let (_, person) = find_element("counters.nin:1").unwrap();
        assert_eq!(
            (person.prompt.as_str(), person.kana.as_str()),
            ("1 personne (人)", "ひとり")
        );
        let (_, ten) = find_element("counters.tsu:10").unwrap();
        assert_eq!((ten.kana.as_str(), ten.written.as_str()), ("とお", "十"));
        let (_, twenty) = find_element("counters.sai:20").unwrap();
        assert_eq!(
            (twenty.kana.as_str(), twenty.written.as_str()),
            ("はたち", "二十歳")
        );
        // Aucune forme régulière de 枚.
        assert!(elements("counters.mai").iter().all(|e| !e.irregular));
    }

    #[test]
    fn mots_outils() {
        let (part, there) = find_element("kosoado.place:2").unwrap();
        assert_eq!(part.module, RuleModule::Tools);
        assert_eq!(
            (there.kana.as_str(), there.written.as_str()),
            ("あそこ", "あそこ")
        );
        assert!(there.irregular);
        assert_eq!(there.marked, Some("あ[そ]こ"));
        let (_, this) = find_element("kosoado.noun:0").unwrap();
        assert_eq!(this.kana, "この");
        assert_eq!(this.rule, Some(KOSOADO_NOUN_RULE));

        let (part, who) = find_element("questions.dare:0").unwrap();
        assert_eq!(part.lessons, ["L4", "L15"]);
        assert_eq!((who.prompt.as_str(), who.kana.as_str()), ("qui ?", "だれ"));
        assert!(who.example_jp.is_some() && who.example_fr.is_some());
        // Les parties et les mots interrogatifs vont ensemble, et どこ n'est pas en double.
        for q in &QUESTIONS {
            assert!(find_part(q.id).is_some(), "{}", q.id);
            assert_ne!(q.word, "どこ");
        }
    }

    #[test]
    fn prix_par_blocs() {
        let kana = |n| {
            read_number(n)
                .unwrap()
                .iter()
                .map(|b| b.kana.clone())
                .collect::<Vec<_>>()
        };
        assert_eq!(kana(3800), ["さんぜん", "はっぴゃく"]);
        assert_eq!(kana(12_800), ["いちまん", "にせん", "はっぴゃく"]);
        assert_eq!(kana(1500), ["せん", "ごひゃく"]);
        assert_eq!(kana(615), ["ろっぴゃく", "じゅう", "ご"]);
        assert_eq!(kana(99), ["きゅうじゅう", "きゅう"]);

        let blocks = read_number(3800).unwrap();
        assert_eq!(blocks[0].value, "3 000");
        assert!(blocks[0].why.is_some() && blocks[1].why.is_some());
        // 1 000 n'est pas irrégulier : pas d'explication dans la fiche.
        assert_eq!(read_number(1000).unwrap()[0].why, None);
        assert_eq!(read_number(0), None);
        assert_eq!(read_number(100_000), None);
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

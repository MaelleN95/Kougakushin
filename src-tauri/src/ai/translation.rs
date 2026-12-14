// Exercice de traduction (SPEC.md 3.4) : l'IA crée une phrase avec mes connaissances,
// le code vérifie qu'elle n'utilise rien d'inconnu (garde-fou), puis l'IA corrige ma traduction.

use serde_json::json;
use sqlx::SqlitePool;
use tauri::State;

use super::client::{ChatRequest, ChatTurn, Ollama};
use super::correction_marks::{
    CorrectionPart, mark_french, mark_french_answer, mark_japanese, mark_japanese_answer, unmarked,
};
use super::family_words::free_choices;
use super::knowledge_prompt::{
    IRU_ARU, NO_PLURAL_IN_JAPANESE, SPLIT_SENTENCES, TUTOIEMENT, WA_IN_NEGATION, is_hiragana,
    is_kanji, kanji_reminder, knowledge_rules, normalize_japanese, pick_index, prompt_sample,
    truncate, unknown_words, writing_rule,
};
use super::to_french::to_french;
use super::usage::{UsageContext, record_usage, word_notes};
use crate::conjugation::{VerbForm, is_copula};
use crate::error::AppError;
use crate::items::{self, Knowledge};
use crate::settings;

// Essais de génération avant d'accepter une phrase avec des mots inconnus (signalés).
const MAX_ATTEMPTS: usize = 3;
// Phrases récentes transmises à l'IA pour qu'elle ne se répète pas.
const MAX_PREVIOUS: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum TranslationDirection {
    FrJp, // je traduis du français vers le japonais
    JpFr, // je traduis du japonais vers le français
}

// Réponse attendue de l'IA à la génération.
#[derive(Debug, serde::Deserialize)]
struct GeneratedSentence {
    japanese: String,
    // Mots porteurs de sens à leur forme du dictionnaire : sert au garde-fou.
    words: Vec<String>,
}

// Exercice envoyé au front, puis renvoyé tel quel pour la correction.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct TranslationExercise {
    direction: TranslationDirection,
    japanese: String,
    french: String,
    // Mots ou kanji hors de ma base, repérés par le code (vide si tout est connu).
    unknown_words: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Verdict {
    Correct,
    Almost, // presque : petite erreur
    Wrong,
}

impl Verdict {
    // Valeur de la colonne usage_context.verdict (même texte qu'en JSON).
    fn as_str(self) -> &'static str {
        match self {
            Verdict::Correct => "correct",
            Verdict::Almost => "almost",
            Verdict::Wrong => "wrong",
        }
    }
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
pub(crate) struct Correction {
    verdict: Verdict,
    correction: String,
    explanation: String,
    // La correction découpée, mots qui diffèrent de ma réponse marqués (D106) : calculé par le code.
    parts: Vec<CorrectionPart>,
    // Ma réponse découpée, mots en trop ou faux marqués (D106).
    answer_parts: Vec<CorrectionPart>,
}

// --- Consignes envoyées à l'IA ---

fn generation_system_prompt(knowledge: &Knowledge) -> String {
    format!(
        "Tu es un professeur de japonais expérimenté, de langue maternelle japonaise, exigeant \
         sur le naturel. Ton élève est une francophone qui apprend en cours. \
         Tu crées UNE phrase japonaise (sa traduction française est faite à part).\n\
         Qualité attendue, par ordre d'importance :\n\
         - La phrase a un sens clair et dit quelque chose de vrai ou de plausible dans la vie \
         réelle, qu'un Japonais pourrait vraiment dire. Interdit : les associations absurdes \
         (ex. にほん は アラビアご の くに です : le Japon n'est pas le pays de l'arabe).\n\
         - Elle sonne naturelle pour un Japonais. Omets le sujet quand il est évident : \
         n'écris わたし は que si la phrase en a vraiment besoin (contraste, présentation).\n\
         - Elle est grammaticalement correcte, avec seulement les mots et la grammaire autorisés. \
         Une phrase simple et juste vaut mieux qu'une phrase longue, fausse ou absurde : \
         3 à 8 mots, sans forcer des combinaisons que ses connaissances ne permettent pas.\n\
         - {IRU_ARU}\n\
         - Écris chaque mot de la liste exactement comme elle (katakana compris : ホテル, \
         jamais ほてる ; mot composé d'un seul bloc : にほんご, jamais にほん ご).\n\
         Réponds :\n\
         - idea : D'ABORD, en français, l'idée de ta phrase : une chose vraie ou plausible \
         qu'on dit dans la vie (ex. 'Mon pays, c'est la France.', 'C'est le chat de Maëlle ?').\n\
         - japanese : cette idée en japonais.\n{}",
        knowledge_rules(knowledge)
    )
}

// Ce qu'exige une forme de phrase pour être possible avec mes connaissances.
#[derive(Clone, Copy, PartialEq)]
enum Needs {
    Nothing,
    Verb,     // au moins un verbe dans mon vocabulaire
    Negation, // un point de grammaire sur la négation
    Counter,  // un point de grammaire sur un compteur (～つ, ～にん...)
}

// Forme de phrase imposée à chaque demande : sans elle, le modèle produit toujours
// la même affirmation simple. Mesure du 2026-11-25 : imposer une forme impossible
// (lieu, moment, négation sans verbe ni négation connus) fait inventer des mots
// (みます, べんきょう, ない) ou des phrases absurdes. On ne tire donc que des formes possibles.
const SENTENCE_STYLES: [(&str, Needs); 8] = [
    ("une question (avec か)", Needs::Nothing),
    (
        "une réponse naturelle à une question qu'on t'aurait posée",
        Needs::Nothing,
    ),
    (
        "une phrase qui présente ou décrit une personne, un objet ou un lieu",
        Needs::Nothing,
    ),
    ("une phrase négative", Needs::Negation),
    (
        "une phrase qui précise un moment (matin, soir...)",
        Needs::Verb,
    ),
    (
        "une phrase qui précise un lieu ou une destination",
        Needs::Verb,
    ),
    ("une phrase qui relie deux idées", Needs::Verb),
    // Le comptage est une notion à réviser (2026-12-11) : sans cette forme, les phrases
    // générées ne comptaient presque jamais.
    (
        "une phrase qui compte des personnes ou des objets, avec un compteur des points de \
         grammaire autorisés (ex. ～つ pour les objets, ～にん pour les personnes)",
        Needs::Counter,
    ),
];

// Vrai si un mot ressemble à un verbe : kana finissant par un son en -u et sens à
// l'infinitif (manger, boire, lire...). Heuristique : le type du mot n'est pas transmis à l'IA.
fn looks_like_verb(kana: &str, meaning: &str) -> bool {
    let kana = kana.trim();
    if is_copula(kana) {
        return false;
    }
    let ends_in_u = kana
        .chars()
        .last()
        .is_some_and(|c| "うくぐすつぬぶむる".contains(c));
    let first_meaning = meaning
        .split([';', ','])
        .next()
        .unwrap_or("")
        .trim()
        .to_lowercase();
    ends_in_u
        && ["er", "ir", "re", "oir"]
            .iter()
            .any(|ending| first_meaning.ends_with(ending))
}

fn can_use(needs: Needs, knowledge: &Knowledge) -> bool {
    match needs {
        Needs::Nothing => true,
        // Verbe typé (conjugaison connue) ou, à défaut, mot qui ressemble à un verbe.
        // La copule です (D55) a un tableau, mais ne suffit pas à faire une phrase verbale.
        Needs::Verb => {
            knowledge
                .conjugations
                .iter()
                .any(|table| table.first().is_some_and(|dico| !is_copula(&dico.kana)))
                || knowledge
                    .words
                    .iter()
                    .any(|w| looks_like_verb(&w.kana, &w.meanings.join(";")))
        }
        Needs::Negation => knowledge.grammar.iter().any(|g| {
            let text = format!("{} {}", g.title, g.explanation).to_lowercase();
            ["ません", "ない", "じゃ", "négati"]
                .iter()
                .any(|m| text.contains(m))
        }),
        Needs::Counter => knowledge.grammar.iter().any(|g| {
            let text = format!("{} {}", g.title, g.explanation).to_lowercase();
            ["compteur", "compter", "～つ", "にん"]
                .iter()
                .any(|m| text.contains(m))
        }),
    }
}

fn pick_style(knowledge: &Knowledge) -> &'static str {
    let possible: Vec<&str> = SENTENCE_STYLES
        .iter()
        .filter(|(_, needs)| can_use(*needs, knowledge))
        .map(|(style, _)| *style)
        .collect();
    possible[pick_index(possible.len())]
}

fn generation_user_prompt(
    knowledge: &Knowledge,
    previous: &[String],
    rejected: &[String],
    flaw: Option<(&str, Flaw)>,
) -> String {
    let mut prompt = format!(
        "Crée une nouvelle phrase : {}, si sa grammaire est connue (sinon, une autre forme).",
        pick_style(knowledge)
    );
    if let Some(reminder) = kanji_reminder(knowledge) {
        prompt.push(' ');
        prompt.push_str(&reminder);
    }
    if !knowledge.focus.is_empty() {
        let focus: Vec<&str> = knowledge.focus.iter().map(|w| w.kana.as_str()).collect();
        prompt.push_str(&format!(
            " Utilise de préférence, si la phrase garde un sens naturel : {}.",
            focus.join(", ")
        ));
    }
    if !previous.is_empty() {
        prompt.push_str(&format!(
            " Ne reprends pas ces phrases déjà proposées, et change de sujet et de mots : {}.",
            previous.join(" / ")
        ));
    }
    if !rejected.is_empty() {
        prompt.push_str(&format!(
            " Ta phrase précédente utilisait des mots interdits ({}) : n'utilise que la liste.",
            rejected.join(", ")
        ));
    }
    match flaw {
        Some((sentence, Flaw::Absurd)) => prompt.push_str(&format!(
            " Ta phrase précédente ({sentence}) était absurde ou fautive pour un Japonais : \
             choisis une idée simple et vraie."
        )),
        Some((sentence, Flaw::Repeated)) => prompt.push_str(&format!(
            " Ta phrase précédente ({sentence}) avait déjà été proposée : invente une phrase \
             différente."
        )),
        None => {}
    }
    prompt
}

// Défaut d'une phrase générée, repéré après coup (en plus des mots inconnus).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Flaw {
    Repeated, // identique à une phrase déjà proposée (moins grave : la phrase reste juste)
    Absurd,   // jugée absurde ou fautive par le contrôle de sens
}

fn generation_schema() -> serde_json::Value {
    json!({
        "type": "object",
        // `idea` en premier : le modèle choisit d'abord une idée sensée, puis l'écrit en
        // japonais (sinon il aligne des mots permis sans souci du sens). Non lu par le code.
        "properties": {
            "idea": { "type": "string" },
            "japanese": { "type": "string" },
            "words": { "type": "array", "items": { "type": "string" } }
        },
        "required": ["idea", "japanese", "words"]
    })
}

fn correction_system_prompt(exercise: &TranslationExercise) -> String {
    let (target, rule) = match exercise.direction {
        TranslationDirection::FrJp => (
            "en japonais",
            // Kanji de la phrase de référence seulement : ce sont des kanji que je connais.
            writing_rule(
                &exercise
                    .japanese
                    .chars()
                    .filter(|&c| is_kanji(c))
                    .collect::<String>(),
            ),
        ),
        TranslationDirection::JpFr => ("en français", String::new()),
    };
    // Vers le japonais : la phrase française est une traduction automatique de la référence,
    // parfois inexacte. La référence fait donc foi, et ses mots sont ceux que l'élève connaît.
    let reference_rule = match exercise.direction {
        TranslationDirection::FrJp => {
            " La traduction de référence est la réponse attendue et fait foi si la phrase \
             française semble dire autre chose. N'utilise QUE des mots présents dans la \
             référence ou dans la traduction de l'élève : n'en ajoute aucun autre."
        }
        TranslationDirection::JpFr => "",
    };
    // Mesure du 2026-11-25 (vraie base) : vers le français, "Ce sont les chats de Jonathan"
    // pour ジョナタン の ねこ です était jugé faux ("です est au singulier", ce qui est inexact),
    // et "Mon pays, c'est la France." jugé presque juste.
    let direction_rule = match exercise.direction {
        // Mesure du 2026-12-03 : la phrase française perd parfois une précision de la référence
        // ("ma sœur" pour おねえさん). L'élève ne voit que le français : il fait foi.
        TranslationDirection::FrJp => format!(
            "- {NO_PLURAL_IN_JAPANESE}\n\
             - {WA_IN_NEGATION}\n\
             - {SPLIT_SENTENCES}\n\
             - L'élève ne voit QUE la phrase française. Toute traduction fidèle à cette phrase \
             française est correcte, même si elle diffère de la référence. Si le français ne \
             précise pas une chose que le japonais doit choisir, tous les choix sont justes : \
             'ma sœur' sans 'grande' ni 'petite' => あね, おねえさん et いもうと sont justes ; \
             'mon frère' => あに, おにいさん et おとうと sont justes. Si le français précise, \
             respecte-le : 'mon petit frère' => おとうと (おとうとさん est pour la famille de \
             quelqu'un d'autre).\n"
        ),
        TranslationDirection::JpFr => "- Le japonais ne marque ni le nombre ni l'article. Si \
             la phrase japonaise ne précise pas le nombre (pas de chiffre, たち, たくさん...), le \
             singulier ET le pluriel sont justes (ねこ = le chat, un chat, les chats, des chats), \
             avec un article défini ou indéfini. です ne dit rien du nombre. Une différence de \
             nombre ou d'article n'est alors jamais une erreur.\n\
             - Juge le sens, pas la tournure : une phrase française naturelle qui dit la même \
             chose est correcte même si sa construction diffère de la référence (ex. 'Mon pays, \
             c'est la France.' = 'Mon pays est la France.').\n"
            .to_string(),
    };
    format!(
        "Tu es un professeur de japonais expérimenté, de langue maternelle japonaise. \
         Tu corriges la traduction d'une élève francophone, avec l'exigence d'un bon professeur.\n\
         Juge comme un Japonais :\n\
         - Une traduction qui omet un sujet évident est correcte : c'est même plus naturel. \
         Plusieurs formulations justes existent : ne pénalise pas un écart avec la référence \
         s'il est correct et naturel.\n\
         - Vérifie précisément : particules, conjugaison (temps, négation, forme polie), \
         ordre des mots, choix du mot, sens exact (rien d'ajouté, rien d'oublié).\n\
         {direction_rule}\
         Réponds :\n\
         - analysis : D'ABORD, compare mot par mot la traduction de l'élève à la phrase à \
         traduire. Recopie chaque mot de l'élève et dis s'il est juste. Ne signale un oubli que \
         si le mot est réellement absent de la traduction de l'élève.\n\
         - verdict : \"correct\" si c'est juste et naturel ; \"almost\" si une petite erreur \
         ou une formulation juste mais peu naturelle ; \"wrong\" si le sens ou la grammaire \
         est faux.\n\
         - correction : la meilleure traduction {target}, au plus près de celle de l'élève \
         quand c'est possible. {rule}{reference_rule}\n\
         - words : les mots porteurs de sens de ta correction, à leur forme du dictionnaire.\n\
         - explanation : en français, 1 à 3 phrases précises qui nomment la notion en jeu \
         (ex. 'particule に de destination', 'négation polie 〜ません'). Pas de compliments \
         vagues. Si c'est correct, signale une nuance ou une autre formulation naturelle utile. \
         {TUTOIEMENT}"
    )
}

fn correction_user_prompt(exercise: &TranslationExercise, answer: &str) -> String {
    match exercise.direction {
        // Rappel du découpage ici, près des phrases (audit F4, 2026-12-09) : dans les seules
        // consignes, deux phrases au lieu de し restaient notées "almost".
        TranslationDirection::FrJp => format!(
            "Phrase à traduire (français) : {}\nTraduction de référence : {}\n\
             Traduction de l'élève : {answer}\n\
             Rappel : si l'élève a coupé en deux phrases ce que la référence relie par une \
             conjonction, ce découpage seul n'est pas une erreur : il ne retire rien au verdict.",
            exercise.french, exercise.japanese
        ),
        // Rappel du nombre ici, près des phrases : placé seulement dans les consignes, il était
        // ignoré (mesure du 2026-11-25, 3 pluriels justes sur 3 jugés faux).
        TranslationDirection::JpFr => format!(
            "Phrase à traduire (japonais) : {}\nTraduction de référence : {}\n\
             Traduction de l'élève : {answer}\n\
             Rappel : la référence a choisi un nombre (singulier ou pluriel) et un article au \
             hasard. Sauf si le japonais précise le nombre, l'autre choix est tout aussi juste : \
             ne le corrige pas, et garde le nombre choisi par l'élève dans ta correction.",
            exercise.japanese, exercise.french
        ),
    }
}

fn correction_schema() -> serde_json::Value {
    json!({
        "type": "object",
        // `analysis` en premier : le modèle écrit dans l'ordre du schéma, il analyse donc
        // avant de décider. Ce brouillon n'est pas montré (serde l'ignore à la lecture).
        "properties": {
            "analysis": { "type": "string" },
            "verdict": { "type": "string", "enum": ["correct", "almost", "wrong"] },
            "correction": { "type": "string" },
            // Mots porteurs de sens de la correction, forme du dictionnaire : contrôlés par le code.
            "words": { "type": "array", "items": { "type": "string" } },
            "explanation": { "type": "string" }
        },
        "required": ["analysis", "verdict", "correction", "words", "explanation"]
    })
}

// --- Logique (sans Tauri, testable) ---

// Modèles utilisés : `model` invente la phrase, `translator` la traduit en français (D22).
struct Models<'a> {
    model: &'a str,
    translator: &'a str,
}

async fn generate_with(
    ollama: &Ollama,
    models: &Models<'_>,
    knowledge: &Knowledge,
    direction: TranslationDirection,
    previous: &[String],
) -> Result<TranslationExercise, AppError> {
    let japanese_sentence = generate_japanese(ollama, models.model, knowledge, previous).await?;
    // Traduction par le modèle dédié : la version française correspond à la phrase réellement
    // générée (le modèle principal se trompait parfois de phrase à traduire).
    // La phrase est d'abord réécrite en kanji : voir to_french.rs.
    let french = to_french(
        ollama,
        models.model,
        models.translator,
        &japanese_sentence.0,
        knowledge,
    )
    .await?;
    Ok(TranslationExercise {
        direction,
        japanese: japanese_sentence.0,
        french,
        unknown_words: japanese_sentence.1,
    })
}

// Nombre de tentatives pour obtenir une traduction française fidèle au nombre.
const MAX_EXERCISE_ATTEMPTS: usize = 3;

// Exercice dont la phrase française n'ajoute pas de nombre absent du japonais. Cas réel du
// 2026-12-11 : にわ に いぬ と き が あります traduit "Il y a deux chiens et deux arbres
// dans le jardin." ; l'élève, qui ne voit que le français, comptait, et le correcteur
// (pour qui la référence fait foi) lui disait de ne pas préciser le nombre.
// Après trois tentatives, l'exercice n'est pas proposé (erreur) plutôt que faux.
async fn generate_checked(
    ollama: &Ollama,
    models: &Models<'_>,
    knowledge: &Knowledge,
    direction: TranslationDirection,
    previous: &[String],
) -> Result<TranslationExercise, AppError> {
    for _ in 0..MAX_EXERCISE_ATTEMPTS {
        let exercise = generate_with(ollama, models, knowledge, direction, previous).await?;
        let reason = if french_adds_number(&exercise.french, &exercise.japanese) {
            "nombre absent du japonais"
        } else if french_drops_wish(&exercise.french, &exercise.japanese, knowledge) {
            "envie (たい) perdue"
        } else if french_adds_time(&exercise.french, &exercise.japanese) {
            "moment absent du japonais"
        } else {
            return Ok(exercise);
        };
        log::warn!(
            "Traduction écartée ({reason}) : {} => {}",
            exercise.japanese,
            exercise.french
        );
    }
    Err(AppError::InvalidAiResponse)
}

// Vrai si la traduction ajoute un moment que le japonais ne dit pas. Mesure du 2026-12-14 :
// なんにん が います か traduit "Combien de personnes y a-t-il maintenant ?", 2 fois sur 15.
fn french_adds_time(french: &str, japanese: &str) -> bool {
    const TIMES: [(&str, &[&str]); 4] = [
        ("maintenant", &["いま", "今"]),
        ("aujourd'hui", &["きょう", "今日"]),
        ("demain", &["あした", "あす", "明日"]),
        ("hier", &["きのう", "昨日"]),
    ];
    let lower = french.to_lowercase().replace('’', "'");
    let words: Vec<&str> = lower
        .split(|c: char| !c.is_alphabetic() && c != '\'')
        .collect();
    // Mot par mot : います contient いま. Le mot seul, ou suivi d'une particule collée.
    let tokens: Vec<&str> = japanese
        .split_whitespace()
        .map(|t| t.trim_matches(|c: char| SENTENCE_ENDS.contains(&c) || c == '、'))
        .collect();
    let said = |form: &str| {
        tokens.iter().any(|t| {
            t.strip_prefix(form)
                .is_some_and(|rest| rest.is_empty() || GLUED.contains(&rest))
        })
    };
    TIMES
        .iter()
        .any(|(fr, ja)| words.contains(fr) && !ja.iter().any(|j| said(j)))
}

// Vrai si la phrase japonaise dit "vouloir faire" (radical d'un de mes verbes + たい, たく,
// たかった) et que la traduction n'exprime aucune envie. Mesure du 2026-12-14 : よる に
// ざっし を よみたい です traduit "Je lis un magazine le soir.". Radical repéré par mes
// verbes : たいかい (compétition) n'est pas un たい.
fn french_drops_wish(french: &str, japanese: &str, knowledge: &Knowledge) -> bool {
    const WISH: [&str; 8] = [
        "veu", "voul", "voudr", "envie", "souhait", "aimerai", "désir", "tente",
    ];
    let compact: String = japanese.chars().filter(|c| !c.is_whitespace()).collect();
    let wishes = knowledge
        .conjugations
        .iter()
        .flatten()
        .filter(|f| f.form == VerbForm::Masu)
        .flat_map(|f| std::iter::once(f.kana.as_str()).chain(f.kanji.as_deref()))
        .filter_map(|masu| masu.strip_suffix("ます"))
        .filter(|stem| !stem.is_empty())
        .any(|stem| {
            ["たい", "たく", "たか"]
                .iter()
                .any(|t| compact.contains(&format!("{stem}{t}")))
        });
    let lower = french.to_lowercase();
    wishes && !WISH.iter().any(|w| lower.contains(w))
}

// Vrai si la phrase française donne un nombre (deux et plus, ou un chiffre) alors que la
// phrase japonaise n'en donne aucun. Volontairement large côté japonais (compteurs, mots en
// ～つ) : un nombre japonais non reconnu ferait écarter à tort un exercice juste.
// "un" / "une" ne comptent pas (ce sont aussi des articles), ni "neuf" (aussi "nouveau").
fn french_adds_number(french: &str, japanese: &str) -> bool {
    const FRENCH_NUMBERS: [&str; 15] = [
        "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "dix", "onze", "douze", "quinze",
        "vingt", "trente", "cent", "mille",
    ];
    const JAPANESE_NUMBERS: [&str; 22] = [
        "よっつ",
        "いつつ",
        "むっつ",
        "ななつ",
        "やっつ",
        "ここのつ",
        "とお",
        "いくつ",
        "にん",
        "さい",
        "ひき",
        "びき",
        "ぴき",
        "ほん",
        "ぼん",
        "ぽん",
        "まい",
        "かい",
        "なん",
        "じゅう",
        "ひゃく",
        "せん",
    ];
    let lower = french.to_lowercase();
    let french_number = lower.chars().any(|c| c.is_ascii_digit())
        || lower
            .split(|c: char| !c.is_alphabetic())
            .any(|w| FRENCH_NUMBERS.contains(&w));
    let japanese_number =
        japanese_states_number(japanese) || JAPANESE_NUMBERS.iter().any(|n| japanese.contains(n));
    french_number && !japanese_number
}

// Consigne du contrôle de sens. Exemples tirés des phrases mesurées le 2026-11-25 : sans
// eux, le modèle jugeait absurdes des phrases courtes mais justes (とうきょう の ホテル です).
const SENSE_CHECK_PROMPT: &str = "Tu es un professeur de japonais natif. On te donne une phrase \
    japonaise d'exercice pour débutante, au vocabulaire très limité.\n\
    Réponds :\n\
    - french : ce que dit la phrase, en français naturel.\n\
    - verdict : \"ok\" si un Japonais pourrait dire cette phrase dans une situation réelle (les \
    phrases courtes, sans sujet, ou qui répondent à une question implicite sont \"ok\" : ex. \
    わたし の くに は フランス です, とうきょう の ホテル です, ジョナタン の ねこ です) ; \
    \"absurd\" si elle associe des choses sans rapport ou affirme une chose évidemment fausse \
    (ex. マエル は フランスご です : une personne n'\"est\" pas une langue ; \
    にほん は ドイツご です か), ou si son verbe ne va pas avec son complément : on lit un \
    texte (ほん, しょうせつ), pas un coquillage ou une tasse (かい を よみます est absurde) ; \
    on comprend une langue, une explication ou une personne, pas du thé (おちゃ が わかります \
    est absurde) ; on boit une boisson (おちゃ, みず, コーヒー) et on mange un aliment, jamais \
    l'inverse (おちゃ を たべます est absurde) ; \"incorrect\" si elle contient une faute de grammaire ou \
    d'écriture (ex. です です, とうきょう に です, できる です au lieu de できます, ほてる au \
    lieu de ホテル).\n\
    Vérifie toujours le verbe d'existence : un animal ou une personne (いぬ, ねこ, こども, \
    ひと...) avec あります est \"incorrect\" (il faut います), un objet ou une plante avec \
    います aussi (il faut あります). Une énumération qui mêle un être vivant et une chose avec \
    un seul verbe (いぬ と き が あります) est \"incorrect\".";

#[derive(serde::Deserialize)]
struct SenseCheck {
    verdict: String,
}

// Contrôle de sens par le modèle principal (mesure du 2026-11-25 sur 20 phrases réelles :
// 10 justes sur 10 acceptées, 6 absurdes ou fautives sur 10 écartées ; environ 0,4 s).
// Imparfait : il filtre, sans garantir.
// Réponse illisible : la phrase est acceptée (le contrôle ne doit pas bloquer l'exercice).
async fn is_sensible(ollama: &Ollama, model: &str, japanese: &str) -> Result<bool, AppError> {
    let result: Result<SenseCheck, AppError> = ollama
        .chat_json(ChatRequest {
            model,
            system: SENSE_CHECK_PROMPT,
            turns: &[ChatTurn::user(japanese)],
            schema: json!({
                "type": "object",
                "properties": {
                    "french": { "type": "string" },
                    "verdict": { "type": "string", "enum": ["ok", "absurd", "incorrect"] }
                },
                "required": ["french", "verdict"]
            }),
            temperature: 0.0,
        })
        .await;
    match result {
        Ok(check) => Ok(check.verdict == "ok"),
        Err(AppError::InvalidAiResponse) => Ok(true),
        Err(e) => Err(e),
    }
}

// Phrase japonaise + ses mots inconnus : la première sensée et sans intrus, sinon la
// meilleure des essais (sensée d'abord, puis le moins d'intrus).
// Phrase qui contient autre chose que du japonais : lettres latines (commentaire du modèle,
// "(Note: ...)"), "/" entre deux variantes, ou une autre écriture (2026-12-14 : du thaï en
// fin de phrase, "すき です か。 ระหว่าง"). Liste de ce qui est permis plutôt que de ce qui
// est interdit : kana, kanji, chiffres, ponctuation japonaise et latine courante. Les signes
// de code ({ } [ ] < > \ | `) sont refusés : fragment de JSON qui a fui (2026-12-14 :
// "ありますか。いう} ]").
// Rejetée comme une phrase fautive.
fn has_foreign_text(japanese: &str) -> bool {
    let japanese_char = |c: char| {
        matches!(c,
            '\u{3000}'..='\u{30FF}'   // ponctuation japonaise, hiragana, katakana
            | '\u{3400}'..='\u{4DBF}' // kanji (extension A)
            | '\u{4E00}'..='\u{9FFF}' // kanji
            | '\u{FF00}'..='\u{FFEF}' // formes pleine largeur (？, ！, ０-９)
        )
    };
    japanese.contains(['/', '{', '}', '[', ']', '<', '>', '\\', '|', '`'])
        || japanese.chars().any(|c| {
            !(japanese_char(c)
                || c.is_whitespace()
                || c.is_ascii_digit()
                || (c.is_ascii_punctuation() && c != '/'))
        })
}

// Verbe conjugué suivi de です : できる です, たべます です, いきません です. Faute de débutant
// que le contrôle de sens laissait passer (2026-12-11 : アラビアご が できる です か ; avant :
// いく です, たべません です). Seules mes formes connues sont cherchées (tableaux de mes
// verbes) ; たべない です et たべたい です restent justes (formes en い, non cherchées).
fn verb_then_desu(japanese: &str, knowledge: &Knowledge) -> bool {
    let compact = normalize_japanese(japanese, knowledge);
    knowledge
        .conjugations
        .iter()
        .filter(|table| table.first().is_some_and(|dico| !is_copula(&dico.kana)))
        .flatten()
        .filter(|f| {
            matches!(
                f.form,
                VerbForm::Dictionary
                    | VerbForm::Masu
                    | VerbForm::Masen
                    | VerbForm::Mashita
                    | VerbForm::Ta
            )
        })
        .any(|f| {
            let kana: String = f.kana.chars().filter(|c| !c.is_whitespace()).collect();
            compact.contains(&format!("{kana}です"))
        })
}

// Fautes de forme repérables sans IA, que le contrôle de sens laissait passer (mesure du
// 2026-12-11) : か en double après la forme polie (すきですか か), et un de mes noms suivi
// de な comme un adjectif en な (あお な もの au lieu de あおい もの ou あお の もの).
fn grammar_slip(japanese: &str, knowledge: &Knowledge) -> bool {
    let compact = normalize_japanese(japanese, knowledge);
    let double_ka = ["ですかか", "ますかか", "せんかか"]
        .iter()
        .any(|p| compact.contains(p));
    let tokens: Vec<&str> = japanese.split_whitespace().collect();
    let noun_na = knowledge
        .words
        .iter()
        .filter(|w| w.word_type.as_deref() == Some("noun"))
        .any(|w| {
            let kana = w.kana.trim();
            tokens.iter().enumerate().any(|(i, token)| {
                let written = [Some(kana), w.kanji.as_deref().map(str::trim)];
                written.iter().flatten().any(|form| {
                    token.strip_suffix('な') == Some(*form)
                        || (*token == *form && tokens.get(i + 1) == Some(&"な"))
                })
            })
        });
    // なん devant が / を (2026-12-14 : たいかい で なん が すき です か) : il faut なに.
    // にん sans nombre devant (うみ が きらい な にん) : compteur seul, il faut ひと.
    let words: Vec<&str> = tokens
        .iter()
        .map(|t| t.trim_matches(|c: char| SENTENCE_ENDS.contains(&c) || c == '、'))
        .collect();
    const NUMBERS: [&str; 15] = [
        "いち",
        "に",
        "さん",
        "よ",
        "ご",
        "ろく",
        "なな",
        "しち",
        "はち",
        "きゅう",
        "じゅう",
        "なん",
        "ひゃく",
        "せん",
        "まん",
    ];
    let is_number = |w: &str| {
        NUMBERS.contains(&w)
            || w.chars().all(|c| {
                c.is_ascii_digit() || "０１２３４５６７８９一二三四五六七八九十百千".contains(c)
            })
    };
    let nan_object = words.iter().enumerate().any(|(i, w)| {
        matches!(*w, "なんが" | "なんを")
            || (*w == "なん" && matches!(words.get(i + 1), Some(&"が") | Some(&"を")))
    });
    let lone_nin = words
        .iter()
        .enumerate()
        .any(|(i, w)| *w == "にん" && !(i > 0 && is_number(words[i - 1])));
    double_ka || noun_na || nan_object || lone_nin
}

// Mots au-delà desquels une phrase est jugée emballée (la consigne en demande 3 à 8).
const MAX_WORDS: usize = 20;

// Formes de mes verbes que je n'ai pas cochées dans l'onglet Grammaire, employées dans la
// phrase. Mesure du 2026-12-14 : la consigne les interdit, mais いく か et べんきょう する 人
// (forme du dictionnaire, non cochée) passaient. Traitées comme des mots inconnus : la phrase
// est refaite et le modèle reçoit la forme fautive.
// - Forme en -te mise à part : elle n'a pas d'interrupteur à elle (ている, てください).
// - Un point de grammaire "verbe (forme du dictionnaire) + こと" permet la forme du
//   dictionnaire devant les kana qui suivent "dictionnaire" dans son titre (ici こと).
// - Une forme qui est aussi un de mes mots non verbaux (かえる, grenouille) est ignorée.
// - Repérage par mot (espaces) : la forme seule, ou suivie d'une particule ou d'une fin de
//   phrase collée (GLUED : いくよ, わかるか, いくのが). Un autre reste n'est pas une forme :
//   いくつ, いくら commencent par いく. Un mot qui est l'un des miens (いるか, dauphin) est ignoré.
fn forbidden_forms(japanese: &str, knowledge: &Knowledge) -> Vec<String> {
    let followers: Vec<String> = knowledge
        .grammar
        .iter()
        .filter_map(|g| g.title.split_once("dictionnaire").map(|(_, after)| after))
        .flat_map(|after| {
            after
                .split(|c: char| !is_hiragana(c))
                .filter(|run| !run.is_empty())
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .collect();
    let other_words: Vec<&str> = knowledge
        .words
        .iter()
        // Type inconnu (None) : on ne sait pas si c'est un nom, il ne masque rien.
        .filter(|w| w.word_type.as_deref().is_some_and(|t| !t.ends_with("verb")))
        .flat_map(|w| std::iter::once(w.kana.trim()).chain(w.kanji.as_deref().map(str::trim)))
        .collect();
    let all_words: Vec<&str> = knowledge
        .words
        .iter()
        .flat_map(|w| std::iter::once(w.kana.trim()).chain(w.kanji.as_deref().map(str::trim)))
        .collect();
    let tokens: Vec<&str> = japanese
        .split_whitespace()
        .map(|t| t.trim_matches(|c: char| SENTENCE_ENDS.contains(&c) || c == '、' || c == ','))
        .collect();
    let mut found: Vec<String> = Vec::new();
    for form in knowledge
        .conjugations
        .iter()
        .filter(|table| table.first().is_some_and(|dico| !is_copula(&dico.kana)))
        .flatten()
        .filter(|f| f.form != VerbForm::Te && !knowledge.verb_forms.contains(&f.form))
    {
        let written = std::iter::once(form.kana.as_str()).chain(form.kanji.as_deref());
        for word in written.filter(|w| !other_words.contains(w)) {
            let used = tokens.iter().enumerate().any(|(i, token)| {
                let Some(rest) = token.strip_prefix(word) else {
                    return false;
                };
                let same = rest.is_empty() || (GLUED.contains(&rest) && !all_words.contains(token));
                let before_follower =
                    |next: &str| followers.iter().any(|f| next.starts_with(f.as_str()));
                let allowed = form.form == VerbForm::Dictionary
                    && (before_follower(rest)
                        || tokens.get(i + 1).is_some_and(|n| before_follower(n)));
                same && !allowed
            });
            if used && !found.iter().any(|f| f == word) {
                found.push(word.to_string());
            }
        }
    }
    found
}

// Particules et fins de phrase qui peuvent suivre un verbe sans espace.
const GLUED: [&str; 20] = [
    "か", "よ", "ね", "よね", "かな", "の", "のが", "のは", "のを", "のも", "が", "は", "を", "に",
    "と", "も", "から", "まで", "けど", "し",
];

// Retire たとえば ("par exemple") en tête de phrase. Mesure du 2026-12-14 : le générateur
// commençait souvent par たとえば sans rien qu'il illustre (たとえば にほんご が すき です か),
// ce qui n'est pas naturel seul, et le contrôle de sens devenait indulgent (たとえば エリサ は
// よる に おちゃ を たべます acceptée, écartée sans たとえば). Ailleurs dans la phrase, il reste.
fn without_leading_example(japanese: &str) -> String {
    let rest = ["たとえば", "例えば"]
        .iter()
        .find_map(|w| japanese.trim_start().strip_prefix(w))
        .map(|r| r.trim_start_matches(|c: char| c.is_whitespace() || c == '、' || c == ','));
    match rest {
        Some(r) if !r.trim().is_empty() => r.to_string(),
        _ => japanese.to_string(),
    }
}

// Signes de fin de phrase, japonais et latins.
const SENTENCE_ENDS: [char; 6] = ['。', '？', '?', '！', '!', '.'];

// Retire une fin de phrase parasite. Mesure du 2026-12-14 (15 phrases, 3 touchées) :
// "あります か。ぬ.", "いますか。さま？", "いますか。?". Après un signe de fin, un morceau de
// moins de 3 caractères (espaces ignorés) n'est pas une phrase : il est coupé, et la phrase
// garde son premier signe de fin. Une vraie deuxième phrase (いいえ。, エリサ です。) reste.
fn without_junk_ending(japanese: &str) -> String {
    let mut text = japanese.trim().to_string();
    loop {
        let body = text.trim_end_matches(|c: char| SENTENCE_ENDS.contains(&c) || c.is_whitespace());
        // Signes de fin collés ("か。?") : seul le premier est gardé.
        let ends: Vec<char> = text[body.len()..]
            .chars()
            .filter(|c| SENTENCE_ENDS.contains(c))
            .collect();
        if ends.len() > 1 {
            text = format!("{body}{}", ends[0]);
            continue;
        }
        // Dernier signe de fin avant le dernier morceau.
        let Some(cut) = body.rfind(SENTENCE_ENDS) else {
            return text;
        };
        let tail = &body[cut..];
        let tail_len = tail.chars().skip(1).filter(|c| !c.is_whitespace()).count();
        if tail_len >= 3 {
            return text;
        }
        text = body[..cut + tail.chars().next().map_or(0, char::len_utf8)].to_string();
    }
}

// Phrase emballée : le modèle est parti en boucle (cas réel du 2026-12-09 : "うえに の うえ
// です。" répété des dizaines de fois). Deux signes : une même phrase revient (espaces
// ignorés), ou plus de MAX_WORDS mots (séparés par des espaces, comme dans les phrases
// générées). Le contrôle de sens l'avait jugée "ok" : il faut ce filtre en amont.
fn is_runaway(japanese: &str) -> bool {
    if japanese.split_whitespace().count() > MAX_WORDS {
        return true;
    }
    let mut seen = std::collections::HashSet::new();
    japanese
        .split(['。', '？', '！', '?', '!', '\n'])
        .map(|s| s.chars().filter(|c| !c.is_whitespace()).collect::<String>())
        .filter(|s| !s.is_empty())
        // insert renvoie false si la phrase était déjà là : c'est une répétition.
        .any(|s| !seen.insert(s))
}

async fn generate_japanese(
    ollama: &Ollama,
    model: &str,
    knowledge: &Knowledge,
    previous: &[String],
) -> Result<(String, Vec<String>), AppError> {
    // D74 B : l'IA ne reçoit qu'une sélection de mes mots ; le garde-fou garde `knowledge`.
    let sample = prompt_sample(knowledge);
    let system = generation_system_prompt(&sample);
    let mut rejected: Vec<String> = Vec::new();
    let mut flaw: Option<(String, Flaw)> = None;
    // (phrase, mots inconnus, défaut)
    let mut best: Option<(String, Vec<String>, Option<Flaw>)> = None;

    for _ in 0..MAX_ATTEMPTS {
        let user = generation_user_prompt(
            &sample,
            previous,
            &rejected,
            flaw.as_ref().map(|(s, f)| (s.as_str(), *f)),
        );
        let result: Result<GeneratedSentence, AppError> = ollama
            .chat_json(ChatRequest {
                model,
                system: &system,
                turns: &[ChatTurn::user(user)],
                schema: generation_schema(),
                temperature: 0.8, // de la variété d'une phrase à l'autre
            })
            .await;
        // JSON illisible : on retente (essai suivant) au lieu d'échouer tout de suite.
        let sentence = match result {
            Err(AppError::InvalidAiResponse) => continue,
            other => other?,
        };
        let japanese = without_leading_example(&without_junk_ending(&sentence.japanese));
        let mut unknown = unknown_words(&sentence.japanese, &sentence.words, knowledge);
        for form in forbidden_forms(&japanese, knowledge) {
            if !unknown.contains(&form) {
                unknown.push(form);
            }
        }
        // Phrase emballée : écartée sans contrôle de sens, jamais gardée comme "meilleur essai",
        // et pas recopiée dans la demande suivante (elle pousserait le modèle à reboucler).
        if is_runaway(&japanese) {
            log::warn!("Phrase emballée écartée : {}", truncate(&japanese, 120));
            flaw = None;
            continue;
        }
        // Répétition exacte (espaces, ponctuation et kanji / kana mis à part) : la consigne
        // "ne reprends pas" ne suffit pas (mesuré). Une phrase déjà acceptée n'est pas revérifiée.
        let normalized = normalize_japanese(&japanese, knowledge);
        let found = if previous
            .iter()
            .any(|p| normalize_japanese(p, knowledge) == normalized)
        {
            Some(Flaw::Repeated)
        } else if has_foreign_text(&japanese)
            || verb_then_desu(&japanese, knowledge)
            || grammar_slip(&japanese, knowledge)
            || !is_sensible(ollama, model, &japanese).await?
        {
            Some(Flaw::Absurd)
        } else {
            None
        };
        if unknown.is_empty() && found.is_none() {
            return Ok((japanese, unknown));
        }
        log::info!("Phrase rejetée (mots inconnus : {unknown:?}, défaut : {found:?}) : {japanese}");
        // Ordre de préférence : sans défaut < répétée < absurde, puis le moins d'intrus.
        let is_better = best
            .as_ref()
            .is_none_or(|b| (found, unknown.len()) < (b.2, b.1.len()));
        flaw = found.map(|f| (japanese.clone(), f));
        if is_better {
            best = Some((japanese, unknown.clone(), found));
        }
        rejected = unknown;
    }
    best.map(|(japanese, unknown, _)| (japanese, unknown))
        .ok_or(AppError::InvalidAiResponse)
}

// Réponse brute de l'IA : `words` (mots de sa correction) sert seulement au contrôle.
#[derive(serde::Deserialize)]
struct RawCorrection {
    verdict: Verdict,
    correction: String,
    explanation: String,
    words: Vec<String>,
}

// Mots de la correction japonaise absents de ma base, hors mots déjà présents dans la
// référence ou dans ma réponse (ceux-là ne sont pas inventés par le correcteur).
fn invented_words(
    raw: &RawCorrection,
    exercise: &TranslationExercise,
    answer: &str,
    knowledge: &Knowledge,
) -> Vec<String> {
    unknown_words(&raw.correction, &raw.words, knowledge)
        .into_iter()
        .filter(|w| !exercise.japanese.contains(w.as_str()) && !answer.contains(w.as_str()))
        .collect()
}

// Vrai si la phrase japonaise précise un nombre (chiffre, たち, compteur courant) : le
// singulier et le pluriel français ne sont alors plus interchangeables.
fn japanese_states_number(japanese: &str) -> bool {
    const MARKERS: [&str; 7] = [
        "たち",
        "達",
        "ひとつ",
        "ふたつ",
        "ひとり",
        "ふたり",
        "みっつ",
    ];
    japanese.chars().any(|c| {
        c.is_ascii_digit() || ('０'..='９').contains(&c) || "一二三四五六七八九十百千".contains(c)
    }) || MARKERS.iter().any(|m| japanese.contains(m))
}

// Forme d'une phrase française sans le nombre ni l'article, pour comparer deux traductions
// qui ne diffèrent que par là ("Ce sont les chats." / "C'est le chat."). Volontairement
// grossière : elle ne sert qu'à transformer un verdict en "correct", jamais l'inverse ;
// une comparaison ratée laisse simplement le verdict de l'IA.
fn without_number(french: &str) -> String {
    // \u{2019} : apostrophe typographique, que le clavier peut produire.
    let lower = french.to_lowercase().replace(['\u{2019}', '\''], "' ");
    let mut words: Vec<String> = Vec::new();
    for raw in lower.split(|c: char| c.is_whitespace() || ".,;:!?\"()".contains(c)) {
        let word = match raw {
            "" => continue,
            "le" | "la" | "les" | "l'" | "un" | "une" | "des" => "(article)".to_string(),
            "sont" => "est".to_string(),
            // Pluriel régulier : -s / -x final retiré (mots de plus de 3 lettres).
            w if w.chars().count() > 3 && (w.ends_with('s') || w.ends_with('x')) => {
                w[..w.len() - 1].to_string()
            }
            w => w.to_string(),
        };
        words.push(word);
    }
    // "ce sont" et "est-ce" (question) => "c' est" (forme de "c'est", apostrophe séparée).
    words
        .join(" ")
        .replace("ce est", "c' est")
        .replace("est-ce", "c' est")
}

// Correction de l'IA, puis garde-fous du code (testés ensemble par les essais réels).
async fn correct_with(
    ollama: &Ollama,
    model: &str,
    exercise: &TranslationExercise,
    answer: &str,
    knowledge: &Knowledge,
) -> Result<Correction, AppError> {
    let mut correction = ask_correction(ollama, model, exercise, answer, knowledge).await?;

    // Garde-fou : l'IA juge parfois fausse une réponse identique à sa propre correction
    // (espaces, ponctuation ou kanji / kana mis à part). Le code la remet à "correct".
    if exercise.direction == TranslationDirection::FrJp
        && correction.verdict != Verdict::Correct
        && normalize_japanese(answer, knowledge)
            == normalize_japanese(&correction.correction, knowledge)
    {
        log::info!("Verdict corrigé en 'correct' (réponse identique) : {answer}");
        correction.verdict = Verdict::Correct;
        correction.explanation =
            "Ta traduction est correcte (elle correspond à la correction proposée).".into();
    }

    // Garde-fou des choix libres (vers le japonais) : mot de famille que le français ne
    // départage pas, négation polie équivalente, は à la place de が ou を en négation.
    // Voir family_words.rs.
    if exercise.direction == TranslationDirection::FrJp
        && correction.verdict != Verdict::Correct
        && let Some(choices) = free_choices(answer, &exercise.japanese, &exercise.french, knowledge)
    {
        log::info!("Verdict corrigé en 'correct' (choix libres {choices:?}) : {answer}");
        let mut reasons = Vec::new();
        if choices.family {
            reasons.push(
                "la phrase française ne précisait pas l'âge (grand ou petit) ou à qui est la \
                 personne, ton mot de famille est donc juste aussi",
            );
        }
        if choices.negative {
            reasons.push(
                "〜ないです et 〜ありません sont deux négations polies correctes (〜ないです est \
                 la plus courante à l'oral)",
            );
        }
        if choices.wa {
            reasons.push(
                "dans une phrase négative, は à la place de が ou de を est juste (は de \
                 contraste) et souvent plus naturel",
            );
        }
        correction.verdict = Verdict::Correct;
        correction.correction = answer.to_string();
        correction.explanation = if reasons.is_empty() {
            "Ta traduction est correcte : elle correspond à la phrase de référence.".into()
        } else {
            format!("Ta traduction est correcte : {}.", reasons.join(" ; "))
        };
    }

    // Garde-fou du pluriel (vers le français) : réponse identique à la référence au nombre et
    // à l'article près, alors que le japonais ne précise pas le nombre.
    // Mesure du 2026-11-25 : malgré les consignes, 2 pluriels justes sur 5 restaient refusés.
    // Comparaison avec la référence SEULEMENT : la correction de l'IA recopie parfois une
    // réponse fausse ("les voitures de Jonathan" pour マエル の くるま), qui serait validée.
    if exercise.direction == TranslationDirection::JpFr
        && correction.verdict != Verdict::Correct
        && !japanese_states_number(&exercise.japanese)
        && without_number(answer) == without_number(&exercise.french)
    {
        log::info!("Verdict corrigé en 'correct' (nombre ou article seulement) : {answer}");
        correction.verdict = Verdict::Correct;
        correction.correction = answer.to_string();
        correction.explanation = "Ta traduction est correcte : le japonais ne précise pas \
            le nombre, le singulier et le pluriel (avec leur article) sont tous deux justes."
            .into();
    }

    // Mots en rouge (D106), une fois le verdict et la correction définitifs. Rien en rouge
    // quand c'est correct : la correction peut alors différer sans être une erreur.
    // Des deux côtés : mots manquants ou faux dans la correction, mots en trop dans ma réponse.
    let fixed = &correction.correction;
    (correction.parts, correction.answer_parts) = match (correction.verdict, exercise.direction) {
        (Verdict::Correct, _) => (unmarked(fixed), unmarked(answer)),
        (_, TranslationDirection::FrJp) => (
            mark_japanese(answer, fixed, knowledge),
            mark_japanese_answer(answer, fixed, knowledge),
        ),
        (_, TranslationDirection::JpFr) => (
            mark_french(answer, fixed),
            mark_french_answer(answer, fixed),
        ),
    };
    Ok(correction)
}

async fn ask_correction(
    ollama: &Ollama,
    model: &str,
    exercise: &TranslationExercise,
    answer: &str,
    knowledge: &Knowledge,
) -> Result<Correction, AppError> {
    let mut user = correction_user_prompt(exercise, answer);
    let mut last: Option<RawCorrection> = None;
    // Deux essais : le second rappelle les mots interdits utilisés par le premier.
    for _ in 0..2 {
        let raw: RawCorrection = ollama
            .chat_json(ChatRequest {
                model,
                system: &correction_system_prompt(exercise),
                turns: &[ChatTurn::user(user.clone())],
                schema: correction_schema(),
                temperature: 0.2, // correction : on veut de la constance
            })
            .await?;
        // Vers le français : pas de mots japonais à contrôler.
        let invented = match exercise.direction {
            TranslationDirection::FrJp => invented_words(&raw, exercise, answer, knowledge),
            TranslationDirection::JpFr => Vec::new(),
        };
        if invented.is_empty() {
            return Ok(Correction {
                verdict: raw.verdict,
                correction: raw.correction,
                explanation: raw.explanation,
                parts: Vec::new(), // rempli par correct_with
                answer_parts: Vec::new(),
            });
        }
        log::info!(
            "Correction rejetée (mots hors base : {invented:?}) : {}",
            raw.correction
        );
        user.push_str(&format!(
            "\nTa correction précédente utilisait des mots hors de ses connaissances ({}) : \
             corrige uniquement avec les mots de la référence et de sa traduction.",
            invented.join(", ")
        ));
        last = Some(raw);
    }
    // Toujours des mots inventés : la phrase de référence sert de correction.
    let raw = last.ok_or(AppError::InvalidAiResponse)?;
    Ok(Correction {
        verdict: raw.verdict,
        correction: exercise.japanese.clone(),
        explanation: format!(
            "{} (Correction remplacée par la phrase de référence : la correction de l'IA \
             utilisait des mots hors de ta base.)",
            raw.explanation
        ),
        parts: Vec::new(), // rempli par correct_with
        answer_parts: Vec::new(),
    })
}

// --- Commandes Tauri ---

// JS : invoke("generate_translation", { lessonIds: [1, 2], direction: "fr_jp", previous: [...] }).
// lessonIds vide ou absent = toutes les leçons.
#[tauri::command]
pub(crate) async fn generate_translation(
    pool: State<'_, SqlitePool>,
    ollama: State<'_, Ollama>,
    lesson_ids: Option<Vec<i64>>,
    direction: TranslationDirection,
    previous: Option<Vec<String>>,
) -> Result<TranslationExercise, AppError> {
    let knowledge = items::find_knowledge(pool.inner(), &lesson_ids.unwrap_or_default()).await?;
    if knowledge.words.is_empty() {
        return Err(AppError::Validation(
            "Aucun mot de vocabulaire actif dans ces leçons.",
        ));
    }
    let settings = settings::load(pool.inner()).await?;
    let models = Models {
        model: &settings.ollama_model,
        translator: &settings.translation_model,
    };

    // Seules les phrases les plus récentes sont transmises (consignes plus courtes).
    let mut previous = previous.unwrap_or_default();
    let skip = previous.len().saturating_sub(MAX_PREVIOUS);
    previous.drain(..skip);

    generate_checked(ollama.inner(), &models, &knowledge, direction, &previous).await
}

#[tauri::command]
pub(crate) async fn correct_translation(
    pool: State<'_, SqlitePool>,
    ollama: State<'_, Ollama>,
    exercise: TranslationExercise,
    answer: String,
) -> Result<Correction, AppError> {
    if answer.trim().is_empty() {
        return Err(AppError::Validation(
            "Écris ta traduction avant de la faire corriger.",
        ));
    }
    let model = settings::load(pool.inner()).await?.ollama_model;
    let knowledge = items::find_knowledge(pool.inner(), &[]).await?; // toute ma base
    let answer = answer.trim();
    let correction = correct_with(ollama.inner(), &model, &exercise, answer, &knowledge).await?;

    // Vers le japonais seulement (D109 A) : utiliser un mot, c'est le produire.
    if exercise.direction == TranslationDirection::FrJp {
        let notes = word_notes(
            &correction.parts,
            correction.verdict == Verdict::Correct,
            &correction.correction,
            &exercise.japanese,
            &knowledge,
        );
        let context = UsageContext {
            french: &exercise.french,
            answer,
            correction: &correction.correction,
            verdict: correction.verdict.as_str(),
        };
        record_usage(pool.inner(), &notes, &context, chrono::Utc::now()).await?;
    }
    Ok(correction)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::items::{KnownGrammar, KnownWord};

    fn word(kana: &str, kanji: Option<&str>, meaning: &str) -> KnownWord {
        KnownWord {
            kana: kana.into(),
            kanji: kanji.map(String::from),
            meanings: vec![meaning.into()],
            word_type: None,
        }
    }

    fn knowledge() -> Knowledge {
        Knowledge {
            words: vec![
                word("わたし", Some("私"), "je"),
                word("たべる", Some("食べる"), "manger"),
                word("りんご", None, "pomme"),
                word("がっこう", None, "école"),
                word("いく", None, "aller"),
            ],
            grammar: vec![KnownGrammar {
                title: "は".into(),
                explanation: "particule du thème".into(),
            }],
            focus: vec![word("りんご", None, "pomme")],
            ..Knowledge::default()
        }
    }

    fn sentence(japanese: &str, words: &[&str]) -> GeneratedSentence {
        GeneratedSentence {
            japanese: japanese.into(),
            words: words.iter().map(|w| w.to_string()).collect(),
        }
    }

    #[test]
    fn phrase_entierement_connue() {
        let s = sentence(
            "私 は りんご を 食べます",
            &["わたし", "りんご", "たべる", "です"],
        );
        assert!(unknown_words(&s.japanese, &s.words, &knowledge()).is_empty());
    }

    #[test]
    fn mot_et_kanji_inconnus_signales_une_seule_fois() {
        let s = sentence(
            "私 は 水 を のみます 水",
            &["わたし", "みず", "のむ", "のむ"],
        );
        assert_eq!(
            unknown_words(&s.japanese, &s.words, &knowledge()),
            ["みず", "のむ", "水"]
        );
    }

    #[test]
    fn consignes_contiennent_vocabulaire_kanji_et_regle_d_espaces() {
        let prompt = generation_system_prompt(&knowledge());
        assert!(prompt.contains("- たべる (食べる) : manger"));
        assert!(prompt.contains("UNIQUEMENT parmi : 私食"));
        assert!(prompt.contains("わたし は がっこう に いきます"));
        let no_kanji = Knowledge {
            words: vec![word("いく", None, "aller")],
            ..Knowledge::default()
        };
        assert!(generation_system_prompt(&no_kanji).contains("N'utilise AUCUN kanji."));
    }

    #[test]
    fn pluriel_et_article_ignores_mais_pas_le_reste() {
        let same = |a: &str, b: &str| without_number(a) == without_number(b);
        assert!(same(
            "Ce sont les voitures de Maëlle.",
            "C'est la voiture de Maëlle."
        ));
        assert!(same(
            "Ce sont des hôtels de Tokyo ?",
            "C'est un hôtel de Tokyo ?"
        ));
        assert!(same("Les chats de Jonathan", "le chat de Jonathan"));
        assert!(same(
            "Ce sont des hôtels de Tokyo ?",
            "Est-ce un hôtel de Tokyo ?"
        ));
        // Autre mot, article manquant, autre personne : différents.
        assert!(!same(
            "Ce sont les chats de Maëlle.",
            "C'est la voiture de Maëlle."
        ));
        assert!(!same("Mon pays est France.", "Mon pays est la France."));
        assert!(!same(
            "C'est la voiture de Jonathan.",
            "C'est la voiture de Maëlle."
        ));
    }

    #[test]
    fn nombre_precise_en_japonais() {
        assert!(!japanese_states_number("マエル の くるま です"));
        assert!(japanese_states_number("ともだち たち です"));
        assert!(japanese_states_number("ねこ が 2 ひき います"));
        assert!(japanese_states_number("ねこ が 三 びき います"));
    }

    #[test]
    fn consignes_de_correction_sur_le_pluriel() {
        let exercise = |direction| TranslationExercise {
            direction,
            japanese: "マエル の くるま です".into(),
            french: "C'est la voiture de Maëlle.".into(),
            unknown_words: vec![],
        };
        let to_french = exercise(TranslationDirection::JpFr);
        assert!(correction_system_prompt(&to_french).contains("le singulier ET le pluriel"));
        assert!(
            correction_user_prompt(&to_french, "x").contains("l'autre choix est tout aussi juste")
        );
        let to_japanese = exercise(TranslationDirection::FrJp);
        assert!(correction_system_prompt(&to_japanese).contains(NO_PLURAL_IN_JAPANESE));
        assert!(!correction_system_prompt(&to_japanese).contains("le singulier ET le pluriel"));
    }

    #[test]
    fn consigne_de_correction_accepte_wa_en_negation() {
        let exercise = |direction| TranslationExercise {
            direction,
            japanese: "きょうし は ほかの もの は すき じゃ ない です".into(),
            french: "L'enseignant n'aime pas les autres choses.".into(),
            unknown_words: vec![],
        };
        // Vers le japonais : l'élève écrit le japonais, la règle s'applique.
        let to_japanese = correction_system_prompt(&exercise(TranslationDirection::FrJp));
        assert!(to_japanese.contains(WA_IN_NEGATION));
        // Vers le français : aucune particule de l'élève à juger.
        let to_french = correction_system_prompt(&exercise(TranslationDirection::JpFr));
        assert!(!to_french.contains(WA_IN_NEGATION));
    }

    #[test]
    fn consigne_de_correction_tutoie_et_accepte_les_phrases_coupees() {
        let exercise = |direction| TranslationExercise {
            direction,
            japanese: "こども は にく を たべる し おとこのこ が います".into(),
            french: "Les enfants mangent de la viande, et il y a un garçon.".into(),
            unknown_words: vec![],
        };
        let to_japanese = correction_system_prompt(&exercise(TranslationDirection::FrJp));
        assert!(to_japanese.contains(SPLIT_SENTENCES));
        assert!(to_japanese.contains(TUTOIEMENT));
        // Vers le français : pas de japonais de l'élève à découper, mais le tutoiement reste.
        let to_french = correction_system_prompt(&exercise(TranslationDirection::JpFr));
        assert!(!to_french.contains(SPLIT_SENTENCES));
        assert!(to_french.contains(TUTOIEMENT));
    }

    #[test]
    fn formes_de_phrase_selon_les_connaissances() {
        // Que des noms : ni lieu, ni moment, ni négation (ils faisaient inventer des mots).
        let nouns = Knowledge {
            words: vec![word("ねこ", None, "chat"), word("です", None, "être")],
            ..Knowledge::default()
        };
        assert!(!can_use(Needs::Verb, &nouns));
        assert!(!can_use(Needs::Negation, &nouns));
        // です rangé en verbe irrégulier (D55) : son tableau ne fait pas une phrase verbale.
        let copula = Knowledge {
            conjugations: vec![
                crate::conjugation::conjugate(
                    "です",
                    None,
                    crate::conjugation::VerbType::Irregular,
                )
                .unwrap(),
            ],
            ..nouns
        };
        assert!(!can_use(Needs::Verb, &copula));
        assert!(can_use(Needs::Verb, &knowledge())); // たべる : manger
        assert!(looks_like_verb("のむ", "boire; avaler"));
        assert!(!looks_like_verb("とうきょう", "Tokyo"));
        assert!(!looks_like_verb("いす", "chaise"));
    }

    #[test]
    fn consigne_de_generation_et_retour_sur_un_defaut() {
        assert!(generation_system_prompt(&knowledge()).contains("idea : D'ABORD"));
        let user = generation_user_prompt(
            &knowledge(),
            &[],
            &[],
            Some(("にほん は ドイツご です", Flaw::Absurd)),
        );
        assert!(user.contains("(にほん は ドイツご です) était absurde"));
        let user = generation_user_prompt(&knowledge(), &[], &[], Some(("x", Flaw::Repeated)));
        assert!(user.contains("avait déjà été proposée"));
        // Ordre de préférence des essais : sans défaut, puis répétée, puis absurde.
        assert!(None < Some(Flaw::Repeated) && Some(Flaw::Repeated) < Some(Flaw::Absurd));
    }

    #[test]
    fn troncature_par_caracteres_et_non_par_octets() {
        assert_eq!(truncate("たべる", 2), "たべ...");
        assert_eq!(truncate("たべる", 3), "たべる");
    }

    // Modèles des essais réels : le modèle testé + le traducteur par défaut.
    fn test_models(model: &str) -> Models<'_> {
        Models {
            model,
            translator: "translategemma:4b",
        }
    }

    // Vocabulaire réaliste de débutante, pour juger le niveau des phrases.
    fn realistic_knowledge() -> Knowledge {
        let words = [
            ("わたし", Some("私"), "je"),
            ("ともだち", None, "ami"),
            ("せんせい", Some("先生"), "professeur"),
            ("がっこう", Some("学校"), "école"),
            ("うち", None, "maison"),
            ("えき", Some("駅"), "gare"),
            ("みず", Some("水"), "eau"),
            ("おちゃ", None, "thé"),
            ("パン", None, "pain"),
            ("すし", None, "sushi"),
            ("ほん", Some("本"), "livre"),
            ("えいが", None, "film"),
            ("たべる", Some("食べる"), "manger"),
            ("のむ", Some("飲む"), "boire"),
            ("いく", Some("行く"), "aller"),
            ("くる", Some("来る"), "venir"),
            ("みる", Some("見る"), "regarder"),
            ("よむ", Some("読む"), "lire"),
            ("おいしい", None, "bon, délicieux"),
            ("おおきい", None, "grand"),
            ("きょう", None, "aujourd'hui"),
            ("あした", None, "demain"),
            ("いっしょに", None, "ensemble"),
            ("よく", None, "souvent"),
        ];
        let grammar = [
            ("は", "thème de la phrase"),
            ("を", "complément d'objet direct"),
            ("に / へ", "destination (avec いく, くる)"),
            ("で", "lieu de l'action"),
            ("か", "particule interrogative en fin de phrase"),
            ("〜ません", "négation polie du verbe"),
            ("〜ませんか", "invitation : voulez-vous ... ?"),
        ];
        Knowledge {
            words: words.iter().map(|(k, j, m)| word(k, *j, m)).collect(),
            grammar: grammar
                .iter()
                .map(|(t, e)| KnownGrammar {
                    title: t.to_string(),
                    explanation: e.to_string(),
                })
                .collect(),
            focus: vec![
                word("えいが", None, "film"),
                word("いっしょに", None, "ensemble"),
            ],
            ..Knowledge::default()
        }
    }

    // cargo test -- --ignored essai_reel_niveau --nocapture
    #[test]
    #[ignore]
    fn essai_reel_niveau() {
        tauri::async_runtime::block_on(async {
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            let mut previous = Vec::new();
            for _ in 0..5 {
                let e = generate_with(
                    &ollama,
                    &test_models(model),
                    &realistic_knowledge(),
                    TranslationDirection::FrJp,
                    &previous,
                )
                .await
                .unwrap();
                println!(
                    "PHRASE {} | {} | inconnus {:?}",
                    e.japanese, e.french, e.unknown_words
                );
                previous.push(e.japanese);
            }
            let exercise = TranslationExercise {
                direction: TranslationDirection::FrJp,
                japanese: "あした ともだち と えいが を 見ます".into(),
                french: "Demain, je regarde un film avec un ami.".into(),
                unknown_words: vec![],
            };
            for answer in [
                "あした ともだち と えいが を みます",
                "あした ともだち と えいが に みます",
                "わたし は きょう えいが を みます",
            ] {
                let c = correct_with(&ollama, model, &exercise, answer, &knowledge())
                    .await
                    .unwrap();
                println!("CORRECTION {answer} => {c:?}");
            }
        });
    }

    #[test]
    fn texte_etranger_rejete() {
        assert!(!has_foreign_text("ホラー は きらい です。"));
        assert!(has_foreign_text("デパート に いきます。 (Note: simple)"));
        assert!(has_foreign_text("うえ です。/ みち です。"));
    }

    #[test]
    fn nombre_ajoute_par_la_traduction() {
        // Cas réel du 2026-12-11.
        assert!(french_adds_number(
            "Il y a deux chiens et deux arbres dans le jardin.",
            "にわ に いぬ と き が あります。"
        ));
        // Nombre présent des deux côtés : accepté.
        assert!(!french_adds_number(
            "Il y a deux arbres dans le jardin.",
            "にわ に き が ふたつ あります。"
        ));
        assert!(!french_adds_number(
            "Il y a quatre personnes.",
            "よにん います。"
        ));
        // "un", "une" et "neuf" (nouveau) ne sont pas des nombres ici.
        assert!(!french_adds_number(
            "Il y a un chien et une voiture neuve.",
            "いぬ と あたらしい くるま が あります。"
        ));
    }

    #[test]
    fn forme_compter_selon_la_grammaire() {
        let mut k = knowledge();
        k.grammar.clear();
        assert!(!can_use(Needs::Counter, &k));
        k.grammar.push(KnownGrammar {
            title: "compteur ～つ".into(),
            explanation: "ひとつ, ふたつ... pour les objets".into(),
        });
        assert!(can_use(Needs::Counter, &k));
    }

    // Règle dans la génération, pas dans le correcteur : mesure du 2026-12-11 sur 28 cas,
    // 26, 26 et 25 justes avec elle, 28 et 27 sans elle. Le contrôle de sens écarte déjà les
    // références fausses, la règle ne faisait qu'alourdir la consigne du correcteur.
    #[test]
    fn regle_iru_aru_dans_la_generation_seulement() {
        assert!(generation_system_prompt(&knowledge()).contains(IRU_ARU));
        let exercise = TranslationExercise {
            direction: TranslationDirection::FrJp,
            japanese: "にわ に いぬ が います".into(),
            french: "Il y a un chien dans le jardin.".into(),
            unknown_words: vec![],
        };
        assert!(!correction_system_prompt(&exercise).contains(IRU_ARU));
    }

    // Contrôle de sens sur des phrases justes, fausses (いる / ある) et absurdes (Ollama requis).
    // Phrases réelles du 2026-12-11. cargo test -- --ignored essai_reel_sens --nocapture
    #[test]
    #[ignore]
    fn essai_reel_sens() {
        tauri::async_runtime::block_on(async {
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            let cases = [
                ("にわ に いぬ が います。", true),
                ("にわ に き が あります。", true),
                ("へや に こども が います。", true),
                ("にわ に いぬ と き が あります。", false),
                ("にわ に いぬ が あります。", false),
                ("へや に ほん が います。", false),
                ("エリサ は かいもの に いきます か", true),
                ("となり の ひと は あまり はなしません。", true),
                ("てら の となり に なんにん います か。", true),
                ("きょうし は あさ に あまり よみません。", true),
                ("おちゃ の ほか に なにか あります か", true),
                ("エリサ は よめます か。", true),
                (
                    "おちゃ の ほか の もの は あまり すき じゃない です。",
                    true,
                ),
                ("うみ で かい を みます。", true),
                ("わたし の くに は フランス です。", true),
                ("エリサ は かい を よめます か。", false),
                ("おちゃ が わかります か。", false),
                ("いぬ が ほん を よみます。", false),
                ("マエル は フランスご です。", false),
                // Absurdes absentes des exemples de la consigne (généralisation).
                ("みず を よみます。", false),
                ("ほん を のみます。", false),
                ("パン が わかります か。", false),
                ("つくえ が はなします。", false),
                // Justes, proches des précédentes.
                ("みず を のみます。", true),
                ("にほんご が わかります か。", true),
                ("しんぶん を よみます。", true),
                // Manger une boisson (cas réel du 2026-12-14) et variantes.
                // たとえば en tête est retiré avant ce contrôle (without_leading_example).
                ("コーヒー を たべます か。", false),
                ("エリサ は よる に おちゃ を たべます。", false),
                ("よる に おちゃ を たべます。", false),
                ("おちゃ を たべます。", false),
                ("みず を たべます。", false),
                ("にく を のみます。", false),
                ("よる に おちゃ を のみます。", true),
                ("パン を たべます か。", true),
                ("あさ に にく を たべます。", true),
                // が au lieu de を devant un verbe d'action (cas réel du 2026-12-14). Non
                // détecté : un exemple dans la consigne n'y change rien (39 / 41, 2 essais), et
                // が est juste si le nom est le sujet (ねこ が たべます).
                ("日本 で にほんご が まなびます か。", false),
                ("にく が たべます。", false),
                ("ほん が よみます。", false),
                ("日本 で にほんご を まなびます か。", true),
                ("にほんご が できます。", true),
                ("にく が すき です。", true),
            ];
            let mut right = 0;
            for (sentence, expected) in cases {
                let ok = is_sensible(&ollama, model, sentence).await.unwrap();
                println!("{sentence} => {ok} (attendu {expected})");
                right += usize::from(ok == expected);
            }
            println!("{right} / {}", cases.len());
        });
    }

    #[test]
    fn moment_ajoute_repere() {
        // Cas réel du 2026-12-14.
        assert!(french_adds_time(
            "Combien de personnes y a-t-il maintenant ?",
            "なんにん が います か？"
        ));
        assert!(french_adds_time("J'y vais demain.", "いきます"));
        assert!(french_adds_time("Il est là maintenant.", "ねこ が います"));
        // Moment présent dans le japonais, ou mot proche : rien à redire.
        assert!(!french_adds_time(
            "Qu'est-ce que tu vas faire demain ?",
            "あした なに を します か"
        ));
        assert!(!french_adds_time("Il est là aujourd'hui.", "今日 います"));
        assert!(!french_adds_time(
            "Tu es là maintenant ?",
            "いまは います か"
        ));
        assert!(!french_adds_time("Je mange du thym.", "たべます"));
    }

    #[test]
    fn envie_perdue_reperee() {
        use crate::conjugation::{VerbType, conjugate};
        let mut k = knowledge();
        k.conjugations = vec![
            conjugate("よむ", Some("読む"), VerbType::U).unwrap(),
            conjugate("いく", None, VerbType::U).unwrap(),
        ];
        // Cas réel du 2026-12-14.
        assert!(french_drops_wish(
            "Je lis un magazine le soir.",
            "よる に ざっし を よみたい です。",
            &k
        ));
        assert!(french_drops_wish("Je ne lis pas.", "読みたくない です", &k));
        // Envie traduite, ou pas de たい : rien à redire.
        for (fr, ja) in [
            (
                "Je veux lire un magazine le soir.",
                "よる に ざっし を よみたい です。",
            ),
            ("Tu aimerais aller à la mer ?", "うみ に いきたい です か"),
            ("J'ai envie d'aller à la mer.", "うみ に いきたい です"),
            (
                "Combien de personnes à la compétition ?",
                "たいかい に なんにん います か",
            ),
            ("Je lis.", "よみます"),
        ] {
            assert!(!french_drops_wish(fr, ja, &k), "{ja}");
        }
    }

    #[test]
    fn verbe_suivi_de_desu_rejete() {
        let mut k = knowledge();
        k.conjugations = vec![
            crate::conjugation::conjugate("できる", None, crate::conjugation::VerbType::Ru)
                .unwrap(),
            crate::conjugation::conjugate(
                "たべる",
                Some("食べる"),
                crate::conjugation::VerbType::Ru,
            )
            .unwrap(),
        ];
        // Cas réel du 2026-12-11.
        assert!(verb_then_desu(
            "せんせい は アラビアご が できる です か",
            &k
        ));
        assert!(verb_then_desu("にく は たべません です", &k));
        assert!(verb_then_desu("にく を 食べます です。", &k));
        // Formes justes.
        assert!(!verb_then_desu("アラビアご が できます か", &k));
        assert!(!verb_then_desu("にく は たべない です", &k));
        assert!(!verb_then_desu("たべる もの が すき です", &k));
    }

    #[test]
    fn formes_non_cochees_reperees() {
        use crate::conjugation::{VerbType, conjugate};
        let mut k = knowledge();
        k.verb_forms = vec![VerbForm::Masu, VerbForm::Masen];
        k.conjugations = vec![
            conjugate("いく", Some("行く"), VerbType::U).unwrap(),
            conjugate("する", None, VerbType::Irregular).unwrap(),
            conjugate("かえる", None, VerbType::U).unwrap(),
            conjugate("たべる", None, VerbType::Ru).unwrap(),
        ];
        k.words.push(KnownWord {
            kana: "かえる".into(),
            kanji: None,
            meanings: vec!["grenouille".into()],
            word_type: Some("noun".into()),
        });
        k.grammar.push(crate::items::KnownGrammar {
            title: "verbe (forme du dictionnaire) + こと".into(),
            explanation: String::new(),
        });
        // Mot à moi qui commence par une forme : いるか (dauphin), pas いる + か.
        let mut dolphin = k.clone();
        dolphin.conjugations = vec![conjugate("いる", None, VerbType::Ru).unwrap()];
        dolphin.words.push(KnownWord {
            kana: "いるか".into(),
            kanji: None,
            meanings: vec!["dauphin".into()],
            word_type: Some("noun".into()),
        });
        assert!(forbidden_forms("うみ に いるか が います", &dolphin).is_empty());
        // Cas réels du 2026-12-14.
        assert_eq!(
            forbidden_forms("おとうと は こうえん に はなび に いく か。", &k),
            ["いく"]
        );
        assert_eq!(
            forbidden_forms("べんきょう する 人 が います か", &k),
            ["する"]
        );
        assert_eq!(forbidden_forms("あした 行くか", &k), ["行く"]);
        assert_eq!(forbidden_forms("にく を たべない です", &k), ["たべない"]);
        // Formes collées à une particule ou à une fin de phrase.
        assert_eq!(forbidden_forms("あした こうえん に いくよ。", &k), ["いく"]);
        assert_eq!(
            forbidden_forms("にく を たべるのが すき です", &k),
            ["たべる"]
        );
        assert_eq!(forbidden_forms("おちゃ を たべたね", &k), ["たべた"]);
        // Formes cochées, forme du dictionnaire devant こと, radical + たい, homonyme : permis.
        for ok in [
            "あした いきます か",
            "にく は たべません",
            "にほんご を べんきょう する こと が すき です",
            "テニス を する ことが できます",
            "にほん に いきたい です",
            "にわ に かえる が います",
            "おちゃ を のんで ください",
            "にほんご を べんきょう することが すき です",
            "いくつ あります か",
            "いくら です か",
            "にく を たべたい です",
        ] {
            assert!(forbidden_forms(ok, &k).is_empty(), "{ok}");
        }
    }

    #[test]
    fn texte_etranger_repere() {
        // Cas réel du 2026-12-14, puis autres écritures et commentaire en anglais.
        assert!(has_foreign_text(
            "おねえさん は どんな ほん が すき です か。 ระหว่าง"
        ));
        assert!(has_foreign_text("ねこ です 고양이"));
        assert!(has_foreign_text("ねこ です кошка"));
        assert!(has_foreign_text("ねこ です (Note: cat)"));
        assert!(has_foreign_text("ねこ / いぬ です"));
        assert!(has_foreign_text(
            "ほんやさん に かいもの が ありますか。いう} ]"
        ));
        // Japonais courant : accepté.
        for ok in [
            "コーヒー を のみます か？",
            "３じ に おきます。",
            "3じ に 行きます!",
            "ひとびと、いろいろ な もの・ことば 〜 です「はい」",
        ] {
            assert!(!has_foreign_text(ok), "{ok}");
        }
    }

    #[test]
    fn tatoeba_en_tete_retire() {
        // Cas réels du 2026-12-14.
        assert_eq!(
            without_leading_example("たとえば エリサ は よる に おちゃ を たべます。"),
            "エリサ は よる に おちゃ を たべます。"
        );
        assert_eq!(
            without_leading_example("たとえば、かんじを まなびます。"),
            "かんじを まなびます。"
        );
        assert_eq!(
            without_leading_example("例えば にほんご が すき です か"),
            "にほんご が すき です か"
        );
        // Ailleurs dans la phrase, ou seul : inchangé.
        for same in [
            "エリサ は たとえば にほんご が わかります か",
            "たとえば",
            "にわ に いぬ が います",
        ] {
            assert_eq!(without_leading_example(same), same);
        }
    }

    #[test]
    fn fin_de_phrase_parasite_retiree() {
        // Cas réels du 2026-12-14.
        assert_eq!(
            without_junk_ending("うみ の となり に はなび が あります か。ぬ."),
            "うみ の となり に はなび が あります か。"
        );
        assert_eq!(
            without_junk_ending("ほんやさん に こども が いますか。さま？"),
            "ほんやさん に こども が いますか。"
        );
        assert_eq!(
            without_junk_ending("ほんやさん に おとこのこ が いますか。?"),
            "ほんやさん に おとこのこ が いますか。"
        );
        // Phrases justes : inchangées.
        for ok in [
            "にわ に いぬ が います。",
            "にわ に いぬ が います",
            "いぬ が います か？",
            "いいえ。にわ に ねこ が います。",
            "エリサ は きょうし です。マエル は がくせい です。",
        ] {
            assert_eq!(without_junk_ending(ok), ok);
        }
    }

    #[test]
    fn fautes_de_forme_rejetees() {
        let mut k = knowledge();
        k.words.push(KnownWord {
            kana: "あお".into(),
            kanji: Some("青".into()),
            meanings: vec!["bleu (la couleur)".into()],
            word_type: Some("noun".into()),
        });
        k.words.push(KnownWord {
            kana: "すき".into(),
            kanji: Some("好き".into()),
            meanings: vec!["aimer".into()],
            word_type: Some("na_adjective".into()),
        });
        // Cas réels du 2026-12-11.
        assert!(grammar_slip("どんな びじゅつかん が すきですか か？", &k));
        assert!(grammar_slip(
            "この ほん に あお な もの が あまり ありません。",
            &k
        ));
        assert!(grammar_slip("あおな もの です", &k));
        assert!(grammar_slip("たいかい で なん が すき です か。", &k));
        assert!(grammar_slip(
            "ほんやさん に うみ が きらい な にん は います か",
            &k
        ));
        // Formes justes.
        assert!(!grammar_slip("どんな びじゅつかん が すきですか？", &k));
        assert!(!grammar_slip("たいかい で なに が すき です か", &k));
        assert!(!grammar_slip("なん です か", &k));
        assert!(!grammar_slip("さん にん います", &k));
        assert!(!grammar_slip("なん にん います か", &k));
        assert!(!grammar_slip("3 にん います", &k));
        assert!(!grammar_slip("あお の もの が すき な ひと です", &k));
        assert!(!grammar_slip("すきな もの は なん です か", &k));
    }

    #[test]
    fn phrase_emballee_rejetee() {
        // Cas réel du 2026-12-09 (début).
        assert!(is_runaway(
            "ほか は ぜんぜん わかりません。うえに き も ありません。うえに の うえ です。\
             うえに の うえ です。うえに の うえ です。"
        ));
        // Plus de 20 mots, sans répétition.
        assert!(is_runaway(
            &(1..=21)
                .map(|i| format!("m{i}"))
                .collect::<Vec<_>>()
                .join(" ")
        ));
        // Phrases normales, y compris deux phrases distinctes : acceptées.
        assert!(!is_runaway("しょっぱい たべもの は きらい です。"));
        assert!(!is_runaway(
            "いいえ、ちがいます。わたし は フランスじん です。"
        ));
        assert!(!is_runaway("にほん の ほん は おもしろい です か？"));
    }

    // Diagnostic sur une COPIE de la vraie base (ouverte en lecture seule) :
    // KOUGAKUSHIN_DB=chemin/copie.db KOUGAKUSHIN_N=10 cargo test -- --ignored essai_reel_base --nocapture
    #[test]
    #[ignore]
    fn essai_reel_base() {
        tauri::async_runtime::block_on(async {
            let path = std::env::var("KOUGAKUSHIN_DB").unwrap();
            let count: usize = std::env::var("KOUGAKUSHIN_N")
                .ok()
                .and_then(|n| n.parse().ok())
                .unwrap_or(10);
            let pool = sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect(&format!("sqlite://{path}?mode=ro"))
                .await
                .unwrap();
            let knowledge = items::find_knowledge(&pool, &[]).await.unwrap();
            println!(
                "{} mots, {} points de grammaire",
                knowledge.words.len(),
                knowledge.grammar.len()
            );
            // D74 B : taille des consignes avec toute la base et avec la sélection envoyée.
            let sample = prompt_sample(&knowledge);
            println!(
                "consignes : {} caractères avec toute la base, {} avec la sélection ({} mots)",
                generation_system_prompt(&knowledge).chars().count(),
                generation_system_prompt(&sample).chars().count(),
                sample.words.len()
            );
            if std::env::var("KOUGAKUSHIN_SHOW").is_ok() {
                println!("{}", knowledge_rules(&sample));
            }
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            let mut previous: Vec<String> = Vec::new();
            for i in 0..count {
                // Relue à chaque phrase, comme l'application : les mots prioritaires changent.
                let knowledge = items::find_knowledge(&pool, &[]).await.unwrap();
                let focus: Vec<&str> = knowledge.focus.iter().map(|w| w.kana.as_str()).collect();
                println!("#{i} PRIORITAIRES {focus:?}");
                // Même chemin que l'appli (commande generate_translation) : génération,
                // traduction complète (glossaire, tutoiement...) et refaite si nombre inventé.
                // Avant le 2026-12-14, l'essai traduisait sans to_french : ses "vous" ne
                // venaient pas de l'appli.
                let models = Models {
                    model,
                    translator: "translategemma:4b",
                };
                let exercise = generate_checked(
                    &ollama,
                    &models,
                    &knowledge,
                    TranslationDirection::JpFr,
                    &previous,
                )
                .await
                .unwrap();
                let (japanese, french, unknown) =
                    (exercise.japanese, exercise.french, exercise.unknown_words);
                println!("#{i} JP  {japanese}\n    FR  {french}\n    INC {unknown:?}");
                previous.push(japanese);
                if previous.len() > MAX_PREVIOUS {
                    previous.remove(0);
                }
            }
        });
    }

    // Corrections de réponses justes, presque justes et fausses, dans les deux sens, avec la
    // vraie base (copie, lecture seule). Verdict attendu entre crochets.
    // KOUGAKUSHIN_DB=chemin/copie.db cargo test -- --ignored essai_reel_corrections --nocapture
    #[test]
    #[ignore]
    fn essai_reel_corrections() {
        tauri::async_runtime::block_on(async {
            let path = std::env::var("KOUGAKUSHIN_DB").unwrap();
            let pool = sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect(&format!("sqlite://{path}?mode=ro"))
                .await
                .unwrap();
            let knowledge = items::find_knowledge(&pool, &[]).await.unwrap();
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            // (sens, japonais, français, [(réponse, verdict attendu)])
            type Case<'a> = (
                TranslationDirection,
                &'a str,
                &'a str,
                &'a [(&'a str, &'a str)],
            );
            let cases: [Case; 12] = [
                (
                    TranslationDirection::JpFr,
                    "わたし の くに は フランス です",
                    "Mon pays est la France.",
                    &[
                        ("Mon pays, c'est la France.", "correct"),
                        ("Mon pays est France.", "almost"),
                        ("Je suis en France.", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::JpFr,
                    "ジョナタン の ねこ です",
                    "C'est le chat de Jonathan.",
                    &[
                        ("C'est le chat de Jonathan", "correct"),
                        ("Ce sont les chats de Jonathan.", "correct"),
                        ("C'est le chien de Jonathan.", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::JpFr,
                    "マエル の くるま です",
                    "C'est la voiture de Maëlle.",
                    &[
                        ("Ce sont les voitures de Maëlle.", "correct"),
                        ("Ce sont les voitures de Jonathan.", "wrong"),
                        ("Ce sont les chats de Maëlle.", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::JpFr,
                    "とうきょう の ホテル です か",
                    "Est-ce un hôtel de Tokyo ?",
                    &[
                        ("C'est un hôtel à Tokyo ?", "correct"),
                        ("Ce sont des hôtels de Tokyo ?", "correct"),
                        ("C'est l'hôtel de Kyoto ?", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::FrJp,
                    "わたし の くに は フランス です",
                    "Mon pays est la France.",
                    &[
                        ("わたしのくにはフランスです", "correct"),
                        ("わたし は くに の フランス です", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::FrJp,
                    "ジョナタン の ねこ です",
                    "Ce sont les chats de Jonathan.",
                    &[
                        ("ジョナタン の ねこ です", "correct"),
                        ("ねこ の ジョナタン です", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::FrJp,
                    "あさ の コーヒー です",
                    "C'est le café du matin.",
                    &[
                        ("あさ の コーヒー です", "correct"),
                        ("あさ の コーヒー", "almost"),
                        ("コーヒー の あさ です", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::FrJp,
                    "いぬ と ねこ です",
                    "Ce sont des chiens et des chats.",
                    &[
                        ("いぬ と ねこ です", "correct"),
                        ("いぬ と ねこ と です", "almost"),
                    ],
                ),
                // Famille (2026-12-03) : le français fait foi, voir family_words.rs.
                (
                    TranslationDirection::FrJp,
                    "おねえさん の おとうと は がくせい です",
                    "Le petit frère de ma sœur est étudiant.",
                    &[
                        ("おねえさん の おとうとさん は がくせい です", "correct"),
                        ("いもうと の おとうと は がくせい です", "correct"),
                        ("おねえさん の ちち は がくせい です", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::FrJp,
                    "おとうと は がくせい です",
                    "Mon petit frère est étudiant.",
                    &[
                        ("おとうとさん は がくせい です", "almost"),
                        ("いもうと は がくせい です", "wrong"),
                    ],
                ),
                (
                    TranslationDirection::FrJp,
                    "あね は がくせい です",
                    "Ma sœur est étudiante.",
                    &[("いもうと は がくせい です", "correct")],
                ),
                (
                    TranslationDirection::FrJp,
                    "あね は がくせい です",
                    "Ma grande sœur est étudiante.",
                    &[("いもうと は がくせい です", "wrong")],
                ),
            ];
            let (mut good, mut total) = (0, 0);
            for (direction, japanese, french, answers) in cases {
                let exercise = TranslationExercise {
                    direction,
                    japanese: japanese.into(),
                    french: french.into(),
                    unknown_words: vec![],
                };
                for (answer, expected) in answers {
                    let c = correct_with(&ollama, model, &exercise, answer, &knowledge)
                        .await
                        .unwrap();
                    let got = serde_json::to_value(c.verdict).unwrap();
                    let ok = got == *expected;
                    total += 1;
                    good += usize::from(ok);
                    println!(
                        "{} {japanese} / {french} | {answer} [{expected}] => {got} | {} | {}",
                        if ok { "OK" } else { "XX" },
                        c.correction,
                        c.explanation
                    );
                }
            }
            println!("{good}/{total} verdicts attendus");
        });
    }

    // Pluriel (sans base réelle) : "les voitures" pour くるま est juste dans les deux sens.
    // cargo test -- --ignored essai_reel_pluriel --nocapture
    #[test]
    #[ignore]
    fn essai_reel_pluriel() {
        tauri::async_runtime::block_on(async {
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            let mut k = knowledge();
            k.words.push(word("くるま", None, "voiture"));
            k.words.push(word("マエル", None, "Maëlle"));
            let to_french = TranslationExercise {
                direction: TranslationDirection::JpFr,
                japanese: "マエル の くるま です".into(),
                french: "C'est la voiture de Maëlle.".into(),
                unknown_words: vec![],
            };
            let c = correct_with(
                &ollama,
                model,
                &to_french,
                "Ce sont les voitures de Maëlle.",
                &k,
            )
            .await
            .unwrap();
            println!("vers le français : {c:?}");
            assert_eq!(c.verdict, Verdict::Correct, "{c:?}");
            let to_japanese = TranslationExercise {
                direction: TranslationDirection::FrJp,
                french: "Ce sont les voitures de Maëlle.".into(),
                ..to_french
            };
            let c = correct_with(&ollama, model, &to_japanese, "マエル の くるま です", &k)
                .await
                .unwrap();
            println!("vers le japonais : {c:?}");
            assert_eq!(c.verdict, Verdict::Correct, "{c:?}");
        });
    }

    // Phrases coupées (audit F4) : deux phrases au lieu de し, jugées justes et tutoyées.
    // cargo test -- --ignored essai_reel_phrases_coupees --nocapture
    #[test]
    #[ignore]
    fn essai_reel_phrases_coupees() {
        tauri::async_runtime::block_on(async {
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            let mut k = knowledge();
            for (kana, meaning) in [
                ("こども", "enfant"),
                ("にく", "viande"),
                ("たべる", "manger"),
                ("おとこのこ", "garçon"),
                ("いる", "il y a (être vivant)"),
            ] {
                k.words.push(word(kana, None, meaning));
            }
            let exercise = TranslationExercise {
                direction: TranslationDirection::FrJp,
                japanese: "こども は にく を たべる し おとこのこ が います".into(),
                french: "Les enfants mangent de la viande, et il y a un garçon.".into(),
                unknown_words: vec![],
            };
            let answer = "こどもは にくを たべます。おとこのこが います。";
            for _ in 0..3 {
                let c = correct_with(&ollama, model, &exercise, answer, &k)
                    .await
                    .unwrap();
                println!("{c:?}");
                assert_eq!(c.verdict, Verdict::Correct, "{c:?}");
                let text = c.explanation.to_lowercase();
                assert!(!text.contains("vous") && !text.contains("votre"), "{c:?}");
            }
        });
    }

    // Nécessite Ollama lancé avec le modèle par défaut :
    // cargo test -- --ignored essai_reel_traduction --nocapture
    #[test]
    #[ignore]
    fn essai_reel_traduction() {
        tauri::async_runtime::block_on(async {
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            let exercise = generate_with(
                &ollama,
                &test_models(model),
                &knowledge(),
                TranslationDirection::FrJp,
                &[],
            )
            .await
            .unwrap();
            println!("exercice : {exercise:?}");
            let correction = correct_with(
                &ollama,
                model,
                &exercise,
                "わたし は りんご を たべます",
                &knowledge(),
            )
            .await
            .unwrap();
            println!("correction : {correction:?}");
        });
    }
}

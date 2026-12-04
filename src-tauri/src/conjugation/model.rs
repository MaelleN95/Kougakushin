// Conjugaison des verbes à partir de la forme du dictionnaire (D40), en Rust pur, sans base.
// Règles du manuel Marugoto : verbes en -ru, en -u, irréguliers (する, くる), avec les
// exceptions ある (ない, なかった) et いく (いって, いった). La copule です (D55) est rangée
// avec les irréguliers : ses formes ne suivent aucune règle, son tableau est écrit en dur.

use crate::items::WordType;

// Groupe de conjugaison d'un verbe. Mêmes valeurs JSON que WordType ("ru_verb"...).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub(crate) enum VerbType {
    #[serde(rename = "ru_verb")]
    Ru, // たべる, みる
    #[serde(rename = "u_verb")]
    U, // かう, よむ
    #[serde(rename = "irregular_verb")]
    Irregular, // する, くる et leurs composés, et la copule です (D55)
}

impl VerbType {
    // Type de mot => groupe de verbe ; None si le mot n'est pas un verbe.
    pub(crate) fn from_word_type(word_type: WordType) -> Option<VerbType> {
        match word_type {
            WordType::RuVerb => Some(VerbType::Ru),
            WordType::UVerb => Some(VerbType::U),
            WordType::IrregularVerb => Some(VerbType::Irregular),
            _ => None,
        }
    }

    // Valeur de la colonne item.word_type => groupe ; None pour un non-verbe ou un texte inconnu.
    pub(crate) fn from_db(value: &str) -> Option<VerbType> {
        match value {
            "ru_verb" => Some(VerbType::Ru),
            "u_verb" => Some(VerbType::U),
            "irregular_verb" => Some(VerbType::Irregular),
            _ => None,
        }
    }
}

// Type d'adjectif. Mêmes valeurs JSON que WordType ("i_adjective"...).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub(crate) enum AdjectiveType {
    #[serde(rename = "i_adjective")]
    I, // たかい
    #[serde(rename = "na_adjective")]
    Na, // しずか
}

impl AdjectiveType {
    pub(crate) fn from_word_type(word_type: WordType) -> Option<AdjectiveType> {
        match word_type {
            WordType::IAdjective => Some(AdjectiveType::I),
            WordType::NaAdjective => Some(AdjectiveType::Na),
            _ => None,
        }
    }

    // Valeur de la colonne item.word_type.
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            AdjectiveType::I => "i_adjective",
            AdjectiveType::Na => "na_adjective",
        }
    }

    pub(crate) fn from_db(value: &str) -> Option<AdjectiveType> {
        match value {
            "i_adjective" => Some(AdjectiveType::I),
            "na_adjective" => Some(AdjectiveType::Na),
            _ => None,
        }
    }
}

// Formes enseignées (D40) : la forme du dictionnaire, les formes polies, て / た, ない / なかった.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum VerbForm {
    Dictionary,   // たべる
    Masu,         // たべます
    Masen,        // たべません
    Mashita,      // たべました
    MasenDeshita, // たべませんでした
    Te,           // たべて
    Ta,           // たべた
    Nai,          // たべない
    Nakatta,      // たべなかった
}

impl VerbForm {
    // Toutes les formes, dans l'ordre d'affichage du tableau.
    pub(crate) const ALL: [VerbForm; 9] = [
        VerbForm::Dictionary,
        VerbForm::Masu,
        VerbForm::Masen,
        VerbForm::Mashita,
        VerbForm::MasenDeshita,
        VerbForm::Te,
        VerbForm::Ta,
        VerbForm::Nai,
        VerbForm::Nakatta,
    ];

    // Valeur stockée en base (tables conjugation_form et card).
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            VerbForm::Dictionary => "dictionary",
            VerbForm::Masu => "masu",
            VerbForm::Masen => "masen",
            VerbForm::Mashita => "mashita",
            VerbForm::MasenDeshita => "masen_deshita",
            VerbForm::Te => "te",
            VerbForm::Ta => "ta",
            VerbForm::Nai => "nai",
            VerbForm::Nakatta => "nakatta",
        }
    }

    // Inverse de as_str ; texte inconnu => None.
    pub(crate) fn from_db(value: &str) -> Option<VerbForm> {
        VerbForm::ALL.into_iter().find(|f| f.as_str() == value)
    }

    // Nom de la forme dans les consignes de l'IA.
    pub(crate) fn prompt_name(self) -> &'static str {
        match self {
            VerbForm::Dictionary => "forme du dictionnaire",
            VerbForm::Masu => "ます",
            VerbForm::Masen => "ません",
            VerbForm::Mashita => "ました",
            VerbForm::MasenDeshita => "ませんでした",
            VerbForm::Te => "て",
            VerbForm::Ta => "た",
            VerbForm::Nai => "ない",
            VerbForm::Nakatta => "なかった",
        }
    }
}

// Une case du tableau de conjugaison. `kanji` : la même forme écrite avec le kanji du mot
// (食べます), None si le mot n'a pas de kanji ou si sa terminaison ne correspond pas aux kana.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct ConjugatedForm {
    pub(crate) form: VerbForm,
    pub(crate) kana: String,
    pub(crate) kanji: Option<String>,
    // Vrai si la forme vient d'une correction manuelle (D46), pas du calcul.
    pub(crate) corrected: bool,
}

// Tableau complet d'un verbe : une case par forme, dans l'ordre de VerbForm::ALL.
pub(crate) type Conjugation = Vec<ConjugatedForm>;

// Correction manuelle d'une forme (table conjugation_override). `form` reste en texte : une
// valeur inconnue (fichier importé) est ignorée par `apply_overrides`.
#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize, sqlx::FromRow)]
pub(crate) struct ConjugationOverride {
    pub(crate) form: String,
    pub(crate) kana: String,
    pub(crate) kanji: Option<String>,
}

// Remplace les formes calculées par les corrections du verbe.
pub(crate) fn apply_overrides(conjugation: &mut Conjugation, overrides: &[ConjugationOverride]) {
    for o in overrides {
        let Some(form) = VerbForm::from_db(&o.form) else {
            continue;
        };
        if let Some(cell) = conjugation.iter_mut().find(|c| c.form == form) {
            cell.kana = o.kana.clone();
            cell.kanji = o.kanji.clone();
            cell.corrected = true;
        }
    }
}

// Une forme = retirer les `drop` derniers caractères de la forme du dictionnaire, puis ajouter
// `suffix` (たべる : retirer る, ajouter ます).
struct Ending {
    drop: usize,
    suffix: String,
}

// Radicaux d'un verbe : ce qu'on retire, puis ce qu'on ajoute avant ます (i), avant ない (a),
// et les formes て / た. Le reste se déduit (ません, ました...).
struct Stems {
    drop: usize,
    i_stem: String,
    a_stem: String,
    te: String,
    ta: String,
}

// Verbe en -u : dernière kana => (rangée i, rangée a, terminaison て, terminaison た).
// う donne わ devant ない (かう => かわない).
fn u_verb_endings(last: char) -> Option<(char, char, &'static str, &'static str)> {
    match last {
        'う' => Some(('い', 'わ', "って", "った")),
        'つ' => Some(('ち', 'た', "って", "った")),
        'る' => Some(('り', 'ら', "って", "った")),
        'む' => Some(('み', 'ま', "んで", "んだ")),
        'ぶ' => Some(('び', 'ば', "んで", "んだ")),
        'ぬ' => Some(('に', 'な', "んで", "んだ")),
        'く' => Some(('き', 'か', "いて", "いた")),
        'ぐ' => Some(('ぎ', 'が', "いで", "いだ")),
        'す' => Some(('し', 'さ', "して", "した")),
        _ => None,
    }
}

// Terminaisons possibles d'un verbe en -u (indice "ressemble à un verbe").
const U_VERB_LAST_KANA: [char; 9] = ['う', 'つ', 'る', 'む', 'ぶ', 'ぬ', 'く', 'ぐ', 'す'];

fn stems(kana: &str, verb_type: VerbType) -> Result<Stems, &'static str> {
    if kana.chars().count() < 2 {
        return Err("Le verbe est trop court : saisis sa forme du dictionnaire (ex. たべる).");
    }
    let stems = |drop: usize, i: &str, a: &str, te: &str, ta: &str| Stems {
        drop,
        i_stem: i.to_string(),
        a_stem: a.to_string(),
        te: te.to_string(),
        ta: ta.to_string(),
    };
    match verb_type {
        VerbType::Ru if kana.ends_with('る') => Ok(stems(1, "", "", "て", "た")),
        VerbType::Ru => Err("Un verbe en -ru se termine par る (ex. たべる)."),
        VerbType::Irregular if kana.ends_with("する") => Ok(stems(2, "し", "し", "して", "した")),
        VerbType::Irregular if kana.ends_with("くる") => Ok(stems(2, "き", "こ", "きて", "きた")),
        VerbType::Irregular => Err(
            "Un verbe irrégulier se termine par する ou くる (ex. べんきょうする), ou c'est です.",
        ),
        VerbType::U => {
            let last = kana.chars().last().and_then(u_verb_endings);
            let Some((i, a, te, ta)) = last else {
                return Err(
                    "Un verbe en -u se termine par う, つ, る, む, ぶ, ぬ, く, ぐ ou す (ex. かう).",
                );
            };
            // Exception : いく (et ses composés, もっていく) fait いって / いった, pas いいて.
            let (te, ta) = if kana.ends_with("いく") {
                ("って", "った")
            } else {
                (te, ta)
            };
            Ok(stems(1, &i.to_string(), &a.to_string(), te, ta))
        }
    }
}

// Terminaison d'une forme, exceptions comprises.
fn ending(kana: &str, stems: &Stems, form: VerbForm) -> Ending {
    let with = |stem: &str, tail: &str| Ending {
        drop: stems.drop,
        suffix: format!("{stem}{tail}"),
    };
    match form {
        VerbForm::Dictionary => Ending {
            drop: 0,
            suffix: String::new(),
        },
        VerbForm::Masu => with(&stems.i_stem, "ます"),
        VerbForm::Masen => with(&stems.i_stem, "ません"),
        VerbForm::Mashita => with(&stems.i_stem, "ました"),
        VerbForm::MasenDeshita => with(&stems.i_stem, "ませんでした"),
        VerbForm::Te => with(&stems.te, ""),
        VerbForm::Ta => with(&stems.ta, ""),
        // Exception : ある => ない, なかった (pas あらない).
        VerbForm::Nai if kana == "ある" => Ending {
            drop: 2,
            suffix: "ない".into(),
        },
        VerbForm::Nakatta if kana == "ある" => Ending {
            drop: 2,
            suffix: "なかった".into(),
        },
        VerbForm::Nai => with(&stems.a_stem, "ない"),
        VerbForm::Nakatta => with(&stems.a_stem, "なかった"),
    }
}

// Texte sans ses `count` derniers caractères (et non octets : un kana fait 3 octets en UTF-8).
fn without_last_chars(text: &str, count: usize) -> &str {
    if count == 0 {
        return text;
    }
    match text.char_indices().rev().nth(count - 1) {
        Some((index, _)) => &text[..index],
        None => "",
    }
}

// Derniers `count` caractères d'un texte.
fn last_chars(text: &str, count: usize) -> &str {
    let len = text.chars().count();
    match text.char_indices().nth(len.saturating_sub(count)) {
        Some((index, _)) => &text[index..],
        None => "",
    }
}

// Même terminaison appliquée au mot en kanji : 食べる => 食べ + ます.
// Possible quand les caractères retirés (る) sont aussi la fin du kanji (okurigana).
// Cas particulier : 来る, dont le kanji se lit き ou こ selon la forme (来ます, 来ない).
fn kanji_form(kanji: &str, kana: &str, ending: &Ending) -> Option<String> {
    if ending.drop == 0 {
        return Some(kanji.to_string());
    }
    let dropped = last_chars(kana, ending.drop);
    if kanji.ends_with(dropped) {
        return Some(format!(
            "{}{}",
            without_last_chars(kanji, ending.drop),
            ending.suffix
        ));
    }
    if dropped == "くる" && kanji.ends_with("来る") {
        // On garde 来, on retire る, et la lecture き / こ (1er caractère du suffixe) disparaît.
        let reading_free: String = ending.suffix.chars().skip(1).collect();
        return Some(format!("{}{reading_free}", without_last_chars(kanji, 1)));
    }
    None
}

// La copule (D55), saisie à sa forme polie です ou neutre だ.
pub(crate) fn is_copula(kana: &str) -> bool {
    matches!(kana.trim(), "です" | "だ")
}

// Tableau de la copule, dans l'ordre de VerbForm::ALL. Négation en じゃ, celle de Marugoto
// (ではありません reste possible par une correction manuelle, D46). Pas de kanji.
fn copula_table() -> Conjugation {
    const FORMS: [&str; 9] = [
        "だ",
        "です",
        "じゃありません",
        "でした",
        "じゃありませんでした",
        "で",
        "だった",
        "じゃない",
        "じゃなかった",
    ];
    VerbForm::ALL
        .into_iter()
        .zip(FORMS)
        .map(|(form, kana)| ConjugatedForm {
            form,
            kana: kana.to_string(),
            kanji: None,
            corrected: false,
        })
        .collect()
}

// Tableau de conjugaison d'un verbe donné à sa forme du dictionnaire.
// Erreur (message pour l'utilisatrice) si la terminaison ne correspond pas au type choisi.
pub(crate) fn conjugate(
    kana: &str,
    kanji: Option<&str>,
    verb_type: VerbType,
) -> Result<Conjugation, &'static str> {
    let kana = kana.trim();
    if verb_type == VerbType::Irregular && is_copula(kana) {
        return Ok(copula_table());
    }
    let kanji = kanji.map(str::trim).filter(|k| !k.is_empty());
    let stems = stems(kana, verb_type)?;
    Ok(VerbForm::ALL
        .into_iter()
        .map(|form| {
            let ending = ending(kana, &stems, form);
            ConjugatedForm {
                form,
                kana: format!("{}{}", without_last_chars(kana, ending.drop), ending.suffix),
                kanji: kanji.and_then(|k| kanji_form(k, kana, &ending)),
                corrected: false,
            }
        })
        .collect())
}

// --- Adjectifs : forme négative neutre (D56 à D58) ---

// Adjectifs dont le いい final devient よ : いい => よくない, かっこいい => かっこよくない.
// かわいい, lui, est régulier (かわいくない) : on ne peut pas se fier au seul いい final.
const II_ADJECTIVES: [&str; 2] = ["いい", "かっこいい"];

// Négation d'un mot (kana ou kanji) : en -i, retirer い et ajouter くない ; en -na, ajouter
// じゃない (un な final saisi par habitude, しずかな, est retiré). None si la règle ne s'applique pas.
fn negate(word: &str, adjective_type: AdjectiveType, ii_exception: bool) -> Option<String> {
    match adjective_type {
        AdjectiveType::I if ii_exception => word
            .strip_suffix("いい")
            .map(|stem| format!("{stem}よくない")),
        AdjectiveType::I => word
            .strip_suffix('い')
            .filter(|stem| !stem.is_empty())
            .map(|stem| format!("{stem}くない")),
        AdjectiveType::Na => {
            let stem = word
                .strip_suffix('な')
                .filter(|stem| !stem.is_empty())
                .unwrap_or(word);
            Some(format!("{stem}じゃない"))
        }
    }
}

// Tableau d'un adjectif : pour l'instant sa seule forme négative neutre (D57 B), rangée sous
// VerbForm::Nai pour réutiliser les corrections manuelles (table conjugation_override, D58 A).
pub(crate) fn adjective_negative(
    kana: &str,
    kanji: Option<&str>,
    adjective_type: AdjectiveType,
) -> Result<Conjugation, &'static str> {
    let kana = kana.trim();
    let kanji = kanji.map(str::trim).filter(|k| !k.is_empty());
    let ii_exception = II_ADJECTIVES.contains(&kana);
    let negative = negate(kana, adjective_type, ii_exception).ok_or(
        "Un adjectif en -i se termine par い (ex. たかい) : sinon, saisis sa forme négative à la main.",
    )?;
    Ok(vec![ConjugatedForm {
        form: VerbForm::Nai,
        kana: negative,
        // Exception de いい seulement si le kanji garde いい (格好いい => 格好よくない) ;
        // 良い suit la règle (良くない). Un kanji qui ne finit pas par い n'a pas de forme kanji.
        kanji: kanji.and_then(|k| negate(k, adjective_type, ii_exception && k.ends_with("いい"))),
        corrected: false,
    }])
}

// --- Adjectifs : formes polies, cartes de conjugaison (D135 A, D142 A) ---

// Les 4 formes polies d'un adjectif, chacune avec sa carte. Valeurs en base (colonne
// card.form) préfixées par adj_ pour ne jamais croiser une forme verbale.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
pub(crate) enum AdjectiveForm {
    #[serde(rename = "adj_present")]
    Present, // たかいです, しずかです
    #[serde(rename = "adj_negative")]
    Negative, // たかくないです, しずかじゃないです
    #[serde(rename = "adj_past")]
    Past, // たかかったです, しずかでした
    #[serde(rename = "adj_past_negative")]
    PastNegative, // たかくなかったです, しずかじゃなかったです
}

impl AdjectiveForm {
    pub(crate) const ALL: [AdjectiveForm; 4] = [
        AdjectiveForm::Present,
        AdjectiveForm::Negative,
        AdjectiveForm::Past,
        AdjectiveForm::PastNegative,
    ];

    pub(crate) fn as_str(self) -> &'static str {
        match self {
            AdjectiveForm::Present => "adj_present",
            AdjectiveForm::Negative => "adj_negative",
            AdjectiveForm::Past => "adj_past",
            AdjectiveForm::PastNegative => "adj_past_negative",
        }
    }

    pub(crate) fn from_db(value: &str) -> Option<AdjectiveForm> {
        AdjectiveForm::ALL.into_iter().find(|f| f.as_str() == value)
    }
}

// Forme d'une carte de conjugaison : celle d'un verbe ou celle d'un adjectif.
// untagged : en JSON, juste le texte ("masu", "adj_past").
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize)]
#[serde(untagged)]
pub(crate) enum CardForm {
    Verb(VerbForm),
    Adjective(AdjectiveForm),
}

impl CardForm {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            CardForm::Verb(form) => form.as_str(),
            CardForm::Adjective(form) => form.as_str(),
        }
    }

    pub(crate) fn from_db(value: &str) -> Option<CardForm> {
        VerbForm::from_db(value)
            .map(CardForm::Verb)
            .or_else(|| AdjectiveForm::from_db(value).map(CardForm::Adjective))
    }
}

// Une forme polie d'un adjectif, en kana et avec son kanji.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub(crate) struct AdjectiveCell {
    pub(crate) form: AdjectiveForm,
    pub(crate) kana: String,
    pub(crate) kanji: Option<String>,
}

// Passé neutre d'un adjectif en -i : たかい => たかかった, いい => よかった.
fn i_past(word: &str, ii_exception: bool) -> Option<String> {
    if ii_exception {
        return word
            .strip_suffix("いい")
            .map(|stem| format!("{stem}よかった"));
    }
    word.strip_suffix('い')
        .filter(|stem| !stem.is_empty())
        .map(|stem| format!("{stem}かった"))
}

// Radical d'un adjectif en -na : un な final saisi par habitude est retiré.
fn na_stem(word: &str) -> &str {
    word.strip_suffix('な')
        .filter(|stem| !stem.is_empty())
        .unwrap_or(word)
}

// Formes polies d'un mot (kana ou kanji), à partir de sa négation neutre (calculée ou
// corrigée à la main, D58) : ない => ないです, ない => なかったです.
fn polite_forms(
    word: &str,
    negative: &str,
    adjective_type: AdjectiveType,
    ii_exception: bool,
) -> Option<[String; 4]> {
    let past_negative = negative.strip_suffix('い')?;
    let (present, past) = match adjective_type {
        AdjectiveType::I => (
            format!("{word}です"),
            format!("{}です", i_past(word, ii_exception)?),
        ),
        AdjectiveType::Na => {
            let stem = na_stem(word);
            (format!("{stem}です"), format!("{stem}でした"))
        }
    };
    Some([
        present,
        format!("{negative}です"),
        past,
        format!("{past_negative}かったです"),
    ])
}

// Les 4 formes polies d'un adjectif (D142 A), corrections manuelles de sa négation comprises.
// Erreur : même message que la négation (adjectif en -i qui ne finit pas par い).
pub(crate) fn adjective_polite(
    kana: &str,
    kanji: Option<&str>,
    adjective_type: AdjectiveType,
    overrides: &[ConjugationOverride],
) -> Result<Vec<AdjectiveCell>, &'static str> {
    const NOT_CONJUGABLE: &str = "Cet adjectif ne se conjugue pas automatiquement.";
    let kana = kana.trim();
    let kanji = kanji.map(str::trim).filter(|k| !k.is_empty());
    let mut negative = adjective_negative(kana, kanji, adjective_type)?;
    apply_overrides(&mut negative, overrides);
    let negative = negative.into_iter().next().ok_or(NOT_CONJUGABLE)?;
    let ii_exception = II_ADJECTIVES.contains(&kana);
    let kana_forms =
        polite_forms(kana, &negative.kana, adjective_type, ii_exception).ok_or(NOT_CONJUGABLE)?;
    // Kanji : seulement si la négation a aussi sa forme en kanji.
    let kanji_forms = kanji.zip(negative.kanji.as_deref()).and_then(|(k, neg)| {
        polite_forms(k, neg, adjective_type, ii_exception && k.ends_with("いい"))
    });
    Ok(AdjectiveForm::ALL
        .into_iter()
        .zip(kana_forms)
        .enumerate()
        .map(|(i, (form, kana))| AdjectiveCell {
            form,
            kana,
            kanji: kanji_forms.as_ref().map(|forms| forms[i].clone()),
        })
        .collect())
}

// Tableau calculé d'un mot selon son type en base : verbe ou adjectif. None : pas de tableau
// pour ce type (nom, autre...).
pub(crate) fn conjugate_word(
    kana: &str,
    kanji: Option<&str>,
    word_type: &str,
) -> Option<Result<Conjugation, &'static str>> {
    if let Some(verb_type) = VerbType::from_db(word_type) {
        return Some(conjugate(kana, kanji, verb_type));
    }
    AdjectiveType::from_db(word_type).map(|t| adjective_negative(kana, kanji, t))
}

// --- Verbes à signaler dans l'onglet Éléments (D42) ---

// Problème repéré sur un mot de vocabulaire, en JSON : "type_missing" ou "invalid_ending".
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum VerbIssue {
    TypeMissing,   // ressemble à un verbe, mais sans type de verbe
    InvalidEnding, // type de verbe incompatible avec la terminaison (pas de conjugaison possible)
}

// Le mot ressemble-t-il à un verbe ? Indice simple, sans IA : les kana finissent comme un verbe
// (rangée u) ET un des sens français est un infinitif (manger, finir, prendre, se lever...).
// Faux positifs possibles (きのう = "hier") : c'est une suggestion, pas une erreur.
fn looks_like_verb(kana: &str, meaning: &str) -> bool {
    let kana_like_verb = kana
        .trim()
        .chars()
        .last()
        .is_some_and(|c| U_VERB_LAST_KANA.contains(&c));
    let french_infinitive = meaning.split(';').any(|sense| {
        let sense = sense.trim().to_lowercase();
        // Pronoms devant l'infinitif : se lever, s'en aller, en vouloir, y aller.
        let mut sense = sense.as_str();
        for pronoun in ["se ", "s'", "en ", "y "] {
            sense = sense.strip_prefix(pronoun).unwrap_or(sense);
        }
        sense
            .split_whitespace()
            .next()
            .is_some_and(|w| w.ends_with("er") || w.ends_with("ir") || w.ends_with("re"))
    });
    kana_like_verb && french_infinitive
}

// Problème d'un mot de vocabulaire ; None si tout va bien (ou si ce n'est pas un verbe).
pub(super) fn verb_issue(kana: &str, meaning: &str, word_type: Option<&str>) -> Option<VerbIssue> {
    match word_type.and_then(VerbType::from_db) {
        Some(verb_type) => conjugate(kana, None, verb_type)
            .err()
            .map(|_| VerbIssue::InvalidEnding),
        // Sans type, ou "autre" : le type a peut-être été oublié. Un nom ou un adjectif déclaré
        // n'est pas signalé (choix explicite de l'utilisatrice).
        None if matches!(word_type, None | Some("other")) && looks_like_verb(kana, meaning) => {
            Some(VerbIssue::TypeMissing)
        }
        None => None,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        AdjectiveType, VerbForm, VerbIssue, VerbType, adjective_negative, adjective_polite,
        conjugate, conjugate_word, verb_issue,
    };

    // Formes en kana dans l'ordre de VerbForm::ALL.
    fn kana_forms(kana: &str, verb_type: VerbType) -> Vec<String> {
        conjugate(kana, None, verb_type)
            .unwrap()
            .into_iter()
            .map(|f| f.kana)
            .collect()
    }

    // Vérifie dico, ます, て, た, ない, なかった (colonnes du manuel), puis les formes dérivées.
    fn check(kana: &str, verb_type: VerbType, expected: [&str; 6]) {
        let forms = kana_forms(kana, verb_type);
        let [dico, masu, te, ta, nai, nakatta] = expected;
        assert_eq!(forms[0], dico, "{kana} : forme du dictionnaire");
        assert_eq!(forms[1], masu, "{kana} : ます");
        assert_eq!(forms[5], te, "{kana} : て");
        assert_eq!(forms[6], ta, "{kana} : た");
        assert_eq!(forms[7], nai, "{kana} : ない");
        assert_eq!(forms[8], nakatta, "{kana} : なかった");
        // ません, ました, ませんでした : radical de ます + terminaison.
        let stem = masu.strip_suffix("ます").unwrap();
        assert_eq!(forms[2], format!("{stem}ません"));
        assert_eq!(forms[3], format!("{stem}ました"));
        assert_eq!(forms[4], format!("{stem}ませんでした"));
    }

    #[test]
    fn tableau_du_manuel_complet() {
        use VerbType::*;
        check(
            "する",
            Irregular,
            ["する", "します", "して", "した", "しない", "しなかった"],
        );
        check(
            "くる",
            Irregular,
            ["くる", "きます", "きて", "きた", "こない", "こなかった"],
        );
        check(
            "たべる",
            Ru,
            [
                "たべる",
                "たべます",
                "たべて",
                "たべた",
                "たべない",
                "たべなかった",
            ],
        );
        check(
            "かう",
            U,
            [
                "かう",
                "かいます",
                "かって",
                "かった",
                "かわない",
                "かわなかった",
            ],
        );
        check(
            "まつ",
            U,
            [
                "まつ",
                "まちます",
                "まって",
                "まった",
                "またない",
                "またなかった",
            ],
        );
        check(
            "とる",
            U,
            [
                "とる",
                "とります",
                "とって",
                "とった",
                "とらない",
                "とらなかった",
            ],
        );
        check(
            "ある",
            U,
            ["ある", "あります", "あって", "あった", "ない", "なかった"],
        );
        check(
            "よむ",
            U,
            [
                "よむ",
                "よみます",
                "よんで",
                "よんだ",
                "よまない",
                "よまなかった",
            ],
        );
        check(
            "あそぶ",
            U,
            [
                "あそぶ",
                "あそびます",
                "あそんで",
                "あそんだ",
                "あそばない",
                "あそばなかった",
            ],
        );
        check(
            "しぬ",
            U,
            [
                "しぬ",
                "しにます",
                "しんで",
                "しんだ",
                "しなない",
                "しななかった",
            ],
        );
        check(
            "かく",
            U,
            [
                "かく",
                "かきます",
                "かいて",
                "かいた",
                "かかない",
                "かかなかった",
            ],
        );
        check(
            "いく",
            U,
            [
                "いく",
                "いきます",
                "いって",
                "いった",
                "いかない",
                "いかなかった",
            ],
        );
        check(
            "いそぐ",
            U,
            [
                "いそぐ",
                "いそぎます",
                "いそいで",
                "いそいだ",
                "いそがない",
                "いそがなかった",
            ],
        );
        check(
            "はなす",
            U,
            [
                "はなす",
                "はなします",
                "はなして",
                "はなした",
                "はなさない",
                "はなさなかった",
            ],
        );
    }

    #[test]
    fn verbes_composes_en_suru_et_kuru() {
        use VerbType::Irregular;
        check(
            "べんきょうする",
            Irregular,
            [
                "べんきょうする",
                "べんきょうします",
                "べんきょうして",
                "べんきょうした",
                "べんきょうしない",
                "べんきょうしなかった",
            ],
        );
        check(
            "もってくる",
            Irregular,
            [
                "もってくる",
                "もってきます",
                "もってきて",
                "もってきた",
                "もってこない",
                "もってこなかった",
            ],
        );
        // Composé de いく : même exception.
        check(
            "もっていく",
            VerbType::U,
            [
                "もっていく",
                "もっていきます",
                "もっていって",
                "もっていった",
                "もっていかない",
                "もっていかなかった",
            ],
        );
    }

    #[test]
    fn copule_desu_tableau_ecrit_en_dur() {
        let expected = [
            "だ",
            "です",
            "じゃありません",
            "でした",
            "じゃありませんでした",
            "で",
            "だった",
            "じゃない",
            "じゃなかった",
        ];
        // Saisie en forme polie ou neutre, même tableau ; un kanji éventuel est ignoré.
        assert_eq!(kana_forms("です", VerbType::Irregular), expected);
        assert_eq!(kana_forms(" だ ", VerbType::Irregular), expected);
        let forms = conjugate("です", Some("出す"), VerbType::Irregular).unwrap();
        assert!(forms.iter().all(|f| f.kanji.is_none()));
        // Plus d'alerte "terminaison incompatible" pour です en verbe irrégulier.
        assert_eq!(verb_issue("です", "être", Some("irregular_verb")), None);
        // En verbe en -u, です reste calculé comme だす : c'est bien le type irrégulier qu'il faut.
        assert_eq!(kana_forms("です", VerbType::U)[1], "でします");
    }

    // Forme négative calculée d'un adjectif : (kana, kanji).
    fn negative(kana: &str, kanji: Option<&str>, t: AdjectiveType) -> (String, Option<String>) {
        let mut table = adjective_negative(kana, kanji, t).unwrap();
        assert_eq!(table.len(), 1);
        let cell = table.remove(0);
        assert_eq!(cell.form, VerbForm::Nai);
        (cell.kana, cell.kanji)
    }

    #[test]
    fn adjectifs_forme_negative_neutre() {
        use AdjectiveType::{I, Na};
        assert_eq!(
            negative("たかい", Some("高い"), I),
            ("たかくない".into(), Some("高くない".into()))
        );
        assert_eq!(negative("おいしい", None, I).0, "おいしくない");
        // Régulier malgré le いい final.
        assert_eq!(negative("かわいい", None, I).0, "かわいくない");
        // Exceptions de いい.
        assert_eq!(negative("いい", None, I).0, "よくない");
        assert_eq!(negative("いい", Some("良い"), I).1, Some("良くない".into()));
        assert_eq!(negative("かっこいい", None, I).0, "かっこよくない");
        // En -na, avec ou sans な saisi ; きれい finit par い mais reste un adjectif en -na.
        assert_eq!(
            negative("しずか", Some("静か"), Na),
            ("しずかじゃない".into(), Some("静かじゃない".into()))
        );
        assert_eq!(negative("しずかな", None, Na).0, "しずかじゃない");
        assert_eq!(negative("きれい", None, Na).0, "きれいじゃない");
        // Adjectif en -i qui ne finit pas par い : pas de calcul, saisie à la main.
        assert!(adjective_negative("しずか", None, I).is_err());
        assert!(adjective_negative("い", None, I).is_err());
    }

    fn polite(kana: &str, kanji: Option<&str>, t: AdjectiveType) -> Vec<(String, Option<String>)> {
        adjective_polite(kana, kanji, t, &[])
            .unwrap()
            .into_iter()
            .map(|c| (c.kana, c.kanji))
            .collect()
    }

    #[test]
    fn adjectifs_formes_polies() {
        use AdjectiveType::{I, Na};
        let kana = |w: &str, t| {
            polite(w, None, t)
                .into_iter()
                .map(|c| c.0)
                .collect::<Vec<_>>()
        };
        assert_eq!(
            kana("たかい", I),
            [
                "たかいです",
                "たかくないです",
                "たかかったです",
                "たかくなかったです"
            ]
        );
        assert_eq!(
            kana("いい", I),
            [
                "いいです",
                "よくないです",
                "よかったです",
                "よくなかったです"
            ]
        );
        assert_eq!(kana("かっこいい", I)[2], "かっこよかったです");
        assert_eq!(kana("かわいい", I)[2], "かわいかったです");
        assert_eq!(
            kana("しずかな", Na),
            [
                "しずかです",
                "しずかじゃないです",
                "しずかでした",
                "しずかじゃなかったです"
            ]
        );
        assert_eq!(kana("きれい", Na)[2], "きれいでした");
        // Kanji : 良い suit la règle, 高い aussi.
        assert_eq!(
            polite("いい", Some("良い"), I)[2].1,
            Some("良かったです".into())
        );
        assert_eq!(
            polite("たかい", Some("高い"), I)[3].1,
            Some("高くなかったです".into())
        );
        assert_eq!(
            polite("しずか", Some("静か"), Na)[1].1,
            Some("静かじゃないです".into())
        );
        assert!(adjective_polite("しずか", None, I, &[]).is_err());
    }

    #[test]
    fn adjectif_negation_corrigee_a_la_main() {
        // Négation saisie à la main (D58) : les formes négatives polies la suivent.
        let corrected = [super::ConjugationOverride {
            form: "nai".into(),
            kana: "しずかではない".into(),
            kanji: None,
        }];
        let forms = adjective_polite("しずか", None, AdjectiveType::Na, &corrected).unwrap();
        assert_eq!(forms[1].kana, "しずかではないです");
        assert_eq!(forms[3].kana, "しずかではなかったです");
        assert_eq!(forms[0].kana, "しずかです");
    }

    #[test]
    fn forme_de_carte_verbe_ou_adjectif() {
        use super::{AdjectiveForm, CardForm};
        assert_eq!(CardForm::from_db("te"), Some(CardForm::Verb(VerbForm::Te)));
        assert_eq!(
            CardForm::from_db("adj_past"),
            Some(CardForm::Adjective(AdjectiveForm::Past))
        );
        assert_eq!(CardForm::from_db("past"), None);
        for form in AdjectiveForm::ALL {
            assert_eq!(
                CardForm::from_db(form.as_str()).map(CardForm::as_str),
                Some(form.as_str())
            );
        }
        assert_eq!(
            serde_json::to_string(&CardForm::Adjective(AdjectiveForm::PastNegative)).unwrap(),
            "\"adj_past_negative\""
        );
    }

    #[test]
    fn tableau_selon_le_type_en_base() {
        assert_eq!(
            conjugate_word("たべる", None, "ru_verb")
                .unwrap()
                .unwrap()
                .len(),
            9
        );
        assert_eq!(
            conjugate_word("たかい", None, "i_adjective")
                .unwrap()
                .unwrap()
                .len(),
            1
        );
        assert!(conjugate_word("ねこ", None, "noun").is_none());
    }

    // Formes en kanji dans l'ordre de VerbForm::ALL (None => "-").
    fn kanji_forms(kana: &str, kanji: &str, verb_type: VerbType) -> Vec<String> {
        conjugate(kana, Some(kanji), verb_type)
            .unwrap()
            .into_iter()
            .map(|f| f.kanji.unwrap_or_else(|| "-".into()))
            .collect()
    }

    #[test]
    fn forme_kanji_radical_kanji_et_terminaison_en_kana() {
        assert_eq!(
            kanji_forms("たべる", "食べる", VerbType::Ru),
            [
                "食べる",
                "食べます",
                "食べません",
                "食べました",
                "食べませんでした",
                "食べて",
                "食べた",
                "食べない",
                "食べなかった"
            ]
        );
        assert_eq!(
            kanji_forms("いく", "行く", VerbType::U)[5..7],
            ["行って", "行った"]
        );
        assert_eq!(kanji_forms("よむ", "読む", VerbType::U)[5], "読んで");
        assert_eq!(
            kanji_forms("べんきょうする", "勉強する", VerbType::Irregular)[1],
            "勉強します"
        );
    }

    #[test]
    fn kuru_en_kanji_se_lit_ki_ou_ko() {
        assert_eq!(
            kanji_forms("くる", "来る", VerbType::Irregular),
            [
                "来る",
                "来ます",
                "来ません",
                "来ました",
                "来ませんでした",
                "来て",
                "来た",
                "来ない",
                "来なかった"
            ]
        );
        assert_eq!(
            kanji_forms("もってくる", "持って来る", VerbType::Irregular)[7],
            "持って来ない"
        );
    }

    #[test]
    fn kanji_absent_ou_incompatible() {
        let forms = conjugate("たべる", Some("  "), VerbType::Ru).unwrap();
        assert!(forms.iter().all(|f| f.kanji.is_none()));
        // 有る : la forme ない (ある => ない) n'a pas de kanji ; les autres si.
        let forms = kanji_forms("ある", "有る", VerbType::U);
        assert_eq!(forms[1], "有ります");
        assert_eq!(forms[7], "-");
    }

    #[test]
    fn terminaison_incompatible_avec_le_type() {
        assert!(conjugate("たべ", None, VerbType::Ru).is_err());
        assert!(conjugate("いけ", None, VerbType::U).is_err());
        assert!(conjugate("たべる", None, VerbType::Irregular).is_err());
        assert!(conjugate("る", None, VerbType::Ru).is_err());
        assert!(conjugate("", None, VerbType::U).is_err());
        // Espaces autour : ignorés.
        assert_eq!(
            conjugate(" みる ", None, VerbType::Ru).unwrap()[1].kana,
            "みます"
        );
    }

    #[test]
    fn type_de_verbe_en_json_comme_word_type() {
        for (verb_type, json) in [
            (VerbType::Ru, "\"ru_verb\""),
            (VerbType::U, "\"u_verb\""),
            (VerbType::Irregular, "\"irregular_verb\""),
        ] {
            assert_eq!(
                serde_json::to_string(&verb_type).ok().as_deref(),
                Some(json)
            );
            assert_eq!(serde_json::from_str::<VerbType>(json).ok(), Some(verb_type));
        }
        assert_eq!(
            serde_json::to_string(&VerbForm::MasenDeshita)
                .ok()
                .as_deref(),
            Some("\"masen_deshita\"")
        );
    }

    #[test]
    fn forme_as_str_et_from_db_sont_inverses() {
        for form in VerbForm::ALL {
            assert_eq!(VerbForm::from_db(form.as_str()), Some(form));
        }
        assert_eq!(VerbForm::from_db("volitive"), None);
    }

    #[test]
    fn verbes_a_signaler() {
        // Ressemble à un verbe, sans type : à préciser.
        assert_eq!(
            verb_issue("たべる", "manger", None),
            Some(VerbIssue::TypeMissing)
        );
        assert_eq!(
            verb_issue("おきる", "se lever; se réveiller", Some("other")),
            Some(VerbIssue::TypeMissing)
        );
        assert_eq!(
            verb_issue("いく", "s'en aller", None),
            Some(VerbIssue::TypeMissing)
        );
        // Nom déclaré, ou mot qui ne finit pas comme un verbe : rien.
        assert_eq!(verb_issue("たべる", "manger", Some("noun")), None);
        assert_eq!(verb_issue("ほん", "livre", None), None);
        assert_eq!(verb_issue("りんご", "pomme", None), None);
        // Verbe typé correctement : rien ; terminaison incompatible : signalé.
        assert_eq!(verb_issue("たべる", "manger", Some("ru_verb")), None);
        assert_eq!(
            verb_issue("たべ", "manger", Some("ru_verb")),
            Some(VerbIssue::InvalidEnding)
        );
    }
}

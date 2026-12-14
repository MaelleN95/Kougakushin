// Briques communes aux exercices d'IA (traduction, conversation) :
// consignes construites depuis mes connaissances, et garde-fou contre les mots inconnus.

use std::collections::HashSet;

use crate::conjugation::{VerbType, conjugate, is_copula};
use crate::items::Knowledge;

// Longueur maximale d'une explication de grammaire dans les consignes (prompt plus court).
const MAX_EXPLANATION_CHARS: usize = 200;
// Marque d'une expression toute faite dans la liste de vocabulaire de l'IA (D66).
const EXPRESSION_NOTE: &str = "expression : à employer telle quelle, dans sa situation";

// Mots grammaticaux connus d'office (particules, copule, terminaisons polies).
// Exception : une particule dont aucun emploi n'est coché (`Knowledge::unknown_particles`) est
// signalée. La copule et les terminaisons (です, だ, ます, ません) restent toujours connues.
pub(super) const FUNCTION_WORDS: [&str; 18] = [
    "は",
    "が",
    "を",
    "に",
    "へ",
    "で",
    "と",
    "も",
    "の",
    "か",
    "よ",
    "ね",
    "から",
    "まで",
    "です",
    "だ",
    "ます",
    "ません",
];

// Idéogramme CJK (kanji) : blocs Unicode principal et extension A.
pub(super) fn is_kanji(c: char) -> bool {
    ('\u{4E00}'..='\u{9FFF}').contains(&c) || ('\u{3400}'..='\u{4DBF}').contains(&c)
}

// Katakana (bloc Unicode 30A0-30FF, avec la barre d'allongement ー), hors point médian ・.
fn is_katakana(c: char) -> bool {
    ('\u{30A1}'..='\u{30FA}').contains(&c) || c == 'ー'
}

// Hiragana (bloc Unicode 3041-3096).
pub(super) fn is_hiragana(c: char) -> bool {
    ('\u{3041}'..='\u{3096}').contains(&c)
}

// Mots et kanji d'une phrase absents de ma base.
// - `declared` : mots que l'IA déclare avoir utilisés (forme du dictionnaire) ;
// - particules sans aucun emploi coché : repérées aussi dans la phrase, car elles sont séparées
//   par des espaces (D10). Seule la présence de la particule est contrôlable, pas son emploi ;
// - kanji : vérifiés caractère par caractère dans la phrase elle-même (fiable, sans l'IA).
// Un de mes mots écrit à moitié en kanji : début en kanji, fin en kana (日本ご pour 日本語 /
// にほんご, 土ようび pour 土曜日 / どようび). Mesure du 2026-12-14 : 2 phrases sur 15
// sortaient "Hors de ta base" pour cette seule raison. Reconnu si un de mes mots a un kanji
// qui commence par ce début et un kana qui finit par cette fin.
fn is_partly_kanji(word: &str, knowledge: &Knowledge) -> bool {
    let split = word
        .char_indices()
        .find(|(_, c)| !is_kanji(*c))
        .map(|(i, _)| i);
    let Some(split) = split.filter(|&i| i > 0) else {
        return false;
    };
    let (head, tail) = word.split_at(split);
    if tail.chars().any(is_kanji) {
        return false;
    }
    knowledge.words.iter().any(|w| {
        w.kanji
            .as_deref()
            .is_some_and(|k| k.trim().starts_with(head))
            && w.kana.trim().ends_with(tail)
    })
}

pub(super) fn unknown_words(
    japanese: &str,
    declared: &[String],
    knowledge: &Knowledge,
) -> Vec<String> {
    let unknown_particles: HashSet<&str> = knowledge
        .unknown_particles
        .iter()
        .map(|p| p.as_str())
        .collect();
    let mut known: HashSet<&str> = FUNCTION_WORDS
        .into_iter()
        .filter(|w| !unknown_particles.contains(w))
        .collect();
    known.extend(knowledge.particles.iter().map(|p| p.particle.as_str()));
    // Kana des titres de mes points de grammaire ("verbe (radical en -ます) + たい", "～ごろ") :
    // déjà vus. Mesure du 2026-12-14 : たい, déclaré seul par le modèle, sortait "Hors de ta
    // base" dans 2 phrases sur 15.
    known.extend(
        knowledge
            .grammar
            .iter()
            .flat_map(|g| g.title.split(|c: char| !is_hiragana(c)))
            .filter(|run| !run.is_empty()),
    );
    let mut known_kanji: HashSet<char> = HashSet::new();
    for word in &knowledge.words {
        known.insert(word.kana.trim());
        // Mot saisi en plusieurs morceaux (ラ ブヤディス) : chaque morceau est connu.
        known.extend(word.kana.split_whitespace());
        if let Some(kanji) = &word.kanji {
            known.insert(kanji.trim());
            known_kanji.extend(kanji.chars().filter(|&c| is_kanji(c)));
        }
    }
    // Formes conjuguées de mes verbes (たべます, 食べて...), si l'IA les déclare telles quelles (D41).
    for form in knowledge.conjugations.iter().flatten() {
        known.insert(form.kana.as_str());
        if let Some(kanji) = &form.kanji {
            known.insert(kanji.as_str());
        }
    }
    // Formes négatives de mes adjectifs (D58), seules ou suivies de です (たかくないです).
    let polite: Vec<String> = knowledge
        .adjective_forms
        .iter()
        .flat_map(|form| std::iter::once(&form.kana).chain(&form.kanji))
        .map(|word| format!("{word}です"))
        .collect();
    for form in &knowledge.adjective_forms {
        known.insert(form.kana.as_str());
        if let Some(kanji) = &form.kanji {
            known.insert(kanji.as_str());
        }
    }
    known.extend(polite.iter().map(String::as_str));

    let mut unknown: Vec<String> = Vec::new();
    for word in declared {
        let word = word.trim();
        if !word.is_empty()
            && !known.contains(word)
            && !is_partly_kanji(word, knowledge)
            && !unknown.iter().any(|u| u == word)
        {
            unknown.push(word.to_string());
        }
    }
    // Particule isolée entre deux espaces (ponctuation retirée) : "わたし は、" => "は".
    for token in japanese.split_whitespace() {
        let token = token.trim_matches(|c: char| !is_hiragana(c));
        if unknown_particles.contains(token) && !unknown.iter().any(|u| u == token) {
            unknown.push(token.to_string());
        }
    }
    // Mots en katakana (emprunts : コーヒー, テーブル...) : ils ne se conjuguent pas, on peut donc
    // les comparer tels quels, même si l'IA ne les a pas déclarés. Possible grâce aux espaces (D10).
    // Partie katakana d'un mot connu mixte (アラビア de アラビアご, écrit aussi アラビア語) :
    // connue aussi, sinon faux positif (mesuré le 2026-11-25).
    let known_katakana = |token: &str| {
        known.contains(token)
            || known.iter().any(|w| {
                w.strip_prefix(token)
                    .and_then(|rest| rest.chars().next())
                    .is_some_and(|c| !is_katakana(c))
            })
    };
    for token in japanese.split_whitespace() {
        let token = token.trim_matches(|c: char| !is_katakana(c));
        if !token.is_empty()
            && token.chars().all(is_katakana)
            && !known_katakana(token)
            && !unknown.iter().any(|u| u == token)
        {
            unknown.push(token.to_string());
        }
    }
    for c in japanese.chars().filter(|&c| is_kanji(c)) {
        let kanji = c.to_string();
        if !known_kanji.contains(&c) && !unknown.contains(&kanji) {
            unknown.push(kanji);
        }
    }
    unknown
}

// Forme comparable d'une phrase japonaise, pour savoir si deux phrases sont "les mêmes" :
// sans espaces ni ponctuation, et avec mes mots en kanji réécrits en kana (食べます => たべます).
// Sert à écarter les fausses erreurs de l'IA ("correction" identique à ma phrase).
pub(super) fn normalize_japanese(text: &str, knowledge: &Knowledge) -> String {
    let mut normalized: String = text
        .chars()
        .filter(|c| !c.is_whitespace() && !"。、．，！？!?.,「」『』・〜~".contains(*c))
        .collect();

    // Pour chaque mot connu avec kanji : partie commune finale (okurigana) retirée,
    // il reste la paire radical en kanji / radical en kana (食 / た pour 食べる / たべる).
    let mut stems: Vec<(String, String)> = Vec::new();
    for word in &knowledge.words {
        let Some(kanji) = &word.kanji else { continue };
        let kanji: Vec<char> = kanji.trim().chars().collect();
        let kana: Vec<char> = word.kana.trim().chars().collect();
        let common = kanji
            .iter()
            .rev()
            .zip(kana.iter().rev())
            .take_while(|(a, b)| a == b)
            .count();
        let kanji_stem: String = kanji[..kanji.len() - common].iter().collect();
        let kana_stem: String = kana[..kana.len() - common].iter().collect();
        if kanji_stem.chars().any(is_kanji) && !kana_stem.is_empty() {
            stems.push((kanji_stem, kana_stem));
        }
    }
    // Formes conjuguées entières (来ます => きます) : le radical seul ne suffit pas quand la
    // lecture du kanji change (来る => く, mais 来ます => き). Plus longues, donc remplacées avant.
    for form in knowledge.conjugations.iter().flatten() {
        if let Some(kanji) = &form.kanji
            && kanji.chars().any(is_kanji)
        {
            stems.push((kanji.clone(), form.kana.clone()));
        }
    }
    // Radicaux les plus longs d'abord (学校 avant 学).
    stems.sort_by_key(|(kanji, _)| std::cmp::Reverse(kanji.chars().count()));
    for (kanji, kana) in stems {
        normalized = normalized.replace(&kanji, &kana);
    }
    normalized
}

// Pluriel : les noms japonais ne le marquent pas, le français si. Règle pour toute correction
// d'un japonais écrit par l'élève (traduction vers le japonais, conversation, bilan).
// Mesure du 2026-11-25 : sans elle, le correcteur exige ou invente des marques de pluriel.
pub(super) const NO_PLURAL_IN_JAPANESE: &str = "Le japonais ne marque pas le pluriel des noms \
    (ねこ = un chat ou des chats) : n'exige jamais たち, un nombre ou une autre marque de pluriel, \
    et ne compte jamais son absence comme une erreur.";

// は en négation (D165 A) : dans une phrase négative, は remplace souvent が ou を (は de
// contraste). Mesure du 2026-12-08 : le correcteur remplaçait ce は par が et comptait
// une erreur ("ほかの ものは すきじゃないです" corrigé en "ほかの ものが").
pub(super) const WA_IN_NEGATION: &str = "Dans une phrase négative, は à la place de が ou de を \
    est juste et souvent plus naturel (は de contraste : ほかの ものは すきじゃないです, \
    にくは たべません). Ne le compte jamais comme une erreur et ne le remplace pas dans ta \
    correction ; tu peux seulement le signaler comme nuance. Deux は dans une même phrase \
    (le thème, puis le contraste) sont justes aussi.";

// Phrases coupées (audit F4, 2026-12-09) : "こどもは にくを たべます。おとこのこが います。"
// pour une référence liée par し était noté "almost". Deux phrases courtes à la place d'une
// conjonction sont justes : c'est un choix de style, pas une erreur.
pub(super) const SPLIT_SENTENCES: &str = "Deux phrases courtes à la place d'une seule phrase \
    reliée par une conjonction (し, て, から, けど, そして...) sont justes si elles disent la \
    même chose : ne le compte jamais comme une erreur (s'il n'y a pas d'autre faute, c'est \
    \"correct\") et garde ce découpage dans ta correction ; tu peux seulement signaler la \
    liaison comme nuance.";

// いる / ある (2026-12-11) : le générateur a produit にわ に いぬ と き が あります
// (un animal avec あります), et le contrôle de sens l'a laissée passer.
pub(super) const IRU_ARU: &str = "Pour dire qu'il y a quelque chose ou que quelque chose se \
    trouve quelque part : います (いる) pour les êtres qui bougent d'eux-mêmes, personnes et \
    animaux (いぬ が います, こども が います) ; あります (ある) pour les objets, les plantes \
    (arbres, fleurs) et les lieux (き が あります, ほん が あります). N'énumère jamais un être \
    vivant et une chose avec un seul verbe (いぬ と き が あります est faux) : fais deux \
    phrases ou choisis l'un des deux.";

// Tutoiement (audit F4) : toute l'appli tutoie, le correcteur écrivait "Votre traduction".
pub(super) const TUTOIEMENT: &str = "Tutoie l'élève dans tout texte qui lui est destiné : \
    'tu', 'ta traduction', 'ta réponse', jamais 'vous' ni 'votre'.";

pub(super) fn truncate(text: &str, max_chars: usize) -> String {
    match text.char_indices().nth(max_chars) {
        Some((byte_index, _)) => format!("{}...", &text[..byte_index]),
        None => text.to_string(),
    }
}

// Règle d'écriture du japonais produit par l'IA (décisions D9 et D10).
pub(super) fn writing_rule(allowed_kanji: &str) -> String {
    let kanji = if allowed_kanji.is_empty() {
        "N'utilise AUCUN kanji.".to_string()
    } else {
        format!("Kanji autorisés UNIQUEMENT parmi : {allowed_kanji} (aucun autre kanji).")
    };
    format!(
        "Écriture : hiragana et katakana. {kanji} \
         Mets une espace entre chaque mot, et entre un mot et sa particule \
         (exemple : わたし は がっこう に いきます)."
    )
}

// Kanji présents dans mes fiches, sans doublon, dans l'ordre de saisie.
pub(super) fn allowed_kanji(knowledge: &Knowledge) -> String {
    let mut seen: Vec<char> = Vec::new();
    for word in &knowledge.words {
        for c in word
            .kanji
            .iter()
            .flat_map(|k| k.chars())
            .filter(|&c| is_kanji(c))
        {
            if !seen.contains(&c) {
                seen.push(c);
            }
        }
    }
    seen.into_iter().collect()
}

// Formes verbales permises (D41), avec leur exemple sur たべる pour que le modèle les reconnaisse.
fn verb_form_rule(knowledge: &Knowledge) -> String {
    if knowledge.verb_forms.is_empty() {
        return "Verbes : aucune forme verbale n'est encore connue, n'emploie aucun verbe \
                conjugué."
            .to_string();
    }
    let example = conjugate("たべる", None, VerbType::Ru).unwrap_or_default();
    let forms: Vec<String> = knowledge
        .verb_forms
        .iter()
        .map(|&form| match example.iter().find(|f| f.form == form) {
            Some(f) => format!("{} ({})", form.prompt_name(), f.kana),
            None => form.prompt_name().to_string(),
        })
        .collect();
    format!(
        "Verbes : conjugue-les UNIQUEMENT à ces formes : {}. Aucune autre forme verbale, sauf \
         celles des points de grammaire de la liste.",
        forms.join(", ")
    )
}

// Règles strictes + listes de vocabulaire et de grammaire, communes à tous les exercices.
pub(super) fn knowledge_rules(knowledge: &Knowledge) -> String {
    let vocabulary: Vec<String> = knowledge
        .words
        .iter()
        // Plusieurs sens séparés par "; " : "- わたし : je; moi". Une expression toute faite
        // (D66) est signalée : elle s'emploie en entier, dans sa situation.
        .map(|w| {
            let line = match &w.kanji {
                Some(kanji) => format!("- {} ({kanji}) : {}", w.kana, w.meanings.join("; ")),
                None => format!("- {} : {}", w.kana, w.meanings.join("; ")),
            };
            if w.word_type.as_deref() == Some("expression") {
                format!("{line} [{EXPRESSION_NOTE}]")
            } else {
                line
            }
        })
        .collect();
    let grammar: Vec<String> = knowledge
        .grammar
        .iter()
        .map(|g| {
            format!(
                "- {} : {}",
                g.title,
                truncate(&g.explanation, MAX_EXPLANATION_CHARS)
            )
        })
        .collect();
    let grammar = if grammar.is_empty() {
        "(aucun point saisi)".to_string()
    } else {
        grammar.join("\n")
    };
    let verb_forms = verb_form_rule(knowledge);

    format!(
        "Règles strictes :\n\
         1. Vocabulaire : UNIQUEMENT les mots de la liste ci-dessous (conjugués si besoin), \
         plus les particules autorisées.\n\
         2. Grammaire : UNIQUEMENT les points de la liste ci-dessous, plus la copule polie \
         です (D11). Les formes verbales permises sont celles de la règle 5.\n\
         3. {} Écris avec leur kanji les mots de la liste qui en ont un.\n\
         4. Dans `words`, liste les noms, verbes, adjectifs et adverbes de ton japonais, à leur \
         forme du dictionnaire, écrits exactement comme dans la liste de vocabulaire \
         (sans les particules ni です / ます).\n\
         5. {verb_forms}\n\n\
         Vocabulaire :\n{}\n\nGrammaire :\n{grammar}\n\n{}",
        writing_rule(&allowed_kanji(knowledge)),
        vocabulary.join("\n"),
        particle_rule(knowledge),
    )
}

// Emplois de particules autorisés (D38 A), regroupés par particule dans l'ordre du catalogue :
// "- に : Destination ; Moment précis".
fn particle_rule(knowledge: &Knowledge) -> String {
    let mut groups: Vec<(&str, Vec<&str>)> = Vec::new();
    for p in &knowledge.particles {
        match groups
            .iter_mut()
            .find(|(particle, _)| *particle == p.particle)
        {
            Some((_, usages)) => usages.push(&p.usage),
            None => groups.push((&p.particle, vec![&p.usage])),
        }
    }
    if groups.is_empty() {
        return "Particules : aucun emploi connu pour l'instant ; utilise le moins de \
                particules possible."
            .to_string();
    }
    let lines: Vec<String> = groups
        .iter()
        .map(|(particle, usages)| format!("- {particle} : {}", usages.join(" ; ")))
        .collect();
    format!(
        "Particules : n'utilise que ces emplois (aucune autre particule, aucun autre emploi) :\n{}",
        lines.join("\n")
    )
}

// Rappel des kanji mot par mot : une consigne générale sur les kanji est ignorée par le modèle.
pub(super) fn kanji_reminder(knowledge: &Knowledge) -> Option<String> {
    let with_kanji: Vec<String> = knowledge
        .words
        .iter()
        .filter_map(|w| w.kanji.as_ref().map(|k| format!("{k} (pas {})", w.kana)))
        .collect();
    if with_kanji.is_empty() {
        None
    } else {
        Some(format!(
            "Écris obligatoirement : {}.",
            with_kanji.join(", ")
        ))
    }
}

// Tirage au sort d'un indice dans 0..len, sans dépendance : les nanosecondes varient à chaque appel.
// Suffisant pour varier des consignes ; pas pour de la sécurité.
pub(super) fn pick_index(len: usize) -> usize {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as usize)
        .unwrap_or(0);
    if len == 0 { 0 } else { nanos % len }
}

// D74 B : nombre maximal de mots de vocabulaire envoyés à l'IA par demande. Au-delà, le prompt
// dépasse la fenêtre de contexte d'Ollama, et un petit modèle suit mal une longue liste.
pub(super) const MAX_PROMPT_WORDS: usize = 60;
// Part de verbes réservée dans la sélection : sans verbe, pas de phrase verbale possible.
const PROMPT_VERB_QUOTA: usize = 15;

// Sélection envoyée à l'IA (D74 B) : une copie de mes connaissances dont le vocabulaire est
// réduit à MAX_PROMPT_WORDS mots. Priorité aux mots à travailler (`focus`) et à la copule です,
// puis des verbes et d'autres mots au hasard. Seule la liste de vocabulaire change : le
// garde-fou, lui, vérifie toujours la phrase contre toutes mes connaissances.
pub(super) fn prompt_sample(knowledge: &Knowledge) -> Knowledge {
    let words = &knowledge.words;
    if words.len() <= MAX_PROMPT_WORDS {
        return knowledge.clone();
    }
    let mut chosen = vec![false; words.len()];
    let mut count = 0;
    // Ajoute le mot n° i s'il n'est pas déjà pris et qu'il reste de la place.
    fn take(i: usize, chosen: &mut [bool], count: &mut usize) {
        if !chosen[i] && *count < MAX_PROMPT_WORDS {
            chosen[i] = true;
            *count += 1;
        }
    }
    // 1. Mots à travailler et copule.
    for (i, w) in words.iter().enumerate() {
        let is_focus = knowledge
            .focus
            .iter()
            .any(|f| f.kana == w.kana && f.kanji == w.kanji);
        if is_focus || is_copula(&w.kana) {
            take(i, &mut chosen, &mut count);
        }
    }
    // 2. Puis au hasard : d'abord des verbes jusqu'au quota, ensuite les autres mots.
    let order = shuffled_indices(words.len());
    let mut verbs = 0;
    for &i in &order {
        if verbs < PROMPT_VERB_QUOTA && is_verb_type(words[i].word_type.as_deref()) && !chosen[i] {
            take(i, &mut chosen, &mut count);
            verbs += 1;
        }
    }
    for &i in &order {
        take(i, &mut chosen, &mut count);
    }
    // Ordre d'origine conservé (celui des leçons) : la liste reste lisible.
    let mut sample = knowledge.clone();
    sample.words = words
        .iter()
        .zip(&chosen)
        .filter(|(_, keep)| **keep)
        .map(|(w, _)| w.clone())
        .collect();
    sample
}

fn is_verb_type(word_type: Option<&str>) -> bool {
    matches!(word_type, Some("ru_verb" | "u_verb" | "irregular_verb"))
}

// Indices 0..len mélangés (Fisher-Yates), sans dépendance : générateur xorshift amorcé par
// l'horloge, comme `pick_index`. Suffisant pour varier les consignes ; pas pour de la sécurité.
fn shuffled_indices(len: usize) -> Vec<usize> {
    let mut state = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0)
        | 1; // xorshift reste bloqué à 0 : on évite cette graine
    let mut next = move || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        state
    };
    let mut indices: Vec<usize> = (0..len).collect();
    for i in (1..len).rev() {
        let j = (next() % (i as u64 + 1)) as usize;
        indices.swap(i, j);
    }
    indices
}

// Modèle des essais réels (tests ignorés) : variable KOUGAKUSHIN_MODEL, sinon le modèle par défaut.
#[cfg(test)]
pub(super) fn test_model() -> String {
    std::env::var("KOUGAKUSHIN_MODEL").unwrap_or_else(|_| "gemma4:e4b-it-q4_K_M".to_string())
}

#[cfg(test)]
mod tests {
    use super::{knowledge_rules, normalize_japanese, unknown_words};
    use crate::conjugation::{VerbForm, VerbType, conjugate};
    use crate::items::{Knowledge, KnownWord};
    use crate::particles::KnownParticleUsage;

    fn word(kana: &str, kanji: Option<&str>) -> KnownWord {
        KnownWord {
            kana: kana.into(),
            kanji: kanji.map(String::from),
            meanings: vec!["x".into()],
            word_type: None,
        }
    }

    // D74 B : la sélection garde les mots prioritaires, réserve des verbes, respecte la limite
    // et l'ordre d'origine ; une petite base est envoyée en entier.
    #[test]
    fn selection_de_mots_pour_le_prompt() {
        use super::{MAX_PROMPT_WORDS, prompt_sample};

        let small = Knowledge {
            words: (0..10).map(|i| word(&format!("w{i}"), None)).collect(),
            ..Default::default()
        };
        assert_eq!(prompt_sample(&small).words, small.words);

        let mut big = Knowledge::default();
        for i in 0..200 {
            let mut w = word(&format!("n{i}"), None);
            if i % 4 == 0 {
                w.word_type = Some("u_verb".into());
            }
            big.words.push(w);
        }
        big.words.push(word("です", None));
        big.focus = vec![word("n199", None), word("n7", None)];

        for _ in 0..20 {
            let sample = prompt_sample(&big);
            let kana: Vec<&str> = sample.words.iter().map(|w| w.kana.as_str()).collect();
            assert_eq!(kana.len(), MAX_PROMPT_WORDS);
            assert!(kana.contains(&"です") && kana.contains(&"n199") && kana.contains(&"n7"));
            let verbs = sample
                .words
                .iter()
                .filter(|w| w.word_type.as_deref() == Some("u_verb"))
                .count();
            assert!(verbs >= 15, "{verbs} verbes");
            // Ordre d'origine : les indices relus dans la base sont croissants.
            let positions: Vec<usize> = sample
                .words
                .iter()
                .map(|s| big.words.iter().position(|w| w == s).unwrap())
                .collect();
            assert!(positions.windows(2).all(|p| p[0] < p[1]));
        }
    }

    #[test]
    fn katakana_inconnu_detecte_meme_non_declare() {
        let knowledge = Knowledge {
            words: vec![word("コーヒー", None)],
            ..Knowledge::default()
        };
        // テーブル n'est pas déclaré par l'IA, mais repéré ; コーヒー est connu ; ponctuation ignorée.
        let unknown = unknown_words(
            "コーヒー を どうぞ。 テーブル は どこ ですか？",
            &[],
            &knowledge,
        );
        assert_eq!(unknown, ["テーブル"]);
    }

    fn usage(particle: &str, usage: &str) -> KnownParticleUsage {
        KnownParticleUsage {
            particle: particle.into(),
            usage: usage.into(),
        }
    }

    #[test]
    fn particule_sans_emploi_coche_signalee_dans_la_phrase_et_les_mots_declares() {
        let knowledge = Knowledge {
            words: vec![word("がっこう", None), word("いく", None)],
            particles: vec![usage("に", "Destination")],
            unknown_particles: vec!["は".into(), "を".into(), "から".into()],
            ..Knowledge::default()
        };
        // は repéré dans la phrase (ponctuation retirée), から déclaré par l'IA ;
        // に a un emploi coché ; です et ます restent toujours connus.
        let unknown = unknown_words(
            "わたし は、 がっこう に いきます。",
            &["から".into(), "に".into(), "です".into(), "ます".into()],
            &knowledge,
        );
        assert_eq!(unknown, ["から", "は"]);
        // Une particule collée à un mot n'est pas isolée, donc pas repérée (limite connue).
        assert!(unknown_words("わたしは がっこう に いきます", &[], &knowledge).is_empty());
    }

    #[test]
    fn particule_absente_du_catalogue_ou_coche_reste_connue() {
        let knowledge = Knowledge {
            particles: vec![usage("や", "Liste non exhaustive")],
            ..Knowledge::default()
        };
        // や ne fait pas partie des mots connus d'office : connu ici grâce à son emploi coché.
        assert!(
            unknown_words("りんご や みかん", &["や".into(), "は".into()], &knowledge).is_empty()
        );
    }

    #[test]
    fn mot_a_moitie_en_kanji_connu() {
        let word = |kana: &str, kanji: &str| KnownWord {
            kana: kana.into(),
            kanji: Some(kanji.into()),
            meanings: vec![],
            word_type: Some("noun".into()),
        };
        let knowledge = Knowledge {
            words: vec![word("にほんご", "日本語"), word("どようび", "土曜日")],
            ..Knowledge::default()
        };
        // Cas réels du 2026-12-14.
        let declared = ["日本ご".to_string(), "土ようび".to_string()];
        assert!(unknown_words("", &declared, &knowledge).is_empty());
        // Début ou fin qui ne correspond pas : inconnu.
        assert_eq!(
            unknown_words("", &["日ようび".into()], &knowledge),
            ["日ようび"]
        );
        assert_eq!(
            unknown_words("", &["日本じん".into()], &knowledge),
            ["日本じん"]
        );
    }

    #[test]
    fn kana_des_titres_de_grammaire_connus() {
        let knowledge = Knowledge {
            grammar: vec![crate::items::KnownGrammar {
                title: "verbe (radical en -ます) + たい (vouloir)".into(),
                explanation: String::new(),
            }],
            ..Knowledge::default()
        };
        // Cas réel du 2026-12-14 : たい déclaré seul par le modèle.
        assert!(unknown_words("", &["たい".into()], &knowledge).is_empty());
        assert_eq!(unknown_words("", &["こと".into()], &knowledge), ["こと"]);
    }

    #[test]
    fn consignes_listent_les_emplois_de_particules_coches() {
        let knowledge = Knowledge {
            particles: vec![
                usage("に", "Destination"),
                usage("に", "Moment précis"),
                usage("で", "Lieu de l'action"),
            ],
            ..Knowledge::default()
        };
        let rules = knowledge_rules(&knowledge);
        assert!(rules.contains("Particules : n'utilise que ces emplois"));
        assert!(rules.contains("- に : Destination ; Moment précis\n- で : Lieu de l'action"));
        assert!(knowledge_rules(&Knowledge::default()).contains("aucun emploi connu"));
    }

    #[test]
    fn katakana_de_mots_connus_mixtes_ou_en_morceaux() {
        let knowledge = Knowledge {
            words: vec![word("アラビアご", None), word("ラ ブヤディス", None)],
            ..Knowledge::default()
        };
        // Cas mesurés le 2026-11-25 : アラビア (de アラビアご, écrit アラビア語 par l'IA) et
        // ブヤディス étaient signalés. Le kanji 語, lui, reste vérifié à part.
        assert!(unknown_words("アラビアご と アラビア", &[], &knowledge).is_empty());
        assert!(unknown_words("ラ ブヤディス です", &[], &knowledge).is_empty());
        assert_eq!(unknown_words("アラビ です", &[], &knowledge), ["アラビ"]);
    }

    #[test]
    fn normalisation_ignore_espaces_ponctuation_et_kanji_connus() {
        let knowledge = Knowledge {
            words: vec![
                word("たべる", Some("食べる")),
                word("がっこう", Some("学校")),
                word("いく", Some("行く")),
            ],
            ..Knowledge::default()
        };
        let n = |t: &str| normalize_japanese(t, &knowledge);
        assert_eq!(n("すしを食べます。"), n("すし を たべます"));
        assert_eq!(n("学校 に 行きます！"), "がっこうにいきます");
        assert_ne!(n("すし を たべます"), n("すし が たべます"));
    }

    // Mes verbes たべる (食べる) et くる (来る), avec leurs tableaux de conjugaison.
    fn verbs_knowledge(verb_forms: Vec<VerbForm>) -> Knowledge {
        Knowledge {
            words: vec![word("たべる", Some("食べる")), word("くる", Some("来る"))],
            verb_forms,
            conjugations: vec![
                conjugate("たべる", Some("食べる"), VerbType::Ru).unwrap(),
                conjugate("くる", Some("来る"), VerbType::Irregular).unwrap(),
            ],
            ..Knowledge::default()
        }
    }

    #[test]
    fn garde_fou_reconnait_les_formes_conjuguees_de_mes_verbes() {
        let knowledge = verbs_knowledge(vec![VerbForm::Masu]);
        let declared: Vec<String> = ["たべます", "食べて", "来なかった", "のみます"]
            .into_iter()
            .map(String::from)
            .collect();
        assert_eq!(
            unknown_words("", &declared, &knowledge),
            ["のみます"] // のむ n'est pas dans ma base
        );
    }

    #[test]
    fn garde_fou_reconnait_les_formes_de_la_copule() {
        // です rangé en verbe irrégulier (D55) : でした, じゃありません ne sont plus des intrus.
        let knowledge = Knowledge {
            words: vec![word("です", None)],
            conjugations: vec![conjugate("です", None, VerbType::Irregular).unwrap()],
            ..Knowledge::default()
        };
        let declared: Vec<String> = ["でした", "じゃありません"].map(String::from).to_vec();
        assert!(unknown_words("", &declared, &knowledge).is_empty());
    }

    #[test]
    fn garde_fou_reconnait_la_forme_negative_de_mes_adjectifs() {
        let knowledge = Knowledge {
            words: vec![word("たかい", Some("高い"))],
            adjective_forms: crate::conjugation::adjective_negative(
                "たかい",
                Some("高い"),
                crate::conjugation::AdjectiveType::I,
            )
            .unwrap(),
            ..Knowledge::default()
        };
        let declared: Vec<String> = ["たかくない", "高くないです", "やすくない"]
            .map(String::from)
            .to_vec();
        assert_eq!(unknown_words("", &declared, &knowledge), ["やすくない"]);
    }

    #[test]
    fn normalisation_des_kanji_dont_la_lecture_change() {
        let knowledge = verbs_knowledge(vec![VerbForm::Masu]);
        let n = |t: &str| normalize_japanese(t, &knowledge);
        // 来る se lit く, mais 来ます se lit きます et 来ない こない.
        assert_eq!(n("あした 来ます"), "あしたきます");
        assert_eq!(n("来ない"), "こない");
        assert_eq!(n("食べました"), "たべました");
    }

    #[test]
    fn expression_signalee_dans_le_vocabulaire() {
        let mut greeting = word("はじめまして", None);
        greeting.word_type = Some("expression".into());
        let knowledge = Knowledge {
            words: vec![greeting, word("ねこ", None)],
            ..Knowledge::default()
        };
        let rules = knowledge_rules(&knowledge);
        assert!(rules.contains(&format!("- はじめまして : x [{}]", super::EXPRESSION_NOTE)));
        assert!(rules.contains(
            "- ねこ : x
"
        ));
    }

    #[test]
    fn consignes_limitees_aux_formes_connues() {
        let rules = knowledge_rules(&verbs_knowledge(vec![VerbForm::Masu, VerbForm::Te]));
        assert!(rules.contains("UNIQUEMENT à ces formes : ます (たべます), て (たべて)."));
        let none = knowledge_rules(&verbs_knowledge(vec![]));
        assert!(none.contains("aucune forme verbale n'est encore connue"));
    }
}

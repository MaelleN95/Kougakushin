// Garde-fou des mots de famille (vers le japonais). L'élève ne voit que la phrase française :
// si elle ne précise pas l'âge ("ma sœur" : grande ou petite ?) ou si la personne n'est pas
// la mienne ("le petit frère de ..." : おとうと ou おとうとさん ?), tous les mots compatibles
// sont justes. Mesure du 2026-12-03 : malgré la consigne, le correcteur gardait le mot de la
// référence (いもうと jugé "presque" pour "Ma sœur", référence あね) : 3 cas justes sur 3 refusés.
// Comme le garde-fou du pluriel, il ne fait que relever un verdict à "correct", jamais l'inverse.

use super::knowledge_prompt::normalize_japanese;
use crate::items::Knowledge;

// Un mot de famille : kana, aîné (None = sans notion d'âge), forme humble (la mienne).
struct FamilyWord {
    kana: &'static str,
    older: Option<bool>,
    humble: bool,
}

const fn word(kana: &'static str, older: Option<bool>, humble: bool) -> FamilyWord {
    FamilyWord {
        kana,
        older,
        humble,
    }
}

// Groupes : nom français (singulier), puis les mots japonais qu'il peut traduire.
const GROUPS: [(&str, &[FamilyWord]); 4] = [
    (
        "sœur",
        &[
            word("おねえさん", Some(true), false),
            word("いもうとさん", Some(false), false),
            word("あね", Some(true), true),
            word("いもうと", Some(false), true),
        ],
    ),
    (
        "frère",
        &[
            word("おにいさん", Some(true), false),
            word("おとうとさん", Some(false), false),
            word("あに", Some(true), true),
            word("おとうと", Some(false), true),
        ],
    ),
    (
        "mère",
        &[word("おかあさん", None, false), word("はは", None, true)],
    ),
    (
        "père",
        &[word("おとうさん", None, false), word("ちち", None, true)],
    ),
];

// Ce que la phrase française dit du nom : âge (Some(true) = aîné) et "à moi".
// None si le nom est absent, ou employé deux fois avec des précisions différentes.
fn french_precision(french: &str, noun: &str) -> Option<(Option<bool>, bool)> {
    let lower = french.to_lowercase().replace(['\u{2019}', '\''], "' ");
    let words: Vec<&str> = lower
        .split(|c: char| c.is_whitespace() || ".,;:!?\"()".contains(c))
        .filter(|w| !w.is_empty())
        .collect();
    let mut found: Option<(Option<bool>, bool)> = None;
    for (index, w) in words.iter().enumerate() {
        if w.trim_end_matches(['s', 'x']) != noun {
            continue;
        }
        let before = index.checked_sub(1).map(|i| words[i]);
        let (older, owner_index) = match before {
            Some("grande" | "grand" | "grandes" | "grands") => (Some(true), index.checked_sub(2)),
            Some("petite" | "petit" | "petites" | "petits") => (Some(false), index.checked_sub(2)),
            _ => (None, index.checked_sub(1)),
        };
        let mine = owner_index.is_some_and(|i| matches!(words[i], "ma" | "mon" | "mes"));
        if found.is_some_and(|f| f != (older, mine)) {
            return None;
        }
        found = Some((older, mine));
    }
    found
}

// Phrase japonaise normalisée où chaque mot de famille accepté par le français est remplacé
// par un repère commun : deux phrases égales après ce remplacement ne diffèrent que par un
// choix que le français laissait libre.
fn with_family_marks(text: &str, french: &str, reference: &str, knowledge: &Knowledge) -> String {
    let mut normalized = normalize_japanese(text, knowledge);
    let reference = normalize_japanese(reference, knowledge);
    for (index, (noun, group)) in GROUPS.iter().enumerate() {
        let Some((older, mine)) = french_precision(french, noun) else {
            continue;
        };
        let mut allowed: Vec<&str> = group
            .iter()
            .filter(|w| older.is_none() || w.older.is_none() || w.older == older)
            // "ma sœur" : formes humbles, plus le mot de la référence (jugé juste par l'IA).
            .filter(|w| !mine || w.humble || reference.contains(w.kana))
            .map(|w| w.kana)
            .collect();
        // Mots les plus longs d'abord : おとうとさん avant おとうと.
        allowed.sort_by_key(|k| std::cmp::Reverse(k.chars().count()));
        let mark = format!("〔{index}〕");
        for kana in allowed {
            normalized = normalized.replace(kana, &mark);
        }
    }
    normalized
}

// Vrai si ma réponse ne diffère de la référence que par des mots de famille que la phrase
// française ne permettait pas de départager.
pub(super) fn same_up_to_family(
    answer: &str,
    reference: &str,
    french: &str,
    knowledge: &Knowledge,
) -> bool {
    let answer_marked = with_family_marks(answer, french, reference, knowledge);
    let reference_marked = with_family_marks(reference, french, reference, knowledge);
    answer_marked != normalize_japanese(answer, knowledge) && answer_marked == reference_marked
}

#[cfg(test)]
mod tests {
    use super::*;

    fn same(answer: &str, reference: &str, french: &str) -> bool {
        same_up_to_family(answer, reference, french, &Knowledge::default())
    }

    #[test]
    fn soeur_sans_age_tous_les_choix_justes() {
        assert!(same(
            "いもうと は がくせい です",
            "あね は がくせい です",
            "Ma sœur est étudiante."
        ));
        // Cas réel du 2026-12-03 (capture) : "de ma sœur" + "le petit frère" (pas le mien).
        let reference = "おねえさん の おとうと は がくせい です";
        let french = "Le petit frère de ma sœur est étudiant.";
        assert!(same(
            "おねえさんのおとうとさんはがくせいです。",
            reference,
            french
        ));
        assert!(same(
            "いもうと の おとうと は がくせい です",
            reference,
            french
        ));
    }

    #[test]
    fn precision_francaise_respectee() {
        // "Ma grande sœur" : いもうと reste faux.
        assert!(!same(
            "いもうと は がくせい です",
            "あね は がくせい です",
            "Ma grande sœur est étudiante."
        ));
        // "Mon petit frère" : la forme polie おとうとさん est pour la famille d'un autre.
        assert!(!same(
            "おとうとさん は がくせい です",
            "おとうと は がくせい です",
            "Mon petit frère est étudiant."
        ));
        // Autre mot que la famille : rien n'est relevé.
        assert!(!same(
            "いもうと は せんせい です",
            "あね は がくせい です",
            "Ma sœur est étudiante."
        ));
        assert!(!same(
            "ちち は がくせい です",
            "あね は がくせい です",
            "Ma sœur est étudiante."
        ));
    }

    #[test]
    fn precisions_contradictoires_ignorees() {
        assert_eq!(
            french_precision("Ma grande sœur et sa petite sœur.", "sœur"),
            None
        );
        assert_eq!(french_precision("Mes sœurs.", "sœur"), Some((None, true)));
    }
}

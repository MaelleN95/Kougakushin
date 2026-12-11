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

// Choix libres repérés dans une réponse qui ne diffère de la référence que par eux.
// Tous faux : réponse identique à la référence (espaces, ponctuation, kanji / kana mis à part).
#[derive(Debug, PartialEq)]
pub(super) struct FreeChoices {
    pub(super) family: bool, // mot de famille que le français ne départageait pas
    pub(super) negative: bool, // じゃないです pour じゃありません (ou l'inverse), etc.
    pub(super) wa: bool,     // は à la place de が ou を dans une phrase négative (D165 A)
}

// Phrase négative : ses formes polies et neutres en kana (normalisée, donc sans espaces).
fn is_negative(normalized: &str) -> bool {
    ["ない", "ません", "なかった"]
        .iter()
        .any(|n| normalized.contains(n))
}

// Négations polies équivalentes, remplacées par un repère commun. Toutes sont du japonais poli
// correct ; 〜ないです est même la plus courante à l'oral. Mesure du 2026-12-11 : le
// correcteur jugeait すきじゃないです "informel" face à すきじゃありません.
// Plus longues d'abord (passé avant présent).
const POLITE_NEGATIVES: [(&str, &[&str]); 4] = [
    (
        "〔否過〕",
        &[
            "じゃありませんでした",
            "ではありませんでした",
            "じゃなかったです",
            "ではなかったです",
        ],
    ),
    ("〔く否過〕", &["くありませんでした", "くなかったです"]),
    (
        "〔否〕",
        &[
            "じゃありません",
            "ではありません",
            "じゃないです",
            "ではないです",
        ],
    ),
    ("〔く否〕", &["くありません", "くないです"]),
];

fn with_negative_marks(normalized: &str) -> String {
    let mut text = normalized.to_string();
    for (mark, forms) in POLITE_NEGATIVES {
        for form in forms {
            text = text.replace(form, mark);
        }
    }
    text
}

// Vrai si les deux phrases ont la même longueur et ne diffèrent qu'à des places où ma réponse
// a は et la référence が ou を (une particule d'un caractère contre une autre).
fn only_wa_for_ga_or_wo(answer: &str, reference: &str) -> bool {
    let answer: Vec<char> = answer.chars().collect();
    let reference: Vec<char> = reference.chars().collect();
    answer.len() == reference.len()
        && answer
            .iter()
            .zip(&reference)
            .all(|(a, r)| a == r || (*a == 'は' && matches!(r, 'が' | 'を')))
}

// Vrai si ma réponse et la référence sont égales en tolérant les choix libres activés.
fn equal_with(
    answer: &str,
    reference: &str,
    french: &str,
    knowledge: &Knowledge,
    allowed: &FreeChoices,
) -> bool {
    let prepare = |text: &str| {
        let text = if allowed.family {
            with_family_marks(text, french, reference, knowledge)
        } else {
            normalize_japanese(text, knowledge)
        };
        if allowed.negative {
            with_negative_marks(&text)
        } else {
            text
        }
    };
    let (answer, reference_prepared) = (prepare(answer), prepare(reference));
    answer == reference_prepared
        || (allowed.wa
            && is_negative(&normalize_japanese(reference, knowledge))
            && only_wa_for_ga_or_wo(&answer, &reference_prepared))
}

// Garde-fou des choix libres (vers le japonais) : ma réponse ne diffère de la référence que
// par des mots de famille que le français laisse libres, une négation polie équivalente, et /
// ou は à la place de が ou を dans une phrase négative. Mesure du 2026-12-11 : avec plusieurs
// écarts dans une même phrase (あね pour おねえさん et しょうせつは pour しょうせつが ;
// ものは pour ものが et すきじゃないです pour すきじゃありません), les consignes ne
// suffisaient pas et l'ancien garde-fou (famille seule) ne s'appliquait pas.
// None si la réponse diffère autrement. Chaque choix est marqué utilisé si, sans lui, les
// phrases ne seraient plus égales.
pub(super) fn free_choices(
    answer: &str,
    reference: &str,
    french: &str,
    knowledge: &Knowledge,
) -> Option<FreeChoices> {
    let all = FreeChoices {
        family: true,
        negative: true,
        wa: true,
    };
    if !equal_with(answer, reference, french, knowledge, &all) {
        return None;
    }
    let needed = |without: FreeChoices| !equal_with(answer, reference, french, knowledge, &without);
    Some(FreeChoices {
        family: needed(FreeChoices {
            family: false,
            ..all
        }),
        negative: needed(FreeChoices {
            negative: false,
            ..all
        }),
        wa: needed(FreeChoices { wa: false, ..all }),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn same(answer: &str, reference: &str, french: &str) -> bool {
        free_choices(answer, reference, french, &Knowledge::default())
            == Some(FreeChoices {
                family: true,
                negative: false,
                wa: false,
            })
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

    fn choices(answer: &str, reference: &str, french: &str) -> Option<FreeChoices> {
        free_choices(answer, reference, french, &Knowledge::default())
    }

    #[test]
    fn wa_en_negation_avec_ou_sans_mot_de_famille() {
        // Cas réel du 2026-12-11 : あね pour おねえさん ET は pour が, en négation.
        let reference = "おねえさん は ふるい しょうせつ が すきじゃないです。";
        let french = "Ma grande sœur n'aime pas les vieux romans.";
        assert_eq!(
            choices(
                "あねはふるいしょうせつはすきじゃないです。",
                reference,
                french
            ),
            Some(FreeChoices {
                family: true,
                negative: false,
                wa: true
            })
        );
        // は seul, même mot de famille.
        assert_eq!(
            choices(
                "おねえさんはふるいしょうせつはすきじゃないです",
                reference,
                french
            ),
            Some(FreeChoices {
                family: false,
                negative: false,
                wa: true
            })
        );
        // を en négation : にくを たべません => にくは たべません.
        assert_eq!(
            choices(
                "にく は たべません",
                "にく を たべません",
                "Je ne mange pas de viande."
            ),
            Some(FreeChoices {
                family: false,
                negative: false,
                wa: true
            })
        );
    }

    #[test]
    fn wa_hors_negation_ou_autre_ecart_refuse() {
        // Phrase affirmative : は pour が n'est pas couvert par la règle.
        assert_eq!(
            choices(
                "ねこ は すき です",
                "ねこ が すき です",
                "J'aime les chats."
            ),
            None
        );
        // Négation, mais une autre différence (を pour が) : l'IA garde la main.
        assert_eq!(
            choices(
                "しょうせつ を すきじゃないです",
                "しょうせつ が すきじゃないです",
                "Je n'aime pas les romans."
            ),
            None
        );
        // Sens inverse (が pour は de la référence) : non couvert.
        assert_eq!(
            choices(
                "しょうせつ が すきじゃないです",
                "しょうせつ は すきじゃないです",
                "Je n'aime pas les romans."
            ),
            None
        );
        // "Ma petite sœur" précisé : あね reste faux, même avec は.
        assert_eq!(
            choices(
                "あね は しょうせつ は すきじゃないです",
                "いもうと は しょうせつ が すきじゃないです",
                "Ma petite sœur n'aime pas les romans."
            ),
            None
        );
    }

    #[test]
    fn negation_polie_equivalente() {
        // Cas réel du 2026-12-11 : ものは pour ものが ET じゃないです pour じゃありません.
        assert_eq!(
            choices(
                "ジョナタンはあかのものはすきじゃないです。",
                "ジョナタン は あか の もの が すきじゃありません。",
                "Jonathan n'aime pas les choses rouges."
            ),
            Some(FreeChoices {
                family: false,
                negative: true,
                wa: true
            })
        );
        // Adjectif en い, au passé.
        assert_eq!(
            choices(
                "ほん は たかくなかったです",
                "ほん は たかくありませんでした",
                "Le livre n'était pas cher."
            ),
            Some(FreeChoices {
                family: false,
                negative: true,
                wa: false
            })
        );
        // Forme neutre (すきじゃない) : pas polie, non couverte.
        assert_eq!(
            choices(
                "ジョナタン は あか の もの が すきじゃない",
                "ジョナタン は あか の もの が すきじゃありません",
                "Jonathan n'aime pas les choses rouges."
            ),
            None
        );
    }
}

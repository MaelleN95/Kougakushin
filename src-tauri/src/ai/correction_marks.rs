// Mots de la correction qui diffèrent de ma traduction, à afficher en rouge (D106).
// Calcul fait par le code et non par l'IA : un petit modèle situe mal ses propres corrections.
// Principe : la correction est découpée en mots (l'IA met une espace entre chaque mot, D10),
// puis comparée à ma réponse par plus longue sous-suite commune (LCS). Un mot de la correction
// dont une partie ne se retrouve pas, dans l'ordre, dans ma réponse est marqué "changé".

use super::knowledge_prompt::{is_kanji, normalize_japanese};
use crate::items::Knowledge;

// Morceau de la correction affichée : texte tel quel (espaces compris) et drapeau d'erreur.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub(crate) struct CorrectionPart {
    pub(super) text: String,
    pub(super) changed: bool,
}

// Pour chaque élément de `b` : vrai s'il appartient à une plus longue sous-suite commune
// avec `a`. Programmation dynamique classique, en O(len(a) x len(b)) : quelques dizaines
// de caractères ici.
fn matched_in_b<T: PartialEq>(a: &[T], b: &[T]) -> Vec<bool> {
    // table[i][j] = longueur de la LCS de a[i..] et b[j..] (calculée depuis la fin).
    let mut table = vec![vec![0usize; b.len() + 1]; a.len() + 1];
    for i in (0..a.len()).rev() {
        for j in (0..b.len()).rev() {
            table[i][j] = if a[i] == b[j] {
                table[i + 1][j + 1] + 1
            } else {
                table[i + 1][j].max(table[i][j + 1])
            };
        }
    }
    // Remontée : on suit un chemin de longueur maximale en notant les éléments communs.
    let mut matched = vec![false; b.len()];
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        if a[i] == b[j] {
            matched[j] = true;
            i += 1;
            j += 1;
        } else if table[i + 1][j] >= table[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    matched
}

// Découpe en mots et en espaces, dans l'ordre : ("あさ", false), (" ", true), ...
fn split_words(text: &str) -> Vec<(&str, bool)> {
    let mut units = Vec::new();
    let mut start = 0;
    let mut in_space: Option<bool> = None;
    for (index, c) in text.char_indices() {
        let space = c.is_whitespace();
        if in_space.is_some_and(|s| s != space) {
            units.push((&text[start..index], !space));
            start = index;
        }
        in_space = Some(space);
    }
    if let Some(space) = in_space {
        units.push((&text[start..], space));
    }
    units
}

// Assemble les morceaux : mots changés en rouge, et une espace entre deux mots rouges
// devient rouge aussi (le soulignement ne se coupe pas). Morceaux voisins de même état fusionnés.
fn build_parts(units: &[(&str, bool)], changed: &[bool]) -> Vec<CorrectionPart> {
    let mut parts: Vec<CorrectionPart> = Vec::new();
    for (index, (text, is_space)) in units.iter().enumerate() {
        let flag = if *is_space {
            index > 0 && index + 1 < units.len() && changed[index - 1] && changed[index + 1]
        } else {
            changed[index]
        };
        match parts.last_mut() {
            Some(last) if last.changed == flag => last.text.push_str(text),
            _ => parts.push(CorrectionPart {
                text: (*text).to_string(),
                changed: flag,
            }),
        }
    }
    parts
}

// Correction japonaise. Comparaison caractère par caractère, après normalisation des deux
// côtés (espaces et ponctuation retirés, kanji connus remis en kana) : 行きます et いきます
// sont égaux. Si l'IA n'a mis aucune espace, chaque caractère compte comme un mot (repli :
// un kanji de plusieurs caractères, 学校, peut alors être marqué à tort).
pub(super) fn mark_japanese(
    answer: &str,
    correction: &str,
    knowledge: &Knowledge,
) -> Vec<CorrectionPart> {
    let mut units = split_words(correction);
    if units.len() == 1 {
        units = correction
            .char_indices()
            .map(|(index, c)| (&correction[index..index + c.len_utf8()], c.is_whitespace()))
            .collect();
    }
    let answer: Vec<char> = normalize_japanese(answer, knowledge).chars().collect();
    // Caractères normalisés de la correction, chacun avec l'indice du mot d'où il vient.
    let mut chars: Vec<char> = Vec::new();
    let mut owners: Vec<usize> = Vec::new();
    for (index, (text, is_space)) in units.iter().enumerate() {
        if *is_space {
            continue;
        }
        for c in normalize_japanese(text, knowledge).chars() {
            chars.push(c);
            owners.push(index);
        }
    }
    let mut changed = vec![false; units.len()];
    for (position, found) in matched_in_b(&answer, &chars).into_iter().enumerate() {
        if !found {
            changed[owners[position]] = true;
        }
    }
    build_parts(&units, &changed)
}

// Forme d'un mot français pour la comparaison : minuscules, ponctuation retirée,
// apostrophe typographique ramenée à l'apostrophe droite.
fn french_key(word: &str) -> String {
    word.to_lowercase()
        .replace('\u{2019}', "'")
        .chars()
        .filter(|c| !".,;:!?\"()«»".contains(*c))
        .collect()
}

// Correction française : comparaison mot à mot (un mot ponctuation seule n'est jamais rouge).
pub(super) fn mark_french(answer: &str, correction: &str) -> Vec<CorrectionPart> {
    let units = split_words(correction);
    let answer: Vec<String> = answer
        .split_whitespace()
        .map(french_key)
        .filter(|k| !k.is_empty())
        .collect();
    let mut keys: Vec<String> = Vec::new();
    let mut owners: Vec<usize> = Vec::new();
    for (index, (text, is_space)) in units.iter().enumerate() {
        let key = french_key(text);
        if !is_space && !key.is_empty() {
            keys.push(key);
            owners.push(index);
        }
    }
    let mut changed = vec![false; units.len()];
    for (position, found) in matched_in_b(&answer, &keys).into_iter().enumerate() {
        if !found {
            changed[owners[position]] = true;
        }
    }
    build_parts(&units, &changed)
}

// --- Ma réponse : ce qui est en trop ou faux (absent de la correction) ---
// Sans ce côté, une erreur par ajout (おとうとさん pour おとうと) ne laissait rien en rouge :
// la correction n'a pas de mot manquant (cas réel du 2026-12-03).

// Ma réponse japonaise découpée : chaque kana seul, et chaque suite de kanji d'un bloc
// (学校 se normalise en がっこう ; 学 et 校 séparés ne se normaliseraient pas).
fn japanese_units(text: &str) -> Vec<(&str, bool)> {
    let mut units: Vec<(&str, bool)> = Vec::new();
    let mut kanji_start: Option<usize> = None;
    for (index, c) in text.char_indices() {
        if is_kanji(c) {
            kanji_start.get_or_insert(index);
            continue;
        }
        if let Some(start) = kanji_start.take() {
            units.push((&text[start..index], false));
        }
        units.push((&text[index..index + c.len_utf8()], c.is_whitespace()));
    }
    if let Some(start) = kanji_start {
        units.push((&text[start..], false));
    }
    units
}

pub(super) fn mark_japanese_answer(
    answer: &str,
    correction: &str,
    knowledge: &Knowledge,
) -> Vec<CorrectionPart> {
    let units = japanese_units(answer);
    let correction: Vec<char> = normalize_japanese(correction, knowledge).chars().collect();
    let mut chars: Vec<char> = Vec::new();
    let mut owners: Vec<usize> = Vec::new();
    for (index, (text, is_space)) in units.iter().enumerate() {
        if *is_space {
            continue;
        }
        for c in normalize_japanese(text, knowledge).chars() {
            chars.push(c);
            owners.push(index);
        }
    }
    let mut changed = vec![false; units.len()];
    for (position, found) in matched_in_b(&correction, &chars).into_iter().enumerate() {
        if !found {
            changed[owners[position]] = true;
        }
    }
    build_parts(&units, &changed)
}

pub(super) fn mark_french_answer(answer: &str, correction: &str) -> Vec<CorrectionPart> {
    // Même calcul que mark_french, réponse et correction échangées.
    mark_french(correction, answer)
}

// Correction sans marque (verdict "correct") : un seul morceau.
pub(super) fn unmarked(correction: &str) -> Vec<CorrectionPart> {
    vec![CorrectionPart {
        text: correction.to_string(),
        changed: false,
    }]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::items::KnownWord;

    fn red(parts: &[CorrectionPart]) -> Vec<&str> {
        parts
            .iter()
            .filter(|p| p.changed)
            .map(|p| p.text.as_str())
            .collect()
    }

    fn joined(parts: &[CorrectionPart]) -> String {
        parts.iter().map(|p| p.text.as_str()).collect()
    }

    #[test]
    fn particule_et_mot_mal_ecrit_en_rouge() {
        // Cas réel du 2026-12-03 : オスとラリア au lieu de オーストラリア, に au lieu de で.
        let correction = "オーストラリア に パーティー に タクシー で いきます か";
        let parts = mark_japanese(
            "オスとラリアのパーティーにタクシーにいきます",
            correction,
            &Knowledge::default(),
        );
        assert_eq!(red(&parts), ["オーストラリア に", "で", "か"]);
        assert_eq!(joined(&parts), correction); // le texte n'est jamais modifié
    }

    #[test]
    fn kanji_connus_et_ponctuation_ignores() {
        let knowledge = Knowledge {
            words: vec![KnownWord {
                kana: "たべる".into(),
                kanji: Some("食べる".into()),
                meanings: vec!["manger".into()],
                word_type: None,
            }],
            ..Knowledge::default()
        };
        let parts = mark_japanese("パンが食べます", "パン を たべます 。", &knowledge);
        assert_eq!(red(&parts), ["を"]);
    }

    #[test]
    fn correction_sans_espaces_marquee_par_caractere() {
        let parts = mark_japanese("パンがたべます", "パンをたべます", &Knowledge::default());
        assert_eq!(red(&parts), ["を"]);
    }

    #[test]
    fn francais_mot_a_mot() {
        let parts = mark_french("C'est la chien de Jonathan", "C’est le chien de Jonathan.");
        assert_eq!(red(&parts), ["le"]);
        let parts = mark_french("Mon pays est France.", "Mon pays est la France.");
        assert_eq!(red(&parts), ["la"]);
    }

    #[test]
    fn mot_en_trop_marque_dans_ma_reponse() {
        // Cas réel du 2026-12-03 : "Mon petit frère est étudiant.", さん en trop.
        let answer = "おとうとさんはがくせいです。";
        let correction = "おとうと は がくせい です";
        assert!(red(&mark_japanese(answer, correction, &Knowledge::default())).is_empty());
        let parts = mark_japanese_answer(answer, correction, &Knowledge::default());
        assert_eq!(red(&parts), ["さん"]);
        assert_eq!(joined(&parts), answer);
        // Français : mot en trop dans ma réponse.
        let parts = mark_french_answer("Mon pays est la belle France.", "Mon pays est la France.");
        assert_eq!(red(&parts), ["belle"]);
        // Suite de kanji normalisée d'un bloc : 学校 = がっこう, rien en rouge.
        let knowledge = Knowledge {
            words: vec![KnownWord {
                kana: "がっこう".into(),
                kanji: Some("学校".into()),
                meanings: vec!["école".into()],
                word_type: None,
            }],
            ..Knowledge::default()
        };
        assert!(
            red(&mark_japanese_answer(
                "学校です",
                "がっこう です",
                &knowledge
            ))
            .is_empty()
        );
    }

    #[test]
    fn reponse_identique_rien_en_rouge() {
        let parts = mark_french("Mon pays est la France", "Mon pays est la France.");
        assert!(red(&parts).is_empty());
        assert_eq!(parts.len(), 1);
    }
}

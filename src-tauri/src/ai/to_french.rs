// Traduction japonais => français fiable pour des phrases écrites en kana.
// Le traducteur (TranslateGemma) se trompe sur les phrases tout en hiragana avec espaces :
// "わたし は マレーシア の ちゅうごくご が いい です" devenait "J'apprécie beaucoup la culture
// malaisienne". Le modèle principal réécrit donc d'abord la phrase en écriture normale
// (私はマレーシアの中国語がいいです), puis le traducteur traduit cette version.

use serde_json::json;

use super::client::{ChatRequest, ChatTurn, Ollama};
use super::knowledge_prompt::{FUNCTION_WORDS, is_kanji};
use crate::error::AppError;
use crate::items::Knowledge;

#[derive(serde::Deserialize)]
struct Rewritten {
    japanese: String,
}

// Vrai si les kana de `rewritten` apparaissent tous, dans l'ordre, dans `original`.
// Les kanji ajoutés remplacent des kana : la réécriture ne peut pas ajouter de kana.
// Contrôle simple qui écarte une réécriture qui aurait changé de phrase.
// Seuls les kana comptent : espaces et ponctuation ajoutés (。) sont sans effet sur le sens.
fn keeps_kana(original: &str, rewritten: &str) -> bool {
    // Hiragana et katakana (ー compris).
    let is_kana = |c: &char| ('\u{3041}'..='\u{30FF}').contains(c) && *c != '・';
    let mut source = original.chars().filter(is_kana);
    rewritten
        .chars()
        .filter(is_kana)
        .all(|c| source.any(|o| o == c))
}

const REWRITE_PROMPT: &str = "Réécris la phrase japonaise donnée en écriture japonaise \
    normale (kanji usuels, sans espaces), sans changer un seul mot, ni la conjugaison, ni le \
    sens. Garde la ponctuation.";

// Phrase en écriture normale (kanji usuels, sans espaces) ; la phrase d'origine sans espaces
// si la réécriture échoue ou change la phrase.
// Écriture imposée de mes mots présents dans la phrase : leur kanji s'ils en ont un en base,
// sinon le mot reste en kana. Mesure du 2026-12-11 : sans elle, la réécriture choisissait un
// homonyme (かい => 会 au lieu de 貝 : "une exposition" au lieu d'"un coquillage") et le
// traducteur traduisait ce mauvais mot. "かい => 貝 (coquillage) ; うち => うち (maison)".
fn writing_hint(japanese: &str, knowledge: &Knowledge) -> String {
    knowledge
        .words
        .iter()
        .zip(words_in(japanese, knowledge))
        .filter(|(_, found)| *found)
        .map(|(w, _)| {
            let written = w
                .kanji
                .as_deref()
                .map(str::trim)
                .filter(|k| k.chars().any(is_kanji))
                .unwrap_or(w.kana.trim());
            let meaning = w.meanings.first().map(|m| m.trim()).unwrap_or("");
            format!("{} => {written} ({meaning})", w.kana.trim())
        })
        .collect::<Vec<_>>()
        .join(" ; ")
}

pub(super) async fn with_kanji(
    ollama: &Ollama,
    model: &str,
    japanese: &str,
    knowledge: &Knowledge,
) -> String {
    let fallback: String = japanese.chars().filter(|c| !c.is_whitespace()).collect();
    let hint = writing_hint(japanese, knowledge);
    let system = if hint.is_empty() {
        REWRITE_PROMPT.to_string()
    } else {
        format!(
            "{REWRITE_PROMPT} Écris ces mots exactement ainsi (kanji donné, ou kana s'il n'y a \
             pas de kanji ; le sens indique de quel mot il s'agit) : {hint}."
        )
    };
    let result: Result<Rewritten, AppError> = ollama
        .chat_json(ChatRequest {
            model,
            system: &system,
            turns: &[ChatTurn::user(japanese)],
            schema: json!({
                "type": "object",
                "properties": { "japanese": { "type": "string" } },
                "required": ["japanese"]
            }),
            temperature: 0.0,
        })
        .await;
    match result {
        Ok(r) if !r.japanese.trim().is_empty() && keeps_kana(japanese, &r.japanese) => {
            r.japanese.trim().to_string()
        }
        Ok(r) => {
            log::warn!(
                "Réécriture en kanji écartée : {} => {}",
                japanese,
                r.japanese
            );
            fallback
        }
        Err(e) => {
            log::warn!("Réécriture en kanji impossible : {e}");
            fallback
        }
    }
}

// Formes sous lesquelles un mot peut apparaître dans une phrase : tel quel (espaces retirés),
// en kanji, ou par son radical s'il se conjugue (たべ de たべる, 食 de 食べる).
// Radical en kana d'au moins 2 caractères : の (de のむ) se confondrait avec la particule.
fn word_forms(kana: &str, kanji: Option<&str>) -> Vec<String> {
    let kana: String = kana.chars().filter(|c| !c.is_whitespace()).collect();
    let mut forms = vec![kana.clone()];
    let conjugable = |w: &str| {
        w.chars()
            .last()
            .is_some_and(|c| "うくぐすつぬぶむるい".contains(c))
    };
    if conjugable(&kana) {
        let stem: String = kana.chars().take(kana.chars().count() - 1).collect();
        if stem.chars().count() >= 2 {
            forms.push(stem);
        }
    }
    if let Some(kanji) = kanji.map(str::trim).filter(|k| !k.is_empty()) {
        forms.push(kanji.to_string());
        if conjugable(kanji) {
            let stem: String = kanji.chars().take(kanji.chars().count() - 1).collect();
            if stem.chars().any(is_kanji) {
                forms.push(stem);
            }
        }
    }
    forms
}

// Glossaire pour le traducteur : mes mots présents dans la phrase, avec leur sens.
// "ねこ : chat ; あさ : matin / matinée". Vide si aucun mot n'est reconnu.
// Mes mots présents dans la phrase, sans ceux qui ne sont qu'un morceau d'un mot plus long
// déjà trouvé au même endroit. Mesure du 2026-12-11 : dans エリサ は きょうし です, le
// glossaire donnait aussi きょう (aujourd'hui) et き (arbre), et la traduction est devenue
// "Elisa est une enseignante aujourd'hui.". Les formes les plus longues réservent d'abord
// leurs caractères ; une forme plus courte ne compte que hors de ces caractères.
// です (être) : sans intérêt, et présent dans presque toutes les phrases.
// Un mot ne franchit pas un espace (les phrases générées séparent les mots, D10), sauf s'il
// en contient un lui-même (ラ ブヤディス). Mesure du 2026-12-14 : ほんやさん に ほん が
// あります donnait にほん (Japon) à cheval sur に et ほん, d'où "une librairie japonaise".
// Un mot d'un seul kana (に : deux, き : arbre) ne compte qu'en mot entier entre deux espaces,
// et jamais s'il est aussi une particule : sinon la particule に devenait "deux" (2026-12-14).
// Résultat : un booléen par mot de `knowledge.words`, dans l'ordre.
fn words_in(japanese: &str, knowledge: &Knowledge) -> Vec<bool> {
    let compact: Vec<char> = japanese.chars().filter(|c| !c.is_whitespace()).collect();
    // after_space[i] : un espace précède le caractère i de `compact`.
    let mut after_space = Vec::with_capacity(compact.len());
    let mut space = false;
    for c in japanese.chars() {
        if c.is_whitespace() {
            space = true;
        } else {
            after_space.push(space);
            space = false;
        }
    }
    let mut forms: Vec<(usize, Vec<char>)> = knowledge
        .words
        .iter()
        .enumerate()
        .filter(|(_, w)| !matches!(w.kana.trim(), "です" | "だ"))
        .flat_map(|(i, w)| {
            word_forms(&w.kana, w.kanji.as_deref())
                .into_iter()
                .map(move |f| (i, f.chars().collect::<Vec<char>>()))
        })
        .filter(|(_, f)| !f.is_empty())
        .collect();
    forms.sort_by_key(|(_, f)| std::cmp::Reverse(f.len()));
    let mut taken = vec![false; compact.len()];
    let mut found = vec![false; knowledge.words.len()];
    for (index, form) in forms {
        for start in 0..compact.len().saturating_sub(form.len() - 1) {
            let span = start..start + form.len();
            let crosses_space = !knowledge.words[index]
                .kana
                .trim()
                .contains(char::is_whitespace)
                && after_space[start + 1..start + form.len()]
                    .iter()
                    .any(|s| *s);
            let whole_token = (start == 0 || after_space[start])
                && after_space.get(start + form.len()).is_none_or(|s| *s);
            let single_kana = form.len() == 1 && !is_kanji(form[0]);
            let particle = FUNCTION_WORDS.contains(&form.iter().collect::<String>().as_str());
            let short_ok = !single_kana || (whole_token && !particle);
            if compact[span.clone()] == form[..]
                && !crosses_space
                && short_ok
                && !taken[span.clone()].iter().any(|t| *t)
            {
                taken[span].iter_mut().for_each(|t| *t = true);
                found[index] = true;
            }
        }
    }
    found
}

pub(super) fn glossary(japanese: &str, knowledge: &Knowledge) -> String {
    knowledge
        .words
        .iter()
        .zip(words_in(japanese, knowledge))
        .filter(|(_, found)| *found)
        .map(|(w, _)| {
            let meaning = w
                .meanings
                .iter()
                .map(|m| m.trim())
                .filter(|m| !m.is_empty())
                .collect::<Vec<_>>()
                .join(" / ");
            format!("{} : {meaning}", w.kana.trim())
        })
        .collect::<Vec<_>>()
        .join(" ; ")
}

#[derive(serde::Deserialize)]
struct Precised {
    french: String,
}

// Consigne de la relecture des précisions. Mesure du 2026-12-03 : le traducteur perd les
// précisions du glossaire (あね "ma grande sœur" => "Ma sœur", いもうとさん => "cette personne",
// おにいさん => "votre frère"). L'élève, qui ne voit que le français, ne peut alors pas
// deviner le mot attendu (あね ou いもうと, おとうと ou おとうとさん).
const PRECISION_PROMPT: &str = "Tu relis la traduction française d'une phrase japonaise     d'exercice. Le glossaire donne le sens exact des mots de l'élève. L'élève ne verra que le     français et devra retrouver chaque mot japonais à partir de lui seul.
    Règles :
    - Âge relatif : si le glossaire dit 'grand frère', 'grande sœur', 'petit frère' ou 'petite     sœur', le français doit le dire aussi. 'frère' ou 'sœur' seul est faux : おねえさん =>     'grande sœur', いもうと => 'petite sœur'.
    - Si le glossaire dit 'la mienne' / 'le mien' seulement, écris 'ma' / 'mon'. S'il dit 'de     quelqu'un' seulement, n'écris pas 'ma' / 'mon' (écris 'sa', 'ta', 'votre', 'la ... de ...').
    - Ne change rien d'autre.
    Réponds :
    - missing : D'ABORD, en français, les précisions absentes de la traduction (ou 'rien').
    - french : la traduction complétée, naturelle. Identique à la traduction donnée s'il ne     manque rien.";

// Ajoute à la traduction les précisions du glossaire qu'elle a perdues. En cas d'échec, la
// traduction est gardée telle quelle (la relecture ne doit pas bloquer l'exercice).
pub(super) async fn keep_precisions(
    ollama: &Ollama,
    model: &str,
    japanese: &str,
    glossary: &str,
    french: String,
) -> String {
    if glossary.is_empty() {
        return french;
    }
    let result: Result<Precised, AppError> = ollama
        .chat_json(ChatRequest {
            model,
            system: PRECISION_PROMPT,
            turns: &[ChatTurn::user(format!(
                "Phrase japonaise : {japanese}
Glossaire : {glossary}
Traduction : {french}"
            ))],
            schema: json!({
                "type": "object",
                "properties": {
                    "missing": { "type": "string" },
                    "french": { "type": "string" }
                },
                "required": ["missing", "french"]
            }),
            temperature: 0.0,
        })
        .await;
    match result {
        // "?." ou "!." : point ajouté par le modèle après la ponctuation (vu à la mesure).
        Ok(p) if !p.french.trim().is_empty() => {
            p.french.trim().replace("?.", "?").replace("!.", "!")
        }
        Ok(_) => french,
        Err(e) => {
            log::warn!("Relecture des précisions impossible : {e}");
            french
        }
    }
}

#[derive(serde::Deserialize)]
struct Informal {
    french: String,
}

// Vrai si la phrase française vouvoie ("vous", "votre", "vos" comme mots entiers).
fn says_vous(french: &str) -> bool {
    french
        .to_lowercase()
        .split(|c: char| !c.is_alphabetic())
        .any(|w| matches!(w, "vous" | "votre" | "vos"))
}

// Verbe resté conjugué avec "vous" devant "tu" : "Qu'allez-tu faire ?" (2026-12-14, la
// réécriture changeait le pronom sans le verbe). La phrase vouvoyée, juste, est alors gardée.
fn verb_left_with_vous(french: &str) -> bool {
    let words: Vec<String> = french
        .to_lowercase()
        .split(|c: char| !c.is_alphabetic())
        .map(str::to_string)
        .collect();
    words
        .windows(2)
        .any(|w| w[1] == "tu" && w[0].len() > 2 && w[0].ends_with("ez"))
        || words
            .windows(2)
            .any(|w| w[0] == "tu" && w[1].len() > 2 && w[1].ends_with("ez"))
}

// Passe au tutoiement une traduction qui vouvoie : toute l'appli tutoie. Mesure du
// 2026-12-11 : malgré la consigne, le traducteur gardait "Parlez-vous japonais ?". Appel au
// modèle principal seulement si la phrase contient "vous" ; un "vous" pluriel est gardé.
// En cas d'échec, la traduction est gardée telle quelle.
async fn with_tu(ollama: &Ollama, model: &str, french: String) -> String {
    if !says_vous(&french) {
        return french;
    }
    let result: Result<Informal, AppError> = ollama
        .chat_json(ChatRequest {
            model,
            system: "Réécris la phrase française en tutoyant la personne à qui elle parle : \
                     tu, te, ton, ta, tes au lieu de vous, votre, vos, et le verbe conjugué à \
                     la 2e personne du singulier, au même temps (Qu'allez-vous faire ? => \
                     Qu'est-ce que tu vas faire ? ; Aimez-vous le thé ? => Aimes-tu le thé ? ; \
                     Vous souhaitez venir ? => Tu souhaites venir ?). Ne change rien d'autre. \
                     Si 'vous' désigne clairement plusieurs personnes, garde-le.",
            turns: &[ChatTurn::user(french.as_str())],
            schema: json!({
                "type": "object",
                "properties": { "french": { "type": "string" } },
                "required": ["french"]
            }),
            temperature: 0.0,
        })
        .await;
    match result {
        Ok(r) if !r.french.trim().is_empty() && !verb_left_with_vous(&r.french) => {
            r.french.trim().to_string()
        }
        Ok(r) => {
            log::warn!("Tutoiement écarté : {}", r.french);
            french
        }
        Err(e) => {
            log::warn!("Passage au tutoiement impossible : {e}");
            french
        }
    }
}

// `model` réécrit en kanji, `translator` traduit avec le glossaire de mes mots, puis `model`
// remet les précisions du glossaire que le traducteur a perdues (environ 0,4 s de plus).
pub(super) async fn to_french(
    ollama: &Ollama,
    model: &str,
    translator: &str,
    japanese: &str,
    knowledge: &Knowledge,
) -> Result<String, AppError> {
    let written = with_kanji(ollama, model, japanese, knowledge).await;
    let glossary = glossary(japanese, knowledge);
    let french = ollama
        .translate_ja_to_fr(translator, &written, &glossary)
        .await?;
    let french = keep_precisions(ollama, model, japanese, &glossary, french).await;
    Ok(with_tu(ollama, model, french).await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verbe_reste_au_vouvoiement() {
        assert!(verb_left_with_vous("Qu'allez-tu faire demain ?"));
        assert!(verb_left_with_vous("Tu voulez du thé ?"));
        assert!(!verb_left_with_vous("Qu'est-ce que tu vas faire demain ?"));
        assert!(!verb_left_with_vous("Aimes-tu le thé ?"));
        assert!(!verb_left_with_vous("Tu as assez de thé ?"));
    }

    #[test]
    fn vouvoiement_repere() {
        assert!(says_vous("Parlez-vous japonais ?"));
        assert!(says_vous("C'est votre chat ?"));
        assert!(!says_vous("Tu parles japonais ?"));
        assert!(!says_vous("Il y a des coquillages."));
    }

    #[test]
    fn reecriture_qui_garde_les_kana() {
        let original = "わたし は マレーシア の ちゅうごくご が いい です";
        assert!(keeps_kana(original, "私はマレーシアの中国語がいいです"));
        // Point final ajouté par le modèle (cas réel) : accepté.
        assert!(keeps_kana(original, "私はマレーシアの中国語がいいです。"));
        assert!(keeps_kana(
            "あした がっこう に いきます",
            "明日学校に行きます"
        ));
    }

    #[test]
    fn glossaire_des_mots_de_la_phrase() {
        let word = |kana: &str, kanji: Option<&str>, meaning: &str| crate::items::KnownWord {
            kana: kana.into(),
            kanji: kanji.map(String::from),
            meanings: meaning.split(';').map(String::from).collect(),
            word_type: None,
        };
        let knowledge = Knowledge {
            words: vec![
                word("ラ ブヤディス", None, "La Bouilladisse"),
                word("あさ", None, "matin;matinée"),
                word("たべる", Some("食べる"), "manger"),
                word("のむ", None, "boire"),
                word("です", None, "être"),
                word("ねこ", None, "chat"),
            ],
            ..Knowledge::default()
        };
        // Mot en deux morceaux, sens multiples, verbe conjugué ; です et les absents écartés.
        assert_eq!(
            glossary("ラ ブヤディス の あさ に たべます です", &knowledge),
            "ラ ブヤディス : La Bouilladisse ; あさ : matin / matinée ; たべる : manger"
        );
        // Kanji : radical 食べ reconnu ; の (particule) ne déclenche pas のむ.
        assert_eq!(glossary("私の食べ物", &knowledge), "たべる : manger");
        assert_eq!(glossary("こんにちは", &knowledge), "");
    }

    #[test]
    fn mot_long_prioritaire_sur_ses_morceaux() {
        let word = |kana: &str, meaning: &str| crate::items::KnownWord {
            kana: kana.into(),
            kanji: None,
            meanings: vec![meaning.into()],
            word_type: None,
        };
        let knowledge = Knowledge {
            words: vec![
                word("きょうし", "enseignant"),
                word("きょう", "aujourd'hui"),
                word("き", "arbre"),
                word("エリサ", "Elisa"),
            ],
            ..Knowledge::default()
        };
        // Cas réel du 2026-12-11 : ni きょう ni き dans きょうし.
        assert_eq!(
            glossary("エリサ は きょうし です。", &knowledge),
            "きょうし : enseignant ; エリサ : Elisa"
        );
        // Pas à cheval sur un espace : に ほん n'est pas にほん (cas réel du 2026-12-14).
        let books = Knowledge {
            words: vec![
                word("にほん", "Japon"),
                word("ほん", "livre"),
                word("ほんやさん", "librairie"),
            ],
            ..Knowledge::default()
        };
        assert_eq!(
            glossary("ほんやさん に ほん が あります。", &books),
            "ほん : livre ; ほんやさん : librairie"
        );
        assert_eq!(glossary("にほん に いきます", &books), "にほん : Japon");
        // Un seul kana : mot entier, et pas une particule.
        let short = Knowledge {
            words: vec![
                word("に", "deux"),
                word("き", "arbre"),
                word("ほん", "livre"),
            ],
            ..Knowledge::default()
        };
        assert_eq!(
            glossary("ほん に き が あります", &short),
            "き : arbre ; ほん : livre"
        );
        assert_eq!(glossary("ほんやさんに いきます", &short), "ほん : livre");
        // きょう seul, ailleurs dans la phrase : gardé.
        assert_eq!(
            glossary("きょう エリサ は きょうし です", &knowledge),
            "きょうし : enseignant ; きょう : aujourd'hui ; エリサ : Elisa"
        );
    }

    #[test]
    fn reecriture_qui_change_la_phrase() {
        let original = "わたし は マレーシア の ちゅうごくご が いい です";
        // Particule changée (が => を) et mot ajouté (とても).
        assert!(!keeps_kana(
            original,
            "私はマレーシアの中国語をとても好きです"
        ));
        // Négation ajoutée.
        assert!(!keeps_kana("あした いきます", "明日行きません"));
    }

    // Essai réel (Ollama lancé, modèles installés) : cargo test essai_reel_traduction -- --ignored
    #[test]
    #[ignore]
    fn essai_reel_traduction_d_une_phrase_en_kana() {
        tauri::async_runtime::block_on(async {
            let ollama = Ollama::new().unwrap();
            let french = to_french(
                &ollama,
                &super::super::knowledge_prompt::test_model(),
                "translategemma:4b",
                "わたし は マレーシア の ちゅうごくご が いい です",
                &Knowledge::default(),
            )
            .await
            .unwrap();
            println!("{french}");
            assert!(!french.contains("culture"), "traduction fausse : {french}");
        });
    }

    // Étapes de la traduction sur des phrases réelles mal traduites (copie de la vraie base).
    // KOUGAKUSHIN_DB=chemin/copie.db cargo test -- --ignored essai_reel_ecriture --nocapture
    #[test]
    #[ignore]
    fn essai_reel_ecriture() {
        tauri::async_runtime::block_on(async {
            let path = std::env::var("KOUGAKUSHIN_DB").unwrap();
            let pool = sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect(&format!("sqlite://{path}?mode=ro"))
                .await
                .unwrap();
            let knowledge = crate::items::find_knowledge(&pool, &[]).await.unwrap();
            let ollama = Ollama::new().unwrap();
            let model = &super::super::knowledge_prompt::test_model();
            for japanese in [
                "びじゅつかん に かい が ありますか。",
                "きょうし の うち に ソファ が あります か。",
                "もん の うえ に しろ の ほん が あります。",
                "うみ で かい を みます。",
                // Questions à quelqu'un : tutoiement attendu (2026-12-11 : "préférez-vous").
                "どんな びじゅつかん が すき です か。",
                "にほんご が わかります か。",
                "あした なに を します か。",
                "エリサ は よめます か。",
                // 2026-12-11 : きょうし laissé en kana, lu きょう (aujourd'hui) + し.
                "エリサ は きょうし です。",
                // Questions en たい et négation, vouvoyées ou fautives le 2026-12-14.
                "にほんご を まなびたい です か。",
                "スポーツ の たいかい に いきたい です か。",
                "たいかい で おちゃ を のみたい です か。",
                "ビール は すきじゃありません か。",
                "はなび が すきじゃないです か？",
                // に ほん lu にほん (日本) : "une librairie japonaise" (2026-12-14).
                "ほんやさん に ほん が あります。",
            ] {
                let written = with_kanji(&ollama, model, japanese, &knowledge).await;
                let french = to_french(&ollama, model, "translategemma:4b", japanese, &knowledge)
                    .await
                    .unwrap();
                println!(
                    "JP  {japanese}\n    GLO {}\n    HIN {}\n    KAN {written}\n    FR  {french}",
                    glossary(japanese, &knowledge),
                    writing_hint(japanese, &knowledge)
                );
            }
        });
    }
}

// Formulaire d'ajout rapide (Entrée = ajouter et rester) et de modification d'un élément.

import { FormEvent, useEffect, useRef, useState } from "react";
import { toKana } from "wanakana";
import { toRomaji } from "../romaji";
import { api, errorMessage } from "../api";
import type { LessonGroup } from "../lessonGroups";
import type { Item, ItemContent, ItemInput, ItemKind, WordType } from "../types";
import { emptyToNull } from "../utils";
import LessonOptions from "./LessonOptions";
import MeaningsField from "./MeaningsField";
import AdjectiveNegativeField, { isAdjectiveType } from "./AdjectiveNegativeField";
import VerbFields, { isVerbType } from "./VerbFields";

// Record<K, V> : un objet qui a exactement une valeur V pour chaque clé K.
// Si on ajoute un WordType sans libellé, tsc refuse de compiler.
export const WORD_TYPE_LABELS: Record<WordType, string> = {
  noun: "Nom",
  ru_verb: "Verbe en -ru",
  u_verb: "Verbe en -u",
  irregular_verb: "Verbe irrégulier",
  i_adjective: "Adjectif en -i",
  na_adjective: "Adjectif en -na",
  expression: "Expression",
  adverb: "Adverbe",
  conjunction: "Conjonction / interjection",
  demonstrative: "Démonstratif",
  other: "Autre",
};

// Mode du formulaire : "verb" est un mode d'affichage, enregistré comme du vocabulaire (D42).
export type FormKind = ItemKind | "verb";

type Props = {
  lessonGroups: LessonGroup[];
  defaultLessonId: number;
  defaultKind?: FormKind; // mode proposé à la création (vocabulaire par défaut)
  editing: Item | null; // null = création
  // Création : leçon et mode choisis, gardés par le parent pour les retrouver après une
  // modification (le formulaire est alors recréé).
  onCreateContextChange?: (lessonId: number, kind: FormKind) => void;
  onSaved: () => void;
  onCancel: () => void;
};

export default function ItemForm({
  lessonGroups,
  defaultLessonId,
  defaultKind = "vocab",
  editing,
  onCreateContextChange,
  onSaved,
  onCancel,
}: Props) {
  // Valeurs de départ : celles de l'élément modifié, sinon vides.
  // Le parent change la `key` du formulaire à chaque élément édité, ce qui le recrée.
  const vocab = editing?.content.kind === "vocab" ? editing.content : null;
  const grammar = editing?.content.kind === "grammar" ? editing.content : null;
  const kanjiCard = editing?.content.kind === "kanji" ? editing.content : null;

  const [lessonId, setLessonId] = useState(editing?.lesson_id ?? defaultLessonId);
  // "verb" : mode Verbe du formulaire (D42) ; enregistré comme du vocabulaire avec son type.
  const [kind, setKind] = useState<FormKind>(
    editing === null
      ? defaultKind
      : isVerbType(vocab?.word_type)
        ? "verb"
        : editing.content.kind,
  );
  const [kana, setKana] = useState(vocab?.kana ?? "");
  const [romaji, setRomaji] = useState(vocab?.romaji ?? "");
  const [kanji, setKanji] = useState(vocab?.kanji ?? "");
  const [meanings, setMeanings] = useState<string[]>(
    vocab?.meanings ?? kanjiCard?.meanings ?? [""],
  );
  // Fiche kanji (D67 A) : le caractère et ses lectures.
  const [character, setCharacter] = useState(kanjiCard?.character ?? "");
  const [onReadings, setOnReadings] = useState(kanjiCard?.on_readings ?? "");
  const [kunReadings, setKunReadings] = useState(kanjiCard?.kun_readings ?? "");
  const [wordType, setWordType] = useState<WordType | "">(vocab?.word_type ?? "");
  const [title, setTitle] = useState(grammar?.title ?? "");
  const [explanation, setExplanation] = useState(grammar?.explanation ?? "");
  const [exampleJp, setExampleJp] = useState(editing?.example_jp ?? "");
  const [exampleFr, setExampleFr] = useState(editing?.example_fr ?? "");
  // Forme négative d'un adjectif saisie à la main (D58) ; null = forme calculée par Rust.
  const [negative, setNegative] = useState<string | null>(null);
  // En modification, la correction déjà enregistrée doit être lue avant d'être renvoyée :
  // sinon l'envoi de "" (forme calculée) l'effacerait.
  const [negativeLoaded, setNegativeLoaded] = useState(editing === null);
  const [error, setError] = useState<string | null>(null);

  // Adjectif modifié : on relit sa forme négative, pour afficher une correction existante.
  const editingId = editing?.id ?? null;
  const editingAdjective = isAdjectiveType(vocab?.word_type);
  useEffect(() => {
    if (editingId === null || !editingAdjective) {
      setNegativeLoaded(true);
      return;
    }
    api
      .itemConjugation(editingId)
      .then((forms) => {
        const nai = forms.find((f) => f.form === "nai");
        if (nai?.corrected) setNegative(nai.kana);
        setNegativeLoaded(true);
      })
      // Lecture impossible : negativeLoaded reste faux, la correction éventuelle est conservée.
      .catch(() => {});
  }, [editingId, editingAdjective]);

  // Création : le parent garde la leçon et le mode choisis.
  useEffect(() => {
    if (editing === null) onCreateContextChange?.(lessonId, kind);
  }, [lessonId, kind]);

  // Pour remettre le curseur dans le premier champ après un ajout.
  const firstField = useRef<HTMLInputElement>(null);

  // D32 : le champ dans lequel on tape remplit l'autre, sans IA (wanakana).
  // Toute la saisie est reconvertie à chaque frappe : un "n" final devient ん, puis redevient
  // な si on tape "a" ensuite.
  function handleKanaChange(value: string) {
    setKana(value);
    setRomaji(toRomaji(value));
  }

  // Majuscules => katakana (KO-HI- => コーヒー).
  function handleRomajiChange(value: string) {
    setRomaji(value);
    setKana(toKana(value));
  }

  // Lettres latines restées dans les kana : romaji mal formé (ex. "shimbun" => しmぶん).
  const unconverted = /[a-z]/i.test(kana);

  // Construit l'objet attendu par Rust : uniquement les champs du type choisi
  // (deny_unknown_fields refuserait un champ de l'autre type).
  function buildInput(): ItemInput {
    const content: ItemContent =
      kind === "grammar"
        ? { kind: "grammar", title: title.trim(), explanation: explanation.trim() }
        : kind === "kanji"
          ? {
              kind: "kanji",
              character: character.trim(),
              meanings, // nettoyés par Rust
              on_readings: emptyToNull(onReadings),
              kun_readings: emptyToNull(kunReadings),
            }
          : {
              kind: "vocab",
              kana: kana.trim(),
              // Le romaji enregistré est toujours recalculé depuis les kana : le champ romaji
              // ne sert qu'à taper sans changer de clavier. Ainsi "TESUTO" ou "DHI" tapés en
              // majuscules pour obtenir des katakana sont enregistrés "tesuto", "di".
              romaji: emptyToNull(toRomaji(kana.trim())),
              kanji: emptyToNull(kanji),
              meanings, // nettoyés par Rust (espaces, sens vides, doublons)
              word_type: wordType === "" ? null : wordType,
            };
    // Adjectif : la saisie manuelle, sinon "" (forme calculée), sinon null (ne rien changer).
    const isAdjective = kind === "vocab" && isAdjectiveType(wordType);
    return {
      lesson_id: lessonId,
      content,
      example_jp: emptyToNull(exampleJp),
      example_fr: emptyToNull(exampleFr),
      negative: !isAdjective ? null : (negative ?? (negativeLoaded ? "" : null)),
    };
  }

  // Après un ajout : on vide les champs mais on garde la leçon et le type (saisie en rafale).
  function clearFields() {
    setKana("");
    setRomaji("");
    setKanji("");
    setMeanings([""]);
    setCharacter("");
    setOnReadings("");
    setKunReadings("");
    setWordType("");
    setNegative(null);
    setTitle("");
    setExplanation("");
    setExampleJp("");
    setExampleFr("");
    firstField.current?.focus(); // ?. : ne fait rien si la référence est null
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (kind === "verb" && !isVerbType(wordType)) {
      setError("Choisis le type du verbe : en -ru, en -u ou irrégulier.");
      return;
    }
    try {
      if (editing === null) {
        await api.createItem(buildInput());
        clearFields();
      } else {
        await api.updateItem(editing.id, buildInput());
      }
      setError(null);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-3">
      <div className="flex flex-wrap gap-3">
        <select
          className="field w-auto"
          value={lessonId}
          onChange={(e) => setLessonId(Number(e.target.value))}
        >
          <LessonOptions groups={lessonGroups} />
        </select>
        <div className="flex gap-1">
          {(["vocab", "verb", "grammar", "kanji"] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={kind === k ? "btn-primary" : "btn"}
              onClick={() => {
                setKind(k);
                // Passage en mode Verbe : un type "nom" ou "adjectif" n'a plus de sens.
                if (k === "verb" && !isVerbType(wordType)) setWordType("");
              }}
            >
              {k === "vocab"
                ? "Vocabulaire"
                : k === "verb"
                  ? "Verbe"
                  : k === "grammar"
                    ? "Grammaire"
                    : "Kanji"}
            </button>
          ))}
        </div>
      </div>

      {kind === "kanji" ? (
        <div className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              ref={firstField}
              className="field text-2xl"
              placeholder="Kanji (un caractère, ex. 食)"
              value={character}
              onChange={(e) => setCharacter(e.target.value)}
            />
            <MeaningsField meanings={meanings} onChange={setMeanings} />
            <input
              className="field"
              placeholder="Lectures on, en katakana (ex. ショク、ジキ)"
              value={onReadings}
              onChange={(e) => setOnReadings(e.target.value)}
            />
            <input
              className="field"
              placeholder="Lectures kun, en hiragana (ex. た.べる、く.う)"
              value={kunReadings}
              onChange={(e) => setKunReadings(e.target.value)}
            />
          </div>
          <p className="text-sm text-muted">
            Le point sépare la partie lue du kanji des kana qui suivent (た.べる : 食べる). Les
            mots de ta base qui utilisent ce kanji s'affichent dans la liste, sous la fiche.
          </p>
        </div>
      ) : kind !== "grammar" ? (
        <div className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              ref={firstField}
              className="field"
              placeholder="Kana (ex. たべる)"
              value={kana}
              onChange={(e) => handleKanaChange(e.target.value)}
            />
            <MeaningsField meanings={meanings} onChange={setMeanings} />
            <input
              className="field"
              placeholder="Saisie en romaji (remplit les kana)"
              value={romaji}
              onChange={(e) => handleRomajiChange(e.target.value)}
            />
            <input
              className="field"
              placeholder="Kanji (facultatif)"
              value={kanji}
              onChange={(e) => setKanji(e.target.value)}
            />
            {kind === "vocab" && (
              <select
                className="field"
                value={wordType}
                // `as` : on affirme à TS que la valeur est bien un WordType ou "",
                // ce que garantissent les <option> ci-dessous.
                onChange={(e) => setWordType(e.target.value as WordType | "")}
              >
                <option value="">Type de mot (facultatif)</option>
                {Object.entries(WORD_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>
          {kind === "vocab" && isAdjectiveType(wordType) && (
            <AdjectiveNegativeField
              kana={kana}
              kanji={kanji}
              adjectiveType={wordType}
              value={negative}
              onChange={setNegative}
            />
          )}
          {kind === "verb" && (
            <VerbFields
              kana={kana}
              kanji={kanji}
              wordType={wordType}
              onWordTypeChange={setWordType}
            />
          )}
          {unconverted && (
            <p className="text-sm text-warn">
              Les kana contiennent encore des lettres latines : vérifie le romaji
              (règles ci-dessous).
            </p>
          )}
          <RomajiRules />
        </div>
      ) : (
        <div className="space-y-3">
          <input
            ref={firstField}
            className="field"
            placeholder="Titre (ex. 〜ています)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            className="field"
            rows={3}
            placeholder="Explication"
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
          />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <input
          className="field"
          placeholder="Exemple en japonais (facultatif)"
          value={exampleJp}
          onChange={(e) => setExampleJp(e.target.value)}
        />
        <input
          className="field"
          placeholder="Traduction de l'exemple (facultatif)"
          value={exampleFr}
          onChange={(e) => setExampleFr(e.target.value)}
        />
      </div>

      {error && <p className="error">{error}</p>}

      <div className="flex gap-2">
        <button type="submit" className="btn-primary">
          {editing === null ? "Ajouter (Entrée)" : "Enregistrer"}
        </button>
        {editing !== null && (
          <button type="button" className="btn" onClick={onCancel}>
            Annuler
          </button>
        )}
      </div>
    </form>
  );
}

// Aide repliable : comment écrire le romaji pour que les kana soient justes (D32).
// Exemples vérifiés avec wanakana 5.3.1.
function RomajiRules() {
  const rules: [string, string][] = [
    [
      "Écris comme les kana, pas comme la prononciation",
      "toukyou = とうきょう (tokyo = ときょ), ookii = おおきい, sensei = せんせい, konnichiha = こんにちは",
    ],
    [
      "ん devant une voyelle ou y : n'",
      "kin'en = きんえん (kinen = きねん), kan'you = かんよう (kanyou = かにょう)",
    ],
    [
      "ん en fin de mot : un seul n",
      "hon = ほん (honn = ほんん)",
    ],
    [
      "ん devant b, p, m : n, jamais m",
      "shinbun = しんぶん (shimbun = しmぶん)",
    ],
    [
      "Petit っ : double la consonne",
      "kitte = きって, gakkou = がっこう",
    ],
    [
      "Petits ゃ ゅ ょ",
      "kyou = きょう, sha = しゃ, cho = ちょ",
    ],
    [
      "を, づ, ぢ",
      "wo = を, du = づ, di = ぢ",
    ],
    [
      "Katakana : tout le mot en MAJUSCULES, - pour allonger",
      "KO-HI- = コーヒー, SE-TA- = セーター",
    ],
    [
      "Sons étrangers",
      "DHI = ディ, THI = ティ, DHU = デュ, DWU = ドゥ, FA FI FE FO = ファ フィ フェ フォ, " +
        "VA = ヴァ, WI = ウィ, WE = ウェ, JE = ジェ, CHE = チェ, SHE = シェ",
    ],
    [
      "Petite voyelle seule : x ou l devant",
      "DEXI = DELI = ディ, XA = ァ, XYA = ャ (DI seul donne ヂ, TI donne チ)",
    ],
    [
      "Pas d'accents",
      "tōkyō n'est pas converti : écris toukyou",
    ],
  ];
  return (
    <details className="text-sm text-muted">
      <summary className="cursor-pointer">Règles pour taper en romaji</summary>
      <ul className="mt-2 space-y-1">
        {rules.map(([rule, example]) => (
          <li key={rule}>
            <span className="font-medium">{rule}</span> : {example}
          </li>
        ))}
      </ul>
      <p className="mt-2">
        Mots mêlant alphabet et kana (Tシャツ) et kanji : tape-les avec le clavier japonais de
        Windows. Le champ dans lequel tu tapes remplit l'autre : retoucher le romaji d'un mot en
        katakana le repasse en hiragana, sauf si tu le tapes en majuscules. Le romaji enregistré
        est toujours recalculé à partir des kana, en minuscules (TESUTO donne テスト, enregistré
        "tesuto").
      </p>
    </details>
  );
}

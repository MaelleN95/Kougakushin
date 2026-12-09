// Formulaire d'ajout (page d'ajout, D94) et de modification d'un élément (onglet Éléments).
// Entrée = ajouter et rester (saisie en rafale) ; Ctrl Entrée = ajouter et fermer la page.

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { toKana } from "wanakana";
import { toRomaji } from "../romaji";
import { api, errorMessage } from "../api";
import { lessonPath, type LessonGroup } from "../lessonGroups";
import type { Item, ItemContent, ItemInput, ItemKind, SameKanaWord, WordType } from "../types";
import { emptyToNull } from "../utils";
import LessonOptions from "./LessonOptions";
import MeaningsField from "./MeaningsField";
import UiText from "./UiText";
import AdjectiveNegativeField, { isAdjectiveType } from "./AdjectiveNegativeField";
import VerbFields, { isVerbType } from "./VerbFields";
import Select from "./Select";
import JpText from "./JpText";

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

const KIND_LABELS: Record<FormKind, string> = {
  vocab: "Mot",
  verb: "Verbe",
  kanji: "Kanji",
  grammar: "Grammaire",
};
const KINDS: FormKind[] = ["vocab", "verb", "kanji", "grammar"];

// Types proposés en mode Mot : les verbes ont leur propre mode (D42), où le type est obligatoire.
const VOCAB_TYPES = (Object.keys(WORD_TYPE_LABELS) as WordType[]).filter((t) => !isVerbType(t));

// Styles du formulaire, repris de la maquette de la page d'ajout.
const LABEL = "flex flex-col gap-1.5 text-[13px] font-semibold";
const KBD = "text-[11px] font-medium opacity-75";

// Bouton d'un groupe à choix unique : aria-pressed dit aux lecteurs d'écran lequel est choisi.
function segmentClass(pressed: boolean): string {
  return `min-h-9 px-3 text-[13px] font-medium ${
    pressed ? "bg-ink text-night" : "text-muted hover:bg-raised hover:text-ink"
  }`;
}
function chipClass(pressed: boolean): string {
  return `min-h-9 rounded-xs border px-3 text-[13px] font-medium ${
    pressed
      ? "border-primary bg-primary text-on-primary"
      : "border-field text-ink hover:bg-raised"
  }`;
}

type Props = {
  lessonGroups: LessonGroup[];
  defaultLessonId: number;
  defaultKind?: FormKind; // mode proposé à la création (Mot par défaut)
  editing: Item | null; // null = création
  // Création : leçon et mode choisis, gardés par le parent pour les retrouver après une
  // modification (le formulaire est alors recréé).
  onCreateContextChange?: (lessonId: number, kind: FormKind) => void;
  onSaved: () => void;
  onCancel: () => void;
  // Page d'ajout : ajoute le bouton "Ajouter et fermer" (Ctrl Entrée).
  onClose?: () => void;
};

export default function ItemForm({
  lessonGroups,
  defaultLessonId,
  defaultKind = "vocab",
  editing,
  onCreateContextChange,
  onSaved,
  onCancel,
  onClose,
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
  // Verbe d'état (D156 A) : null = automatique ; un verbe modifié part de sa valeur actuelle.
  const [stateVerb, setStateVerb] = useState<boolean | null>(
    editing !== null && isVerbType(vocab?.word_type) ? editing.state_verb : null,
  );
  const [title, setTitle] = useState(grammar?.title ?? "");
  const [explanation, setExplanation] = useState(grammar?.explanation ?? "");
  const [exampleJp, setExampleJp] = useState(editing?.example_jp ?? "");
  const [exampleFr, setExampleFr] = useState(editing?.example_fr ?? "");
  // Exemple replié par défaut ; déplié d'office si l'élément modifié en a un.
  const [exampleOpen, setExampleOpen] = useState(
    Boolean(editing?.example_jp || editing?.example_fr),
  );
  const [helpOpen, setHelpOpen] = useState(false);
  // Mots déjà présents avec les mêmes kana (D93) : alerte seulement, l'ajout reste possible.
  const [sameKana, setSameKana] = useState<SameKanaWord[]>([]);
  // Vrai si la recherche de doublons a échoué : on le dit, pour ne pas se croire protégée.
  const [sameKanaFailed, setSameKanaFailed] = useState(false);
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
      .catch((e) => console.error("Forme négative non relue :", e));
  }, [editingId, editingAdjective]);

  // Création : le parent garde la leçon et le mode choisis.
  useEffect(() => {
    if (editing === null) onCreateContextChange?.(lessonId, kind);
  }, [lessonId, kind]);

  // Alerte de doublon (D93), cherchée par Rust 250 ms après la dernière frappe : pas une
  // requête par touche. `cancelled` écarte une réponse arrivée après une frappe plus récente.
  // Une erreur ici ne bloque pas la saisie (le vrai doublon, mêmes kana, kanji et sens, est
  // refusé à l'enregistrement, D21), mais elle est signalée sous le champ (audit F12).
  const isWord = kind === "vocab" || kind === "verb";
  useEffect(() => {
    const value = kana.trim();
    if (!isWord || value === "") {
      setSameKana([]);
      setSameKanaFailed(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .listSameKana(value, editingId)
        .then((words) => {
          if (cancelled) return;
          setSameKana(words);
          setSameKanaFailed(false);
        })
        .catch((e) => {
          if (cancelled) return;
          console.error("Recherche de doublons impossible :", e);
          setSameKana([]);
          setSameKanaFailed(true);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [kana, isWord, editingId]);

  // Pour remettre le curseur dans le premier champ après un ajout.
  const firstField = useRef<HTMLInputElement>(null);
  // Curseur dans le premier champ dès l'ouverture et à chaque changement de mode (audit F7) :
  // la page sert à la saisie en série, on doit pouvoir taper tout de suite.
  useEffect(() => {
    firstField.current?.focus();
  }, [kind]);
  // Vrai quand l'envoi en cours doit fermer la page (Ctrl Entrée ou "Ajouter et fermer").
  const closeAfterSave = useRef(false);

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
      state_verb: kind === "verb" ? stateVerb : null,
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
    setStateVerb(null);
    setNegative(null);
    setTitle("");
    setExplanation("");
    setExampleJp("");
    setExampleFr("");
    firstField.current?.focus(); // ?. : ne fait rien si la référence est null
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const close = closeAfterSave.current; // lu avant le premier await (voir submitAndClose)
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
      if (close) onClose?.();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  // Envoi puis fermeture (Ctrl Entrée ou bouton "Ajouter et fermer"). requestSubmit appelle
  // onSubmit tout de suite : handleSubmit lit le drapeau avant son premier await. Le drapeau
  // est donc baissé juste après, même si handleSubmit refuse l'envoi (type de verbe manquant,
  // message maison) : sinon l'envoi suivant fermerait. Plus de bulle de validation native.
  function submitAndClose(form: HTMLFormElement | null) {
    closeAfterSave.current = true;
    form?.requestSubmit();
    closeAfterSave.current = false;
  }

  function handleKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key === "Enter" && e.ctrlKey && onClose && editing === null) {
      e.preventDefault();
      submitAndClose(e.currentTarget);
    }
  }

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label="Type d'entrée" className="inline-flex rounded-xs border border-field">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              className={segmentClass(kind === k)}
              onClick={() => {
                setKind(k);
                // Passage en mode Verbe : un type "nom" ou "adjectif" n'a plus de sens ;
                // retour en mode Mot : un type de verbe non plus.
                if (k === "verb" && !isVerbType(wordType)) setWordType("");
                if (k === "vocab" && isVerbType(wordType)) setWordType("");
              }}
            >
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
        <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xs border border-field px-2.5 text-[13px] text-muted focus-within:border-copper">
          Leçon
          <Select
            className="bg-night text-[13px] font-semibold text-ink outline-none"
            value={lessonId}
            onChange={(e) => setLessonId(Number(e.target.value))}
          >
            <LessonOptions groups={lessonGroups} />
          </Select>
        </label>
      </div>

      <section
        aria-label={editing === null ? "Nouvel élément" : "Modifier l'élément"}
        className="rounded-[3px] border border-line bg-raised"
      >
        <div className="flex flex-col gap-5 px-7 py-5 max-[900px]:px-4">
          {kind === "kanji" ? (
            <>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className={LABEL}>
                  Kanji
                  <input
                    ref={firstField}
                    className="field-line font-jp text-2xl"
                    placeholder="un caractère, ex. 食"
                    value={character}
                    onChange={(e) => setCharacter(e.target.value)}
                  />
                </label>
                <div className={LABEL}>
                  Sens
                  <MeaningsField meanings={meanings} onChange={setMeanings} />
                </div>
                <label className={LABEL}>
                  Lectures on <span className="font-normal text-muted">(en katakana)</span>
                  <input
                    className="field-line font-jp"
                    placeholder="ex. ショク、ジキ"
                    value={onReadings}
                    onChange={(e) => setOnReadings(e.target.value)}
                  />
                </label>
                <label className={LABEL}>
                  Lectures kun <span className="font-normal text-muted">(en hiragana)</span>
                  <input
                    className="field-line font-jp"
                    placeholder="ex. た.べる、く.う"
                    value={kunReadings}
                    onChange={(e) => setKunReadings(e.target.value)}
                  />
                </label>
              </div>
              <p className="text-xs text-muted">
                <UiText text="Le point sépare la partie lue du kanji des kana qui suivent (た.べる : 食べる)." /> Les
                mots de ta base qui utilisent ce kanji s'affichent dans l'onglet Éléments, sous la
                fiche.
              </p>
            </>
          ) : kind === "grammar" ? (
            <>
              <label className={LABEL}>
                Titre
                <input
                  ref={firstField}
                  className="field-line font-jp"
                  placeholder="ex. 〜ています"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className={LABEL}>
                Explication
                <textarea
                  className="field-line py-2"
                  rows={3}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className={LABEL}>
                    Kana
                    <input
                      ref={firstField}
                      autoComplete="off"
                      className="field-line font-jp text-xl"
                      placeholder="ex. たべる"
                      value={kana}
                      onChange={(e) => handleKanaChange(e.target.value)}
                    />
                  </label>
                  <label className={LABEL}>
                    Romaji
                    <input
                      autoComplete="off"
                      className="field-line text-[17px]"
                      placeholder="ex. taberu, KO-HI-"
                      value={romaji}
                      onChange={(e) => handleRomajiChange(e.target.value)}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    Remplis l'un des deux : l'autre se complète tout seul.
                  </span>
                  <button
                    type="button"
                    aria-expanded={helpOpen}
                    aria-controls="romaji-help"
                    onClick={() => setHelpOpen(!helpOpen)}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-xs border border-line px-2.5 text-[13px] font-medium text-copper hover:bg-sheet"
                  >
                    <span aria-hidden="true" className="font-mincho font-bold">
                      <UiText text="字" />
                    </span>
                    {helpOpen ? "Masquer les règles" : "Règles du romaji"}
                  </button>
                </div>
                {helpOpen && <RomajiRules />}
                {unconverted && (
                  <p role="status" className="rounded-xs border border-warn px-3 py-2 text-[13px]">
                    Les kana contiennent encore des lettres latines : vérifie le romaji.
                  </p>
                )}
                {sameKanaFailed && (
                  <p role="status" className="text-xs text-muted">
                    Vérification des doublons indisponible pour l'instant.
                  </p>
                )}
                {sameKana.length > 0 && (
                  <SameKanaAlert kana={kana.trim()} words={sameKana} lessonGroups={lessonGroups} />
                )}
              </div>

              <label className={LABEL}>
                <span>
                  Kanji <span className="font-normal text-muted">(facultatif)</span>
                </span>
                <input
                  className="field-line font-jp text-lg"
                  placeholder="ex. 食べる"
                  value={kanji}
                  onChange={(e) => setKanji(e.target.value)}
                />
              </label>

              <div className={LABEL}>
                Sens
                <MeaningsField meanings={meanings} onChange={setMeanings} />
              </div>

              {kind === "vocab" ? (
                <div className="flex flex-col gap-2">
                  <span id="type-label" className="text-[13px] font-semibold">
                    Type de mot <span className="font-normal text-muted">(facultatif)</span>
                  </span>
                  <div role="group" aria-labelledby="type-label" className="flex flex-wrap gap-1.5">
                    {VOCAB_TYPES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={wordType === t}
                        className={chipClass(wordType === t)}
                        // Un second clic retire le type : il est facultatif.
                        onClick={() => setWordType(wordType === t ? "" : t)}
                      >
                        {WORD_TYPE_LABELS[t]}
                      </button>
                    ))}
                  </div>
                  {isAdjectiveType(wordType) && (
                    <AdjectiveNegativeField
                      kana={kana}
                      kanji={kanji}
                      adjectiveType={wordType}
                      value={negative}
                      onChange={setNegative}
                    />
                  )}
                </div>
              ) : (
                <VerbFields
                  kana={kana}
                  kanji={kanji}
                  wordType={wordType}
                  onWordTypeChange={setWordType}
                  stateVerb={stateVerb}
                  onStateVerbChange={setStateVerb}
                />
              )}
            </>
          )}

          {exampleOpen ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className={LABEL}>
                Exemple en japonais
                <input
                  className="field-line font-jp"
                  value={exampleJp}
                  onChange={(e) => setExampleJp(e.target.value)}
                />
              </label>
              <label className={LABEL}>
                Traduction
                <input
                  className="field-line"
                  value={exampleFr}
                  onChange={(e) => setExampleFr(e.target.value)}
                />
              </label>
            </div>
          ) : (
            <button
              type="button"
              aria-expanded={false}
              onClick={() => setExampleOpen(true)}
              className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-copper hover:underline"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" stroke="currentColor" strokeWidth="1.6">
                <line x1="6" y1="1" x2="6" y2="11" />
                <line x1="1" y1="6" x2="11" y2="6" />
              </svg>
              Ajouter un exemple
            </button>
          )}

          {error && <p className="error">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line px-7 py-4 max-[900px]:px-4">
          {editing === null ? (
            <>
              <button
                type="submit"
                className="inline-flex min-h-[46px] items-center gap-2.5 rounded-xs bg-primary px-4 font-semibold text-on-primary hover:brightness-110"
              >
                Ajouter et continuer <kbd className={KBD}>Entrée</kbd>
              </button>
              {onClose && (
                <button
                  type="button"
                  onClick={(e) => submitAndClose(e.currentTarget.form)}
                  className="inline-flex min-h-[46px] items-center gap-2.5 rounded-xs border border-line px-3.5 text-sm hover:bg-sheet"
                >
                  Ajouter et fermer <kbd className={KBD}>Ctrl Entrée</kbd>
                </button>
              )}
            </>
          ) : (
            <>
              <button type="submit" className="btn-primary min-h-10 px-4">
                Enregistrer
              </button>
              <button type="button" className="btn min-h-10" onClick={onCancel}>
                Annuler
              </button>
            </>
          )}
        </div>
      </section>
    </form>
  );
}

// Alerte de doublon (D93) : les mots de mêmes kana et leur leçon. N'empêche pas l'ajout :
// かみ peut être 紙 (papier) ou 髪 (cheveux).
function SameKanaAlert({
  kana,
  words,
  lessonGroups,
}: {
  kana: string;
  words: SameKanaWord[];
  lessonGroups: LessonGroup[];
}) {
  return (
    <div role="status" className="flex gap-2.5 rounded-xs border border-warn px-3 py-2 text-[13px]">
      <span aria-hidden="true" className="font-mincho text-base font-bold text-warn">
        <UiText text="既" />
      </span>
      <div className="flex flex-col gap-0.5">
        <span>Déjà dans ta base :</span>
        <ul>
          {words.map((w) => (
            <li key={w.id}>
              <span className="font-jp">
                <JpText text={w.kanji ?? kana} />
              </span>
              {w.meanings.length > 0 && <> ({w.meanings.join(", ")})</>}
              <span className="text-muted"> - {lessonPath(lessonGroups, w.lesson_id) ?? "leçon inconnue"}</span>
            </li>
          ))}
        </ul>
        <span className="text-muted">Si c'est un autre mot, tu peux l'ajouter quand même.</span>
      </div>
    </div>
  );
}

// Règles pour que les kana soient justes (D32), dépliées par le bouton 字.
// Exemples vérifiés avec wanakana 5.3.1.
const ROMAJI_RULES: [string, string][] = [
  [
    "Écris comme les kana, pas comme la prononciation",
    "toukyou = とうきょう (tokyo = ときょ), ookii = おおきい, sensei = せんせい, konnichiha = こんにちは",
  ],
  ["ん devant une voyelle ou y : n'", "kin'en = きんえん (kinen = きねん), kan'you = かんよう (kanyou = かにょう)"],
  ["ん en fin de mot : un seul n", "hon = ほん (honn = ほんん)"],
  ["ん devant b, p, m : n, jamais m", "shinbun = しんぶん (shimbun = しmぶん)"],
  ["Petit っ : double la consonne", "kitte = きって, gakkou = がっこう"],
  ["Petits ゃ ゅ ょ", "kyou = きょう, sha = しゃ, cho = ちょ"],
  ["を, づ, ぢ", "wo = を, du = づ, di = ぢ"],
  ["Katakana : tout le mot en MAJUSCULES, - pour allonger", "KO-HI- = コーヒー, SE-TA- = セーター"],
  [
    "Sons étrangers",
    "DHI = ディ, THI = ティ, DHU = デュ, DWU = ドゥ, FA FI FE FO = ファ フィ フェ フォ, " +
      "VA = ヴァ, WI = ウィ, WE = ウェ, JE = ジェ, CHE = チェ, SHE = シェ",
  ],
  ["Petite voyelle seule : x ou l devant", "DEXI = DELI = ディ, XA = ァ, XYA = ャ (DI seul donne ヂ, TI donne チ)"],
  ["Pas d'accents", "tōkyō n'est pas converti : écris toukyou"],
];

function RomajiRules() {
  return (
    <div id="romaji-help" className="flex flex-col gap-2 rounded-xs border border-line bg-sheet px-4 py-3.5">
      <dl className="grid grid-cols-2 gap-x-4 text-[13px] max-[700px]:grid-cols-1">
        {ROMAJI_RULES.map(([rule, example]) => (
          // div en display: contents (permis dans un dl) : dt et dd se placent dans la grille.
          <div key={rule} className="contents">
            <dt className="border-b border-dashed border-line py-1.5 font-semibold">{rule}</dt>
            <dd className="border-b border-dashed border-line py-1.5 font-jp text-muted max-[700px]:pt-0">
              {example}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-relaxed text-muted">
        Mots mêlant alphabet et kana (Tシャツ) et kanji : tape-les avec le clavier japonais de
        Windows. Le champ dans lequel tu tapes remplit l'autre : retoucher le romaji d'un mot en
        katakana le repasse en hiragana, sauf si tu le tapes en majuscules. Le romaji enregistré
        est toujours recalculé à partir des kana, en minuscules (TESUTO donne テスト, enregistré
        "tesuto").
      </p>
    </div>
  );
}

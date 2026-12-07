// Appels typés aux commandes Tauri : le seul fichier qui connaît leurs noms et leurs arguments.

import { invoke } from "@tauri-apps/api/core";
import { reloadContent } from "./contentKanji";
import { publishSettings } from "./displaySettings";
import type {
  AdjectiveType,
  AssistantMessage,
  Book,
  BookInput,
  ChatTurn,
  ConjugatedForm,
  ConjugationFormState,
  FormSwitch,
  ConversationStart,
  ConversationSummary,
  Correction,
  CreateTopicInput,
  ImportReport,
  Item,
  ItemFilter,
  ItemInput,
  KanjiProgress,
  StatsOverview,
  WordProgress,
  ItemGrade,
  GradeChange,
  JapaneseDate,
  AdjectiveForms,
  ChallengeKind,
  ChallengeReport,
  ChallengeStart,
  ChallengeSummary,
  GivenAnswer,
  NumberBlock,
  RuleModule,
  RulePart,
  UsageSentence,
  KanjiWord,
  SameKanaWord,
  Lesson,
  LessonInput,
  OllamaStatus,
  ParticleUsage,
  ParticleUsageInput,
  ReviewRating,
  ReviewResult,
  ReviewScope,
  ReviewSession,
  Settings,
  SummaryError,
  ThemeInfo,
  Topic,
  TranslationDirection,
  TranslationExercise,
  UpdateTopicInput,
  VerbForm,
  VerbType,
  VerbWarning,
} from "./types";

// Après un changement d'élément : le dictionnaire des info-bulles (contentKanji.ts) est
// rechargé en arrière-plan. Renvoie la valeur reçue, pour s'enchaîner dans un .then().
function changed<T>(value: T): T {
  void reloadContent();
  return value;
}

export const api = {
  listBooks: () => invoke<Book[]>("list_books"),
  createBook: (input: BookInput) => invoke<Book>("create_book", { input }),
  updateBook: (id: number, input: BookInput) => invoke<Book>("update_book", { id, input }),
  deleteBook: (id: number) => invoke<null>("delete_book", { id }),

  listTopics: () => invoke<Topic[]>("list_topics"),
  createTopic: (input: CreateTopicInput) => invoke<Topic>("create_topic", { input }),
  updateTopic: (id: number, input: UpdateTopicInput) =>
    invoke<Topic>("update_topic", { id, input }),
  deleteTopic: (id: number) => invoke<null>("delete_topic", { id }),

  listLessons: () => invoke<Lesson[]>("list_lessons"),
  createLesson: (input: LessonInput) => invoke<Lesson>("create_lesson", { input }),
  updateLesson: (id: number, input: LessonInput) =>
    invoke<Lesson>("update_lesson", { id, input }),
  deleteLesson: (id: number) => invoke<null>("delete_lesson", { id }),

  listItems: (filter: ItemFilter = {}) => invoke<Item[]>("list_items", { filter }),
  createItem: (input: ItemInput) => invoke<Item>("create_item", { input }).then(changed),
  // Mots de la base écrits avec ce kanji (fiche kanji, D67 A).
  listKanjiWords: (character: string) =>
    invoke<KanjiWord[]>("list_kanji_words", { character }),
  // excludeId : le mot en cours de modification, qui n'est pas son propre doublon.
  listSameKana: (kana: string, excludeId: number | null) =>
    invoke<SameKanaWord[]>("list_same_kana", { kana, excludeId }),
  listItemsAddedToday: (lessonId: number) =>
    invoke<Item[]>("list_items_added_today", { lessonId }),
  updateItem: (id: number, input: ItemInput) => invoke<Item>("update_item", { id, input }).then(changed),
  setItemActive: (id: number, active: boolean) =>
    invoke<Item>("set_item_active", { id, active }),
  deleteItem: (id: number) => invoke<null>("delete_item", { id }).then(changed),
  // Actions groupées : renvoient le nombre d'éléments concernés.
  setItemsActive: (ids: number[], active: boolean) =>
    invoke<number>("set_items_active", { ids, active }),
  moveItems: (ids: number[], lessonId: number) =>
    invoke<number>("move_items", { ids, lessonId }),
  deleteItems: (ids: number[]) => invoke<number>("delete_items", { ids }).then(changed),

  // scope vide => toutes les leçons ; extraNew : nouvelles cartes au-delà de la limite.
  // Grille de l'onglet Kanji : toutes les fiches et leur état (D70 B).
  listKanjiProgress: () => invoke<KanjiProgress[]>("list_kanji_progress"),

  // Statistiques et grades (V2 point 3).
  getStatsOverview: () => invoke<StatsOverview>("get_stats_overview"),
  listWordProgress: () => invoke<WordProgress[]>("list_word_progress"),
  getGradeSnapshot: () => invoke<ItemGrade[]>("get_grade_snapshot"),
  listGradeChanges: (before: ItemGrade[]) =>
    invoke<GradeChange[]>("list_grade_changes", { before }),
  listUsageSentences: (itemId: number) =>
    invoke<UsageSentence[]>("list_usage_sentences", { itemId }),
  getReviewSession: (scope: ReviewScope, extraNew = 0) =>
    invoke<ReviewSession>("get_review_session", { ...scope, extraNew }),
  reviewCard: (cardId: number, rating: ReviewRating) =>
    invoke<ReviewResult>("review_card", { cardId, rating }),

  // Tableau de conjugaison calculé par Rust ; erreur si la terminaison ne va pas avec le type.
  // stateVerb : case "Verbe d'état" (D156 A) ; null = liste du code.
  conjugateVerb: (kana: string, kanji: string | null, verbType: VerbType, stateVerb: boolean | null) =>
    invoke<ConjugatedForm[]>("conjugate_verb", { kana, kanji, verbType, stateVerb }),
  // Forme négative calculée d'un adjectif (tableau d'une seule case, forme "nai").
  conjugateAdjective: (kana: string, kanji: string | null, adjectiveType: AdjectiveType) =>
    invoke<ConjugatedForm[]>("conjugate_adjective", { kana, kanji, adjectiveType }),
  // Tableau d'un verbe ou d'un adjectif enregistré, corrections manuelles comprises (D46).
  itemConjugation: (itemId: number) => invoke<ConjugatedForm[]>("item_conjugation", { itemId }),
  setConjugationOverride: (itemId: number, form: VerbForm, kana: string, kanji: string | null) =>
    invoke<ConjugatedForm[]>("set_conjugation_override", { itemId, form, kana, kanji }),
  clearConjugationOverride: (itemId: number, form: VerbForm) =>
    invoke<ConjugatedForm[]>("clear_conjugation_override", { itemId, form }),
  listConjugationForms: () => invoke<ConjugationFormState[]>("list_conjugation_forms"),
  // Désactiver une forme supprime ses cartes (et leur progression).
  setConjugationFormKnown: (form: FormSwitch, known: boolean) =>
    invoke<ConjugationFormState[]>("set_conjugation_form_known", { form, known }),
  // Formes connues, versions en ている comprises (calculées en Rust, D153 A).
  listKnownForms: () => invoke<VerbForm[]>("list_known_forms"),
  listVerbWarnings: () => invoke<VerbWarning[]>("list_verb_warnings"),

  // Les réglages lus ou enregistrés sont aussi publiés pour l'affichage (furigana, romaji,
  // sens au survol), que tous les écrans suivent.
  getSettings: async () => publishSettings(await invoke<Settings>("get_settings")),
  updateSettings: async (settings: Settings) =>
    publishSettings(await invoke<Settings>("update_settings", { settings })),

  checkOllama: () => invoke<OllamaStatus>("check_ollama"),
  // lessonIds vide = toutes les leçons ; previous : phrases déjà proposées (pas de répétition).
  generateTranslation: (
    lessonIds: number[],
    direction: TranslationDirection,
    previous: string[],
  ) => invoke<TranslationExercise>("generate_translation", { lessonIds, direction, previous }),
  correctTranslation: (exercise: TranslationExercise, answer: string) =>
    invoke<Correction>("correct_translation", { exercise, answer }),

  listConversationThemes: () => invoke<ThemeInfo[]>("list_conversation_themes"),
  // themeId "surprise" = tirage au sort côté Rust.
  startConversation: (lessonIds: number[], themeId: string) =>
    invoke<ConversationStart>("start_conversation", { lessonIds, themeId }),
  replyConversation: (lessonIds: number[], themeId: string, history: ChatTurn[]) =>
    invoke<AssistantMessage>("reply_conversation", { lessonIds, themeId, history }),
  // errors : corrections renvoyées par reviewConversationMessage pendant la conversation.
  endConversation: (
    lessonIds: number[],
    themeId: string,
    history: ChatTurn[],
    errors: SummaryError[],
  ) => invoke<ConversationSummary>("end_conversation", { lessonIds, themeId, history, errors }),
  // Correction de mon dernier message, en arrière-plan ; null = pas d'erreur.
  reviewConversationMessage: (lessonIds: number[], themeId: string, history: ChatTurn[]) =>
    invoke<SummaryError | null>("review_conversation_message", { lessonIds, themeId, history }),
  // Kanji de mon message absents de ma base (erreur de conversion du clavier probable).
  checkMyMessage: (text: string) => invoke<string[]>("check_my_message", { text }),
  // Traduction japonais => français par le traducteur dédié.
  translateMessage: (text: string) => invoke<string>("translate_message", { text }),

  listParticleUsages: () => invoke<ParticleUsage[]>("list_particle_usages"),
  setParticleUsageActive: (id: number, active: boolean) =>
    invoke<ParticleUsage>("set_particle_usage_active", { id, active }),
  // Tous les emplois d'une particule ; renvoie le nombre d'emplois concernés.
  setParticleActive: (particle: string, active: boolean) =>
    invoke<number>("set_particle_active", { particle, active }),
  createParticleUsage: (input: ParticleUsageInput) =>
    invoke<ParticleUsage>("create_particle_usage", { input }),
  updateParticleUsage: (id: number, input: ParticleUsageInput) =>
    invoke<ParticleUsage>("update_particle_usage", { id, input }),
  deleteParticleUsage: (id: number) => invoke<null>("delete_particle_usage", { id }),

  // Carnet de règles (D131 A). Décocher une partie supprime ses cartes : confirmer avant.
  listRuleParts: (module: RuleModule) => invoke<RulePart[]>("list_rule_parts", { module }),
  setRulePartSeen: (part: string, seen: boolean) =>
    invoke<RulePart>("set_rule_part_seen", { part, seen }),
  getJapaneseDate: () => invoke<JapaneseDate>("get_japanese_date"),
  // Lecture d'un prix par blocs (1 à 99 999).
  readNumber: (n: number) => invoke<NumberBlock[]>("read_number", { n }),
  // Mes adjectifs et leurs 4 formes polies (onglet Adjectifs).
  listAdjectiveForms: () => invoke<AdjectiveForms[]>("list_adjective_forms"),
  // Défis de 60 s (D138 A) : liste, tirage, puis réponses vérifiées et enregistrées par Rust.
  listChallenges: () => invoke<ChallengeSummary[]>("list_challenges"),
  startChallenge: (kind: ChallengeKind) => invoke<ChallengeStart>("start_challenge", { kind }),
  finishChallenge: (kind: ChallengeKind, answers: GivenAnswer[]) =>
    invoke<ChallengeReport>("finish_challenge", { kind, answers }),

  // null : fenêtre fermée sans choisir de fichier.
  exportData: () => invoke<string | null>("export_data"),
  importData: () => invoke<ImportReport | null>("import_data").then(changed),
};

// Les erreurs Rust arrivent sous forme de chaîne (voir src-tauri/src/error.rs).
// `unknown` : TS oblige à vérifier le type avant d'utiliser la valeur.
export function errorMessage(error: unknown): string {
  return typeof error === "string" ? error : "Erreur inattendue";
}

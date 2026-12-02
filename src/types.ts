// Types TS miroirs des structs Rust (src-tauri/src/*/model.rs) : même forme que le JSON échangé.
// Si un champ change côté Rust, il doit changer ici aussi.

// --- Manuels ---

export type Book = {
  id: number;
  title: string;
  created_at: string;
};

export type BookInput = { title: string };

// --- Topics (D62) : niveau entre le manuel et la leçon ---

export type Topic = {
  id: number;
  book_id: number;
  number: number; // numéro dans le manuel (Topic 2), ordre d'affichage
  title: string;
  created_at: string;
};

export type CreateTopicInput = { book_id: number; number: number; title: string };
// Le manuel d'un topic ne change pas : seuls son numéro et son titre se modifient.
export type UpdateTopicInput = { number: number; title: string };

// --- Leçons ---

export type Lesson = {
  id: number;
  book_id: number | null; // null = leçon sans manuel
  topic_id: number | null; // null = leçon hors topic
  title: string;
  date: string; // AAAA-MM-JJ
  notes: string | null;
  created_at: string; // UTC (datetime('now') de SQLite)
};

export type LessonInput = {
  book_id: number | null;
  topic_id: number | null; // topic du même manuel
  title: string;
  date: string;
  notes: string | null;
};

// --- Éléments ---

// Union de littéraux : seules ces chaînes sont acceptées (miroir de l'enum Rust WordType).
export type WordType =
  | "noun"
  | "ru_verb"
  | "u_verb"
  | "irregular_verb"
  | "i_adjective"
  | "na_adjective"
  // Séparés de "Autre" (D66).
  | "expression"
  | "adverb"
  | "conjunction"
  | "demonstrative"
  | "other";

export type ItemKind = "vocab" | "grammar" | "kanji";

// Union discriminée : `kind` dit quelle forme a l'objet (miroir de l'enum Rust ItemContent).
// Après un `if (content.kind === "vocab")`, TS sait que `content.kana` existe.
export type ItemContent =
  | {
      kind: "vocab";
      kana: string;
      romaji: string | null;
      kanji: string | null;
      meanings: string[]; // sens français dans l'ordre, au moins un (D43)
      word_type: WordType | null;
    }
  | {
      kind: "grammar";
      title: string;
      explanation: string;
    }
  | {
      // Fiche kanji (D67 A) : un caractère, ses sens, ses lectures en texte libre.
      kind: "kanji";
      character: string;
      meanings: string[];
      on_readings: string | null; // "ショク、ジキ"
      kun_readings: string | null; // "た.べる、く.う"
    };

// Mot de la base écrit avec un kanji donné (list_kanji_words).
export type KanjiWord = {
  id: number;
  kana: string;
  kanji: string;
  meanings: string[];
  active: boolean;
};

export type Item = {
  id: number;
  lesson_id: number;
  active: boolean;
  content: ItemContent;
  example_jp: string | null;
  example_fr: string | null;
  created_at: string;
  updated_at: string;
};

export type ItemInput = {
  lesson_id: number;
  content: ItemContent;
  example_jp: string | null;
  example_fr: string | null;
  // Forme négative d'un adjectif (D58) : "" = forme calculée ; absent ou null = inchangée.
  negative?: string | null;
};

// `?` : champ facultatif ; absent = pas de filtre sur ce critère.
export type ItemFilter = {
  lesson_id?: number;
  kind?: ItemKind;
  active?: boolean;
  search?: string;
};

// --- Conjugaison (miroir de src-tauri/src/conjugation/) ---

// Sous-ensemble de WordType : les trois groupes de verbes.
export type VerbType = "ru_verb" | "u_verb" | "irregular_verb";

// Sous-ensemble de WordType : les deux types d'adjectifs (D56 à D58).
export type AdjectiveType = "i_adjective" | "na_adjective";

export type VerbForm =
  | "dictionary"
  | "masu"
  | "masen"
  | "mashita"
  | "masen_deshita"
  | "te"
  | "ta"
  | "nai"
  | "nakatta";

// Une case du tableau ; kanji null si le mot n'a pas de kanji (ou forme sans kanji).
// corrected : forme corrigée à la main (D46), pas calculée.
export type ConjugatedForm = {
  form: VerbForm;
  kana: string;
  kanji: string | null;
  corrected: boolean;
};

// Interrupteur "je connais / pas encore" d'une forme.
export type ConjugationFormState = { form: VerbForm; known: boolean };

// Mot signalé dans l'onglet Éléments.
export type VerbIssue = "type_missing" | "invalid_ending";
export type VerbWarning = { item_id: number; issue: VerbIssue };

// --- Révisions ---

export type Direction =
  | "fr_jp"
  | "jp_fr"
  | "kanji_read"
  | "conjugation"
  | "kanji_meaning" // fiche kanji : caractère => sens
  | "kanji_readings"; // fiche kanji : caractère => lectures

// Question d'une carte de conjugaison (calculée par Rust).
export type ConjugationQuiz = {
  form: VerbForm;
  question_kana: string;
  question_kanji: string | null;
  answer_kana: string;
  answer_kanji: string | null;
};

// Carte à réviser (miroir de ReviewCard dans src-tauri/src/cards/model.rs).
export type ReviewCard = {
  card_id: number;
  direction: Direction;
  conjugation: ConjugationQuiz | null; // rempli seulement pour direction = "conjugation"
  is_new: boolean;
  kana: string | null; // null pour une fiche kanji
  romaji: string | null;
  kanji: string | null; // le caractère, pour une fiche kanji
  meanings: string[]; // au moins un
  on_readings: string | null;
  kun_readings: string | null;
  example_jp: string | null;
  example_fr: string | null;
};

export type ReviewRating = "again" | "hard" | "good" | "easy";

export type ReviewResult = {
  next_review_at: string; // date de prochaine révision, UTC
};

// Cartes d'une session : une leçon, un manuel entier, ou tout ({}).
// kanjiOnly : session de l'onglet Kanji (D70 B).
export type ReviewScope = {
  lessonId?: number;
  bookId?: number;
  topicId?: number;
  kanjiOnly?: boolean;
};

// Case de la grille des kanji (list_kanji_progress).
export type KanjiStatus = "new" | "due" | "learning";
export type KanjiProgress = {
  id: number;
  character: string;
  active: boolean;
  lesson_id: number;
  meanings: string[];
  status: KanjiStatus;
};

// Session renvoyée par get_review_session.
export type ReviewSession = {
  cards: ReviewCard[];
  more_new_available: boolean; // d'autres nouvelles cartes existent au-delà de la limite
};

// --- Réglages ---

export type Settings = {
  new_cards_per_day: number;
  show_romaji: boolean;
  compact_japanese: boolean; // phrases de l'IA affichées sans espaces (D59)
  ollama_model: string;
  translation_model: string; // traducteur dédié japonais => français
};

// --- IA ---

// Réponse de check_ollama (bouton "Tester la connexion").
export type OllamaStatus = {
  version: string;
  models: string[]; // modèles téléchargés
  configured_model_installed: boolean;
  translation_model_installed: boolean;
};

// --- Exercice de traduction ---

export type TranslationDirection = "fr_jp" | "jp_fr";

// Exercice généré par l'IA ; renvoyé tel quel à Rust pour la correction.
export type TranslationExercise = {
  direction: TranslationDirection;
  japanese: string;
  french: string;
  unknown_words: string[]; // mots ou kanji hors de ta base (garde-fou)
};

export type Verdict = "correct" | "almost" | "wrong";

export type Correction = {
  verdict: Verdict;
  correction: string;
  explanation: string;
};

// --- Conversation ---

export type ThemeInfo = { id: string; label: string };

// Message de l'IA : l'indice est affiché à la demande ; la traduction est demandée à part
// (api.translateMessage), seulement si on clique.
export type AssistantMessage = {
  japanese: string;
  hint: string;
  unknown_words: string[];
};

export type ConversationStart = {
  theme_id: string;
  theme_label: string;
  scenario: string; // présentation de la situation, en français
  limited_vocabulary: boolean; // peu de mots actifs : conversations très simples
  message: AssistantMessage;
};

// Un message de l'historique envoyé à Rust (miroir de ChatTurn).
export type ChatTurn = { role: "user" | "assistant"; content: string };

export type SummaryError = { student: string; correction: string; explanation: string };

export type ConversationSummary = {
  errors: SummaryError[];
  strengths: string[];
  to_review: string[];
};

// --- Particules ---

// Emploi du catalogue (miroir de ParticleUsage dans src-tauri/src/particles/model.rs).
export type ParticleUsage = {
  id: number;
  particle: string;
  usage: string; // nom court de l'emploi
  explanation: string;
  example_jp: string;
  example_fr: string;
  active: boolean; // "je connais"
  position: number;
};

// Ajout ou correction d'un emploi (D45) ; `particle` est ignorée à la modification.
export type ParticleUsageInput = {
  particle: string;
  usage: string;
  explanation: string;
  example_jp: string;
  example_fr: string;
};

// --- Sauvegarde ---

// Résultat d'un import (miroir de ImportReport dans src-tauri/src/backup/model.rs).
export type ImportReport = {
  books: number;
  topics: number;
  lessons: number;
  items: number;
  cards: number;
  review_logs: number;
  safety_backup: string; // copie automatique de l'état d'avant l'import
};

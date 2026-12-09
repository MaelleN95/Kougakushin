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

// Mot déjà présent avec les mêmes kana (alerte D93, list_same_kana).
export type SameKanaWord = {
  id: number;
  lesson_id: number;
  kanji: string | null;
  meanings: string[];
};

export type Item = {
  id: number;
  lesson_id: number;
  active: boolean;
  content: ItemContent;
  state_verb: boolean; // verbe d'état (D156 A) : choix enregistré, sinon liste du code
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
  // Case "Verbe d'état" d'un verbe (D156 A) : null = garder le choix (nouveau verbe : automatique).
  state_verb?: boolean | null;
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

// Formes de base : celles qui ont leur interrupteur dans Grammaire.
export type BaseVerbForm =
  | "dictionary"
  | "masu"
  | "masen"
  | "mashita"
  | "masen_deshita"
  | "te"
  | "ta"
  | "nai"
  | "nakatta";

// Formes en ている (D153 A) : forme en -te + いる conjugué (たべています).
export type ProgressiveForm =
  | "te_iru"
  | "te_imasu"
  | "te_imasen"
  | "te_imashita"
  | "te_imasen_deshita"
  | "te_ita"
  | "te_inai"
  | "te_inakatta";

// Union de deux unions : une forme est l'une ou l'autre.
export type VerbForm = BaseVerbForm | ProgressiveForm;

// Interrupteurs de Grammaire : les 9 formes de base, plus "te_iru" qui vaut pour toutes les
// formes en ている (VerbForm::SWITCHES en Rust).
export type FormSwitch = BaseVerbForm | "te_iru";

// Une case du tableau ; kanji null si le mot n'a pas de kanji (ou forme sans kanji).
// corrected : forme corrigée à la main (D46), pas calculée.
export type ConjugatedForm = {
  form: VerbForm;
  kana: string;
  kanji: string | null;
  corrected: boolean;
  usual: boolean; // forme la plus employée : ている d'un verbe d'état (すんでいます, D155 A)
};

// Interrupteur "je connais / pas encore" d'une forme.
export type ConjugationFormState = { form: FormSwitch; known: boolean };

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
  | "kanji_readings" // fiche kanji : caractère => lectures
  | "usage" // employer le mot dans une traduction (D108 A), jamais dans Réviser
  | "rule_produce" // carnet de règles (D136 B) : consigne française => japonais
  | "rule_recognize"; // carnet de règles : japonais => sens

// Formes polies d'un adjectif, chacune avec sa carte (D142 A).
export type AdjectiveForm = "adj_present" | "adj_negative" | "adj_past" | "adj_past_negative";

// Question d'une carte de conjugaison (calculée par Rust) : verbe ou adjectif.
export type ConjugationQuiz = {
  form: VerbForm | AdjectiveForm;
  question_kana: string;
  question_kanji: string | null;
  answer_kana: string;
  answer_kanji: string | null;
};

// Question d'une carte du carnet de règles (RuleQuiz en Rust) : l'élément et sa partie.
export type RuleQuiz = RuleElement & { part_name: string };

// Carte à réviser (miroir de ReviewCard dans src-tauri/src/cards/model.rs).
export type ReviewCard = {
  card_id: number;
  direction: Direction;
  conjugation: ConjugationQuiz | null; // rempli seulement pour direction = "conjugation"
  // Pour retrouver le grade du mot (D100 A) ; null pour une carte du carnet, sans grade (D141 A).
  item_id: number | null;
  rule: RuleQuiz | null; // rempli seulement pour rule_produce et rule_recognize
  state: ReviewState;
  kana: string | null; // null pour une fiche kanji
  romaji: string | null;
  kanji: string | null; // le caractère, pour une fiche kanji
  meanings: string[]; // au moins un
  on_readings: string | null;
  kun_readings: string | null;
  example_jp: string | null;
  example_fr: string | null;
};

// Où en est la carte : jamais vue, en apprentissage, ou apprise et revenue à échéance.
export type ReviewState = "new" | "learning" | "review";

export type ReviewRating = "again" | "hard" | "good" | "easy";

export type ReviewResult = {
  next_review_at: string; // date de prochaine révision, UTC
};

// Cartes d'une session : une leçon, un manuel entier, ou tout ({}).
// kanjiOnly : session de l'onglet Kanji (D70 B). rulesOnly : le carnet de règles seul (D140 A).
export type ReviewScope = {
  lessonId?: number;
  bookId?: number;
  topicId?: number;
  kanjiOnly?: boolean;
  rulesOnly?: boolean;
};

// Case de la grille des kanji (list_kanji_progress).
export type KanjiStatus = "new" | "due" | "learning";
export type KanjiProgress = {
  id: number;
  character: string;
  active: boolean;
  lesson_id: number;
  meanings: string[];
  on_readings: string | null; // "ショク、ジキ"
  kun_readings: string | null;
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
  show_furigana: boolean; // D84
  compact_japanese: boolean; // phrases de l'IA affichées sans espaces (D59)
  ollama_model: string;
  translation_model: string; // traducteur dédié japonais => français
  theme: Theme; // D82
  translation_series_length: number; // 3 à 20, retenu d'une série à l'autre
  kanji_hints: boolean; // lecture et sens des kanji au survol (interface et contenu, D164 A)
};

// "system" : suit le mode clair ou sombre de Windows.
export type Theme = "dark" | "light" | "system";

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

// Morceau de la correction : `changed` = diffère de ma réponse, affiché en rouge (D106).
export type CorrectionPart = { text: string; changed: boolean };

export type Correction = {
  verdict: Verdict;
  correction: string;
  explanation: string;
  parts: CorrectionPart[]; // la correction découpée, calculée par Rust
  answer_parts: CorrectionPart[]; // ma réponse découpée : mots en trop ou faux marqués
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
  limited_vocabulary: boolean; // peu de mots activés : conversations très simples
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

// --- Statistiques et grades (V2 point 3, D49 à D53, D76 à D79) ---

// Du plus faible au plus fort : 種 graine, 芽 pousse, 葉 feuille, 花 fleur, 桜 cerisier.
export type Grade = "seed" | "sprout" | "leaf" | "flower" | "sakura";
export type GradeCounts = Record<Grade, number>;

export type CardProgress = {
  direction: Direction;
  form: VerbForm | AdjectiveForm | null; // carte de conjugaison : sa forme
  state: number; // 0 nouvelle, 1 apprentissage, 2 révision, 3 réapprentissage
  stability: number; // en jours
  next_review_at: string; // UTC, format "AAAA-MM-JJ HH:MM:SS"
  reps: number;
  real_recall: boolean;
  has_success: boolean; // au moins une note "Difficile" ou mieux (pour "usage" : une phrase juste)
  again_count: number;
  recent_ratings: number[]; // 1 À revoir ... 4 Facile, la plus récente d'abord
};

// Un mot ou une fiche kanji avec son grade (null : aucune carte principale).
export type WordProgress = {
  item_id: number;
  kind: "vocab" | "kanji";
  kana: string | null;
  kanji: string | null; // le caractère pour une fiche kanji
  meanings: string[];
  lesson_id: number;
  active: boolean;
  grade: Grade | null;
  weakest_stability: number;
  next_review_at: string | null;
  again_count: number; // "À revoir" dans Réviser (sans les phrases ratées)
  // Reconnaître (jp_fr), Retrouver (fr_jp), Employer (carte "usage") : D112 A.
  skills: Skills;
  conjugation: ConjugationSkill | null; // D157 A ; null hors verbe avec cartes de conjugaison
  next_step: string | null; // "Pour atteindre 花 : ..." (null : 桜, fiche kanji)
  cards: CardProgress[];
};

// null : pas de carte pour cette compétence (fiche kanji, copule sans "Employer").
export type Skills = {
  comprehension: Grade | null;
  production: Grade | null;
  usage: Grade | null;
};

// Compétence "Conjuguer" (D157 A), à part du grade du mot (D51).
export type ConjugationSkill = {
  grade: Grade; // moyenne des niveaux des formes connues, arrondie vers le bas
  forms: number; // nombre de formes connues
  weakest_form: VerbForm | AdjectiveForm; // la plus fragile, à travailler
  weakest_grade: Grade;
};

// Phrase de traduction où un mot a servi (D114 A), la plus récente d'abord.
export type UsageSentence = {
  reviewed_at: string; // UTC, format de la base
  rating: number; // 3 juste, 1 en rouge
  french: string;
  answer: string;
  correction: string;
  verdict: Verdict; // verdict de toute la phrase
};

// Un sceau du carnet (D91 A).
export type SealStatus = {
  kanji: string;
  label: string;
  earned: boolean;
  remaining: string | null; // "encore 5 jours" ; null si obtenu ou non chiffrable
};

// Bloc "Prochaine étape" des statistiques (D113 A).
export type UsageStep = {
  waiting_usage: number; // n'attendent qu'une phrase juste pour passer à 花
  usage_due: number; // à réemployer maintenant
  never_used: number; // vus dans Réviser, jamais employés en traduction
};

// Une journée : date locale "AAAA-MM-JJ", révisions (Réviser) et phrases traduites.
export type DayCount = { date: string; count: number; sentences: number };

export type StatsOverview = {
  active_words: number;
  reviews_today: number;
  due_now: number;
  streak_days: number; // série en cours, un jour de repos par semaine toléré (D92 A)
  record_days: number; // plus longue série depuis le début (D90 A)
  review_days: number; // jours avec au moins une révision
  total_reviews: number;
  success_rate: number | null; // 0 à 1, sur 30 jours
  days: DayCount[]; // du premier jour d'étude à aujourd'hui (D90 A) ; vide sans étude
  seals: SealStatus[]; // carnet de sceaux (D91 A), dans l'ordre d'affichage
  word_grades: GradeCounts;
  kanji_grades: GradeCounts;
  lessons: { lesson_id: number; grades: GradeCounts }[];
  next_step: UsageStep;
};

// Instantané pris au début d'une session ou d'une série (renvoyé tel quel à Rust).
export type ItemGrade = { item_id: number; grade: Grade; usage: Grade | null };

// Montée ou descente du grade d'un mot, ou de sa compétence "Employer" (D115 A).
export type GradeChange = {
  item_id: number;
  kana: string | null;
  kanji: string | null;
  meaning: string | null; // premier sens (D102 A)
  kind: "grade" | "usage";
  from: Grade;
  to: Grade;
};

// --- Carnet de règles (D131 A) ---

// Module du carnet = un onglet de Grammaire.
export type RuleModule = "calendar" | "numbers" | "tools" | "adjectives";

// Un élément : un mois, un jour, un nombre... (RuleElement en Rust).
export type RuleElement = {
  key: string; // "calendar.months:4" : partie, deux-points, valeur
  prompt: string; // en français : "avril", "le 4 du mois", "300"
  kana: string; // lecture ; deux lectures possibles : "よん / し"
  written: string; // "四月", "三百"
  irregular: boolean; // sceau rouge 例 (D136 B)
  rule: string | null; // explication propre à l'élément
  marked: string | null; // lecture avec la partie qui change entre crochets : "い[っぽ]ん"
  example_jp: string | null; // phrase d'exemple (mots interrogatifs)
  example_fr: string | null;
};

// Ce qu'un compteur ajoute à sa partie (case de l'onglet Compter).
export type Counter = {
  symbol: string; // "本"
  reading: string; // lecture du symbole seul, pour ses furigana : "ほん"
  what: string; // "objets longs : stylos, bouteilles"
  question: string; // pour demander combien : "なんぼん"
};

// Un bloc de la lecture d'un prix : "3 000" => さんぜん (why : seulement si irrégulier).
export type NumberBlock = { value: string; kana: string; why: string | null };

// Une partie d'un module, avec son interrupteur "vu en cours" (D137 A).
export type RulePart = {
  id: string; // "calendar.months"
  name: string;
  summary: string; // la règle de la partie en une phrase
  lessons: string[];
  counter: Counter | null; // seulement pour un compteur
  seen: boolean;
  card_count: number; // cartes existantes, supprimées si on décoche
  elements: RuleElement[];
  // Défis (D138 A) : 5 dernières réponses par clé d'élément, de la plus ancienne à la plus
  // récente (true = juste), et réponses justes / données sur 30 jours.
  recent: Record<string, boolean[]>;
  correct_30d: number;
  answered_30d: number;
};

// --- Défis de 60 s (D132 A, D138 A) ---

// Un défi : un module du carnet, ou "Mes erreurs".
export type ChallengeKind = RuleModule | "errors";

export type ChallengeSummary = {
  kind: ChallengeKind;
  name: string;
  question_count: number; // éléments des parties cochées
  failed_count: number; // éléments ratés à leur dernière réponse
  record: number;
  seal: boolean; // record >= objectif du sceau
};

// Une question : `choices` commence par la bonne réponse ; le front les mélange.
export type ChallengeQuestion = {
  key: string;
  part: string;
  module: RuleModule;
  prompt: string;
  written: string | null; // "三本", seulement s'il diffère de la réponse
  answer: string;
  choices: string[];
  rule: string;
  priority: boolean; // "Mes erreurs" : ratée à sa dernière réponse, posée en premier
};

export type ChallengeStart = {
  seconds: number;
  seal_goal: number;
  record: number;
  questions: ChallengeQuestion[];
};

// Réponse donnée, envoyée à Rust à la fin, qui vérifie lui-même si elle est juste.
export type GivenAnswer = { key: string; given: string };

export type ChallengeMistake = {
  key: string;
  prompt: string;
  written: string | null;
  given: string;
  answer: string;
  rule: string;
};

export type ChallengePartRate = {
  part: string;
  name: string;
  correct: number;
  answered: number;
};

export type ChallengeReport = {
  score: number;
  answered: number;
  best_streak: number;
  previous_record: number;
  record: number;
  seal_goal: number;
  new_seal: boolean;
  mistakes: ChallengeMistake[];
  parts: ChallengePartRate[]; // parties interrogées, taux sur 30 jours
};

// Date du jour en japonais (bandeau de Réviser et du Calendrier).
export type JapaneseDate = {
  written: string; // "十二月四日（金）"
  kana: string; // "じゅうにがつ よっか きんようび"
  french: string; // "vendredi 4 décembre"
};

// Un adjectif de la base et ses 4 formes polies (onglet Adjectifs). forms vide : il ne se
// conjugue pas automatiquement (adjectif en -i sans い final).
export type AdjectiveForms = {
  item_id: number;
  kana: string;
  kanji: string | null;
  adjective_type: "i_adjective" | "na_adjective";
  meaning: string;
  forms: { form: AdjectiveForm; kana: string; kanji: string | null }[];
};

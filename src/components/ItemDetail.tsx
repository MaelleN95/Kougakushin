// Panneau de détail de l'onglet Éléments (maquette Nuit japonaise, D116 A) : l'élément choisi
// dans la liste, son grade en sceau, ses trois compétences en français courant et ce qui
// manque pour le grade suivant (D112 A), "Oublié N fois" (D89 A), puis, sur demande, le
// détail brut des cartes FSRS et les phrases où le mot a servi (D114 A).

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import {
  CARD_LABELS,
  GRADES,
  RATING_LABELS,
  SKILLS,
  STATE_LABELS,
  dbDate,
  formatDays,
  formatDbDate,
  gradeText,
  retentionText,
} from "../grades";
import type { ConjugationSkill, Item, UsageSentence, VerbForm, VerbWarning, WordProgress } from "../types";
import { formName } from "../adjectiveForms";
import { ItemConjugation } from "./ConjugationTable";
import { GradeChip } from "./GradeChanges";
import { WORD_TYPE_LABELS } from "./ItemForm";
import KanjiWords from "./KanjiWords";
import WordKanji, { kanjiOf } from "./WordKanji";
import MeaningTags from "./MeaningTags";
import GradeName from "./GradeName";
import Seal from "./Seal";
import UiText from "./UiText";
import Sheet from "./Sheet";
import { SkeletonLines } from "./Skeleton";
import { isAdjectiveType } from "./AdjectiveNegativeField";
import { isVerbType } from "./VerbFields";
import JpText from "./JpText";
import { plural } from "../utils";

// Message affiché sous un mot signalé par Rust (list_verb_warnings).
const VERB_WARNING_LABELS = {
  type_missing: "Type de verbe à préciser ? (le mot ressemble à un verbe)",
  invalid_ending: "Type de verbe incompatible avec la terminaison : pas de conjugaison",
} as const;

type Props = {
  item: Item;
  progress: WordProgress | undefined; // absent pour la grammaire (pas de cartes)
  lessonLabel: string;
  warnings: VerbWarning[];
  knownForms: VerbForm[];
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
  // Clic sur un kanji du mot : ouvre sa fiche (section "Kanji"). Absent : section non affichée.
  onOpenKanji?: (kanji: Item) => void;
};

export default function ItemDetail(props: Props) {
  const { item, progress, lessonLabel, warnings, knownForms } = props;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [conjugationOpen, setConjugationOpen] = useState(false);
  const [raw, setRaw] = useState(false);
  const content = item.content;

  // Autre élément choisi : tout se replie.
  useEffect(() => {
    setConfirmDelete(false);
    setConjugationOpen(false);
    setRaw(false);
  }, [item.id]);

  const typeLabel =
    content.kind === "vocab"
      ? content.word_type
        ? WORD_TYPE_LABELS[content.word_type]
        : "Mot"
      : content.kind === "kanji"
        ? "Kanji"
        : "Grammaire";
  const grade = progress?.grade ?? null;

  return (
    <Sheet className="flex flex-col gap-4 p-6">
      {/* En-tête : le mot, ses sens, son grade en sceau. */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          {content.kind === "vocab" && (
            <>
              <span className="font-jp text-[34px] leading-tight">{content.kana}</span>
              {content.kanji && (
                <span className="font-jp text-lg text-muted">
                  <JpText text={content.kanji} />
                </span>
              )}
              {content.romaji && <span className="text-sm text-muted">{content.romaji}</span>}
            </>
          )}
          {content.kind === "kanji" && (
            <span className="font-jp text-[64px] leading-none">
              <JpText text={content.character} />
            </span>
          )}
          {content.kind === "grammar" && <span className="text-xl font-semibold">{content.title}</span>}
        </div>
        {grade && <Seal kanji={GRADES[grade].kanji} size={40} label={gradeText(grade)} />}
      </div>
      {content.kind !== "grammar" && <MeaningTags meanings={content.meanings} />}
      <p className="text-[13px] text-muted">
        {[typeLabel, lessonLabel, grade && <GradeName key="grade" grade={grade} />, !item.active && "inactif"]
          .filter((part) => part)
          .map((part, i) => (
            <span key={i}>
              {i > 0 && " · "}
              {part}
            </span>
          ))}
      </p>

      {/* Verbe d'état (D156 A) : visible sans déplier la conjugaison. */}
      {item.state_verb && (
        <p className="self-start rounded-[2px] border-l-[3px] border-copper bg-copper/10 px-3 py-1.5 text-[13px]">
          <span className="font-semibold text-copper">Verbe d'état</span> : surtout employé en -te iru, pour
          un état qui dure.
        </p>
      )}

      {warnings.map((w) => (
        <p key={w.issue} className="text-sm text-warn">
          {VERB_WARNING_LABELS[w.issue]}
        </p>
      ))}

      {content.kind === "grammar" && <p className="whitespace-pre-line text-sm">{content.explanation}</p>}

      {content.kind === "kanji" && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-sm text-muted">On</dt>
          <dd className="font-jp text-lg">{content.on_readings || "-"}</dd>
          <dt className="text-sm text-muted">Kun</dt>
          <dd className="font-jp text-lg">{content.kun_readings || "-"}</dd>
        </dl>
      )}

      {item.example_jp && (
        <p className="text-sm">
          <span className="font-jp">
            <JpText text={item.example_jp} />
          </span>
          {item.example_fr && <span className="text-muted"> - {item.example_fr}</span>}
        </p>
      )}

      {/* Compétences et prochaine étape (D112 A), "Oublié N fois" (D89 A). */}
      {progress && (
        <div className="flex flex-col gap-2.5 border-t border-dashed border-line pt-3 text-sm">
          {content.kind === "vocab" && <SkillLines word={progress} />}
          {progress.next_step && (
            <p>
              <UiText text={progress.next_step} />
            </p>
          )}
          <p className="text-[13px] text-muted">
            {progress.again_count === 0
              ? "Jamais oublié depuis le début."
              : `Oublié ${progress.again_count} fois depuis le début.`}
          </p>
          <button
            type="button"
            className="self-start text-xs text-muted underline hover:text-ink"
            onClick={() => setRaw(!raw)}
          >
            {raw ? "Masquer le détail des cartes" : "Voir le détail des cartes"}
          </button>
          {raw && (
            <>
              <CardDetails word={progress} />
              {progress.skills.usage !== null && <UsageSentences itemId={item.id} />}
            </>
          )}
        </div>
      )}

      {content.kind === "kanji" && (
        <div className="flex flex-col gap-2">
          <span className="text-[13px] text-muted">Mots qui l'utilisent</span>
          <KanjiWords character={content.character} />
        </div>
      )}

      {/* Lien inverse : les fiches des kanji qui écrivent le mot. */}
      {content.kind === "vocab" && content.kanji && kanjiOf(content.kanji).length > 0 && props.onOpenKanji && (
        <div className="flex flex-col gap-2">
          <span className="text-[13px] text-muted">Kanji</span>
          <WordKanji writing={content.kanji} onOpen={props.onOpenKanji} />
        </div>
      )}

      {content.kind === "vocab" &&
        (isVerbType(content.word_type) || isAdjectiveType(content.word_type)) && (
          <div>
            <button
              type="button"
              className="text-sm text-copper underline"
              onClick={() => setConjugationOpen(!conjugationOpen)}
            >
              {isAdjectiveType(content.word_type)
                ? conjugationOpen
                  ? "Masquer la forme négative"
                  : "Forme négative"
                : conjugationOpen
                  ? "Masquer la conjugaison"
                  : "Conjugaison"}
            </button>
            {conjugationOpen && (
              <ItemConjugation
                // Verbe modifié (kana, type...) : tableau rechargé.
                key={item.updated_at}
                itemId={item.id}
                // Adjectif : sa forme négative n'a pas d'interrupteur "connue".
                known={isVerbType(content.word_type) ? knownForms : undefined}
              />
            )}
          </div>
        )}

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary min-h-10 px-3.5" onClick={props.onEdit}>
          Modifier
        </button>
        <button className="btn min-h-10" onClick={props.onToggleActive}>
          {item.active ? "Désactiver" : "Activer"}
        </button>
        <button
          className="btn-danger min-h-10"
          onClick={() => {
            if (confirmDelete) props.onDelete();
            setConfirmDelete(!confirmDelete);
          }}
          onBlur={() => setConfirmDelete(false)} // clic ailleurs : on désarme
        >
          {confirmDelete ? "Confirmer la suppression ?" : "Supprimer"}
        </button>
      </div>
    </Sheet>
  );
}

// "Reconnaître · 葉 は - feuille · retenu ~12 jours".
function SkillLines({ word }: { word: WordProgress }) {
  const card = (direction: string) => word.cards.find((c) => c.direction === direction);
  const cardOf = { comprehension: card("jp_fr"), production: card("fr_jp"), usage: card("usage") };
  return (
    <ul className="flex flex-col gap-1.5">
      {SKILLS.map((s) => {
        const grade = word.skills[s.key];
        const c = cardOf[s.key];
        if (grade === null || c === undefined) return null;
        let text = retentionText(c.state, c.stability);
        if (s.key === "usage" && c.state !== 0 && !c.has_success) text += ", jamais encore juste";
        return (
          <li key={s.key} className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="w-[5.5rem] font-medium" data-tip={s.help}>
                {s.label}
              </span>
              <GradeChip grade={grade} />
            </span>
            <span className="text-[13px] text-muted">{text}</span>
          </li>
        );
      })}
      {word.conjugation && <ConjugationLine skill={word.conjugation} />}
    </ul>
  );
}

// Ligne "Conjuguer" (D157 A) : moyenne des formes connues, et la plus fragile à travailler.
function ConjugationLine({ skill }: { skill: ConjugationSkill }) {
  return (
    <li className="flex flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <span className="w-[5.5rem] font-medium" data-tip="moyenne des formes connues, dans Réviser">
          Conjuguer
        </span>
        <GradeChip grade={skill.grade} />
      </span>
      <span className="text-[13px] text-muted">
        {skill.forms} forme{skill.forms > 1 ? "s" : ""}
        {skill.forms > 1 && (
          <>
            {" "}
            · la plus fragile : {formName(skill.weakest_form)}, <UiText text={GRADES[skill.weakest_grade].kanji} />
          </>
        )}
      </span>
    </li>
  );
}

// "à revoir" si la date est passée, sinon la date locale.
function nextLabel(value: string): string {
  return dbDate(value) <= new Date() ? "à revoir" : `le ${formatDbDate(value)}`;
}

// Détail brut des cartes FSRS, une ligne par carte (pas de tableau : le panneau est étroit).
function CardDetails({ word }: { word: WordProgress }) {
  return (
    <div className="flex flex-col gap-2.5">
      {word.cards.map((c, i) => (
        <div key={i} className="flex flex-col gap-0.5 text-[13px]">
          <span className="font-semibold">
            {CARD_LABELS[c.direction]}
            {c.form && ` : ${formName(c.form)}`}
          </span>
          <span className="text-muted">
            {STATE_LABELS[c.state] ?? c.state}
            {c.state !== 0 &&
              ` · stabilité ${formatDays(c.stability)} · prochaine ${nextLabel(c.next_review_at)}`}
            {` · ${plural(c.reps, "révision", "révisions")}`}
          </span>
          {c.recent_ratings.length > 0 && (
            <span className="text-muted">
              Dernières notes : {c.recent_ratings.map((r) => RATING_LABELS[r] ?? r).join(", ")}
            </span>
          )}
        </div>
      ))}
      <p className="text-xs text-muted">
        Le grade suit la carte la plus faible
        {word.kind === "kanji"
          ? " (sens et lectures)"
          : <UiText text=" (français ↔ japonais) ; 花 demande une phrase juste, 桜 une utilisation à 花" />}
        . La conjugaison ne compte pas.
      </p>
    </div>
  );
}

// Phrases de traduction où le mot a servi, lues à l'ouverture (D114 A).
function UsageSentences({ itemId }: { itemId: number }) {
  const [sentences, setSentences] = useState<UsageSentence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .listUsageSentences(itemId)
      .then(setSentences)
      .catch((e) => setError(errorMessage(e)));
  }, [itemId]);
  if (error) return <p className="error">{error}</p>;
  if (sentences === null) return <SkeletonLines lines={2} />;
  return (
    <div className="flex flex-col gap-1">
      <h5 className="text-xs font-medium text-muted">Phrases d'utilisation</h5>
      {sentences.length === 0 ? (
        <p className="text-xs text-muted">Pas encore employé dans une traduction.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {sentences.map((u, i) => (
            <li key={i} className="flex flex-col">
              <span className="text-xs text-muted">
                {formatDbDate(u.reviewed_at)} · {u.rating >= 2 ? "juste" : "en rouge"} · {u.french}
              </span>
              <span className="font-jp">
                <JpText text={u.answer} />
              </span>
              {u.verdict !== "correct" && (
                <span className="font-jp text-copper">
                  <JpText text={u.correction} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Un défi en cours (D132 A) : 60 s de questions à 4 choix. Une bonne réponse passe seule à la
// suivante ; une erreur montre la bonne réponse et la règle, puis attend "Suivante" (Entrée).
// Le chrono ne s'arrête pas pendant la correction : lire la règle coûte du temps, c'est voulu.
// Les réponses partent à Rust à la fin, qui vérifie lui-même lesquelles sont justes.
// Défi quitté en route (autre onglet, autre page, après confirmation : D149 A) : les réponses
// déjà données partent quand même, par onLeave.

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChallengeQuestion, ChallengeStart, GivenAnswer } from "../types";
import { digitKey, shuffled } from "../utils";
import Seal from "./Seal";
import JpText, { ContentHints } from "./JpText";

// Délai avant la question suivante après une bonne réponse, le temps de voir le vert.
const NEXT_DELAY_MS = 650;

// Ordre de passage : les questions prioritaires ("Mes erreurs") d'abord, chaque groupe
// mélangé. `avoid` : clé de la dernière question posée, pour ne pas la reposer aussitôt.
function draw(questions: ChallengeQuestion[], avoid?: string): ChallengeQuestion[] {
  const order = [
    ...shuffled(questions.filter((q) => q.priority)),
    ...shuffled(questions.filter((q) => !q.priority)),
  ];
  if (order.length > 1 && order[0].key === avoid) order.push(order.shift()!);
  return order;
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

type Props = {
  name: string;
  seal: string; // kanji du sceau du défi
  start: ChallengeStart;
  onFinish: (answers: GivenAnswer[]) => void;
  onLeave: (answers: GivenAnswer[]) => void; // composant retiré avant la fin du défi
};

export default function ChallengeRun({ name, seal, start, onFinish, onLeave }: Props) {
  const [order, setOrder] = useState(() => draw(start.questions));
  const [index, setIndex] = useState(0);
  const [round, setRound] = useState(0); // tour complet des questions, pour remélanger les choix
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const startedAt = useRef(Date.now());
  const answers = useRef<GivenAnswer[]>([]);
  const finished = useRef(false);

  const question = order[index];
  // Choix mélangés une fois par question posée (pas à chaque rendu).
  const choices = useMemo(() => shuffled(question.choices), [question, round]);
  const remaining = start.seconds - (now - startedAt.current) / 1000;

  function finish() {
    if (finished.current) return;
    finished.current = true;
    onFinish(answers.current);
  }

  function pick(choice: string) {
    if (picked !== null || finished.current) return;
    answers.current.push({ key: question.key, given: choice });
    setPicked(choice);
    if (choice === question.answer) {
      setScore((s) => s + 1);
      setStreak((s) => s + 1);
    } else {
      setStreak(0);
    }
  }

  function next() {
    if (finished.current) return;
    setPicked(null);
    if (index + 1 < order.length) {
      setIndex(index + 1);
    } else {
      setOrder(draw(start.questions, question.key));
      setIndex(0);
      setRound((r) => r + 1);
    }
  }

  // Retrait du composant avant la fin : on enregistre ce qui a été répondu. La ref garde la
  // dernière version de onLeave, car le nettoyage ci-dessous est posé une seule fois.
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(
    () => () => {
      if (finished.current || answers.current.length === 0) return;
      finished.current = true;
      leave.current(answers.current);
    },
    [],
  );

  // Chrono : un rendu toutes les 200 ms ; à zéro, le défi s'arrête.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (remaining <= 0) finish();
  }, [remaining]);

  // Bonne réponse : question suivante après un court délai.
  useEffect(() => {
    if (picked === null || picked !== question.answer) return;
    const timer = window.setTimeout(next, NEXT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [picked]);

  // Clavier : 1 à 4 pour répondre, Entrée pour passer à la suivante.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const n = digitKey(event); // touche physique : marche aussi en AZERTY (D145 A)
      if (picked === null && n !== null && n <= choices.length) {
        pick(choices[n - 1]);
      } else if (picked !== null && event.key === "Enter") {
        event.preventDefault();
        next();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, choices, index, order]);

  const right = picked === question.answer;
  const progress = Math.max(0, Math.min(1, remaining / start.seconds));

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-xl font-semibold">Défi : {name}</h3>
          <p className="text-[13px] text-muted">
            {start.seconds} secondes, autant de bonnes réponses que possible. Touches 1 à 4 pour
            répondre.
          </p>
        </div>
        <div className="flex gap-2.5 max-sm:w-full">
          {[
            { value: score, label: "score", tone: "text-ink" },
            { value: `×${streak}`, label: "série", tone: "text-copper" },
            { value: start.record, label: "record", tone: "text-ink" },
          ].map((box) => (
            <div
              key={box.label}
              className="flex min-w-21 flex-col items-center rounded-[2px] border border-line px-3.5 py-2 max-sm:flex-1"
            >
              <span className={`text-2xl font-bold tabular-nums ${box.tone}`}>{box.value}</span>
              <span className="text-[11px] text-muted">{box.label}</span>
            </div>
          ))}
        </div>
      </header>

      <div
        role="timer"
        aria-label={`${Math.max(0, Math.ceil(remaining))} secondes restantes`}
        className="flex items-center gap-3"
      >
        <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-line-soft">
          <div
            className="h-full bg-linear-to-r from-seal to-copper transition-[width] duration-200 ease-linear"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <span className="text-sm font-semibold tabular-nums">{clock(remaining)}</span>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <section
          aria-live="polite"
          className="flex min-w-0 flex-[3_1_480px] flex-col items-center gap-5 rounded-[3px] border border-line bg-sheet px-6 py-8 text-center outline outline-copper/20 -outline-offset-8 max-sm:px-4 max-sm:py-6"
        >
          <span className="text-[13px] text-muted">Comment dit-on…</span>
          {/* Question et choix sans info-bulle tant qu'on n'a pas répondu (D164 A). */}
          <ContentHints off={picked === null}>
            <span className="text-2xl font-semibold">
              <JpText text={question.prompt} />
            </span>
            {question.written && (
              <span className="font-jp text-5xl leading-none text-copper">
                <JpText text={question.written} />
              </span>
            )}
          </ContentHints>
          <div role="group" aria-label="Réponses" className="grid w-full grid-cols-2 gap-2.5 max-[420px]:grid-cols-1">
            {choices.map((choice, i) => {
              let look = "border-transparent bg-raised hover:bg-line-soft";
              if (picked !== null && choice === question.answer) look = "border-ok bg-ok-soft";
              else if (picked === choice) look = "border-danger bg-danger-soft";
              else if (picked !== null) look = "border-transparent bg-raised opacity-45";
              return (
                <button
                  key={choice}
                  type="button"
                  disabled={picked !== null}
                  onClick={() => pick(choice)}
                  className={`flex min-h-16 items-center justify-center gap-2.5 rounded-[2px] border-2 px-3.5 disabled:[cursor:var(--cur-default)] ${look}`}
                >
                  <span className="text-xs text-muted">{i + 1}</span>
                  <span className="font-jp text-xl">
                    <ContentHints off={picked === null}>
                      <JpText text={choice} />
                    </ContentHints>
                  </span>
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div
              className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-[2px] border-l-[3px] px-4 py-3.5 text-left ${
                right ? "border-ok bg-ok-soft" : "border-danger bg-danger-soft"
              }`}
            >
              <span className="min-w-0 flex-[1_1_260px] break-keep text-sm leading-normal">
                <b>{right ? "Bien vu." : "Pas tout à fait."}</b>{" "}
                {!right && (
                  <>
                    C'est{" "}
                    <span className="font-jp">
                      <JpText text={question.answer} />
                    </span>
                    .{" "}
                  </>
                )}
                {question.rule}
              </span>
              {!right && (
                <button type="button" className="btn-primary min-h-10 px-4 max-sm:w-full" onClick={next}>
                  Suivante (Entrée)
                </button>
              )}
            </div>
          )}
        </section>

        <aside className="flex min-w-0 flex-[2_1_280px] flex-col gap-4">
          <div className="flex items-center gap-4 rounded-[3px] border border-seal/60 bg-seal/10 p-5">
            <Seal kanji={seal} size={52} />
            <div className="flex flex-col gap-1">
              <span className="text-[15px] font-semibold">Sceau à gagner : {seal}</span>
              <span className="text-[13px] leading-normal text-muted">
                {start.seal_goal} bonnes réponses en un défi.
              </span>
            </div>
          </div>
          <p className="text-xs leading-normal text-muted">
            Le défi ne touche pas aux révisions : une erreur ici ne fait revenir aucune carte plus
            tôt.
          </p>
          <button type="button" className="btn min-h-10 self-start px-4 max-sm:w-full" onClick={finish}>
            Arrêter et voir le bilan
          </button>
        </aside>
      </div>
    </div>
  );
}

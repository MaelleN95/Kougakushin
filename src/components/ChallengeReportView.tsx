// Bilan d'un défi (D138 A) : score, record, taux de réussite, meilleure série, progression du
// sceau, puis "À retravailler" (ta réponse barrée, la bonne, la règle) et le taux de chaque
// partie interrogée sur 30 jours.

import type { ChallengeReport } from "../types";
import Seal from "./Seal";

function percent(correct: number, answered: number): number {
  return answered === 0 ? 0 : Math.round((correct / answered) * 100);
}

type Props = {
  name: string;
  seal: string;
  report: ChallengeReport;
  onReplay: () => void;
  onErrors: (() => void) | null; // null : pas d'erreur à retravailler
  onBack: () => void;
};

export default function ChallengeReportView({ name, seal, report, onReplay, onErrors, onBack }: Props) {
  const newRecord = report.score > report.previous_record;
  const sealWon = report.record >= report.seal_goal;
  const stats = [
    { label: "taux de réussite", value: `${percent(report.score, report.answered)} %` },
    { label: "réponses", value: String(report.answered) },
    { label: "meilleure série", value: `×${report.best_streak}` },
  ];

  if (report.answered === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h3 className="text-xl font-semibold">Défi : {name}</h3>
        <p className="text-sm text-muted">Aucune réponse donnée : rien n'a été enregistré.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary min-h-10 px-4" onClick={onReplay}>
            Rejouer
          </button>
          <button type="button" className="btn min-h-10 px-4" onClick={onBack}>
            Retour aux défis
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="report-title"
        className="flex flex-wrap items-center gap-6 rounded-[3px] border border-line bg-sheet p-6 max-sm:p-4"
      >
        <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-1">
          <h3 id="report-title" className="text-[15px] font-semibold text-muted">
            Défi : {name}
          </h3>
          <span className="flex items-baseline gap-3">
            <span className="text-5xl font-bold tabular-nums">{report.score}</span>
            <span className="text-sm text-muted">
              {report.score > 1 ? "bonnes réponses" : "bonne réponse"}
            </span>
          </span>
          <span className={`text-sm ${newRecord ? "font-semibold text-copper" : "text-muted"}`}>
            {newRecord
              ? report.previous_record > 0
                ? `Nouveau record (l'ancien : ${report.previous_record}).`
                : "Premier record."
              : `Record : ${report.record}.`}
          </span>
        </div>
        <dl className="flex flex-[2_1_320px] flex-wrap gap-2.5">
          {stats.map((s) => (
            <div key={s.label} className="flex min-w-24 flex-1 flex-col rounded-[2px] border border-line px-3.5 py-2.5">
              <dt className="order-2 text-[11px] text-muted">{s.label}</dt>
              <dd className="order-1 text-xl font-bold tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="flex items-center gap-4 rounded-[3px] border border-seal/60 bg-seal/10 p-4">
        {sealWon ? (
          <Seal kanji={seal} size={48} label={`Sceau ${seal} gagné`} />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex size-12 shrink-0 items-center justify-center rounded-xs border border-dashed border-muted font-mincho text-2xl text-muted"
          >
            {seal}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-semibold">
            {report.new_seal
              ? `Sceau ${seal} gagné !`
              : sealWon
                ? `Sceau ${seal} déjà gagné.`
                : `Sceau ${seal} : record ${report.record} sur ${report.seal_goal}.`}
          </span>
          {!sealWon && (
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-line-soft">
              <div
                className="h-full bg-seal"
                style={{ width: `${Math.min(100, (report.record / report.seal_goal) * 100)}%` }}
              />
            </div>
          )}
        </div>
      </div>

      <section aria-labelledby="mistakes-title" className="flex flex-col gap-3">
        <h3 id="mistakes-title" className="text-[17px] font-semibold">
          À retravailler ({report.mistakes.length})
        </h3>
        {report.mistakes.length === 0 ? (
          <p className="text-sm text-muted">Aucune erreur dans ce défi.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {report.mistakes.map((m) => (
              <li key={m.key} className="flex flex-col gap-1.5 rounded-[2px] border border-line bg-sheet px-4 py-3">
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold">{m.prompt}</span>
                  {m.written && <span className="font-jp text-sm text-muted">{m.written}</span>}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-jp text-lg">
                  <span className="text-danger line-through decoration-2" aria-label={`Ta réponse : ${m.given}`}>
                    {m.given}
                  </span>
                  <span aria-hidden="true" className="text-sm text-muted">
                    →
                  </span>
                  <span className="text-ok" aria-label={`Bonne réponse : ${m.answer}`}>
                    {m.answer}
                  </span>
                </span>
                <span className="break-keep text-[13px] leading-normal text-muted">{m.rule}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="rates-title" className="flex flex-col gap-3">
        <h3 id="rates-title" className="text-[17px] font-semibold">
          Taux de réussite sur 30 jours
        </h3>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2">
          {report.parts.map((p) => {
            const rate = percent(p.correct, p.answered);
            return (
              <li key={p.part} className="flex flex-col gap-1.5 rounded-[2px] border border-line px-3.5 py-2.5">
                <span className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="font-medium">{p.name}</span>
                  <span className="tabular-nums text-muted">
                    {rate} % · {p.answered} rép.
                  </span>
                </span>
                <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-line-soft">
                  <div className="h-full bg-ok" style={{ width: `${rate}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary min-h-11 px-5 max-sm:flex-1" onClick={onReplay}>
          Rejouer
        </button>
        {onErrors && (
          <button type="button" className="btn min-h-11 px-5 max-sm:flex-1" onClick={onErrors}>
            Défi "Mes erreurs"
          </button>
        )}
        <button type="button" className="btn min-h-11 px-5 max-sm:w-full" onClick={onBack}>
          Retour aux défis
        </button>
      </div>
    </div>
  );
}

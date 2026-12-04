// Onglet "Défis" du carnet de règles (D132 A, D138 A) : un défi de 60 s par module, plus
// "Mes erreurs". Chaque défi a son record et son sceau (gagné à 20 bonnes réponses).
// L'écran passe par trois états : la liste, le défi en cours, le bilan.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { ChallengeKind, ChallengeReport, ChallengeStart, ChallengeSummary, GivenAnswer } from "../types";
import ChallengeReportView from "./ChallengeReportView";
import ChallengeRun from "./ChallengeRun";
import Seal from "./Seal";
import { Loading, Skeleton } from "./Skeleton";

// Kanji du sceau de chaque défi, et ce qu'il interroge.
const CHALLENGES: Record<ChallengeKind, { seal: string; about: string; empty: string }> = {
  calendar: {
    seal: "暦",
    about: "Mois, jours de la semaine, jours du mois.",
    empty: "Coche une partie dans l'onglet Calendrier.",
  },
  numbers: {
    seal: "数",
    about: "Nombres et compteurs : さんぼん, ろっぴゃく...",
    empty: "Coche une partie dans l'onglet Compter.",
  },
  tools: {
    seal: "指",
    about: "こそあど et mots pour poser une question.",
    empty: "Coche une partie dans l'onglet Mots-outils.",
  },
  adjectives: {
    seal: "形",
    about: "Les 4 formes polies de tes adjectifs, et le nom + です.",
    empty: "Coche un type dans l'onglet Adjectifs.",
  },
  errors: {
    seal: "誤",
    about: "Tous les modules : d'abord ce que tu as raté à ta dernière réponse.",
    empty: "Aucune erreur à retravailler pour l'instant.",
  },
};

type Screen =
  | { mode: "list" }
  | { mode: "run"; kind: ChallengeKind; start: ChallengeStart }
  | { mode: "saving"; kind: ChallengeKind; answers: GivenAnswer[] }
  | { mode: "report"; kind: ChallengeKind; report: ChallengeReport };

export default function ChallengesTab() {
  const [list, setList] = useState<ChallengeSummary[] | null>(null);
  const [screen, setScreen] = useState<Screen>({ mode: "list" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    try {
      setList(await api.listChallenges());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    reload();
  }, []);

  async function launch(kind: ChallengeKind) {
    setBusy(true);
    try {
      const start = await api.startChallenge(kind);
      setScreen({ mode: "run", kind, start });
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
      setScreen({ mode: "list" });
    } finally {
      setBusy(false);
    }
  }

  // Envoi des réponses ; en cas d'échec, elles restent là pour réessayer.
  async function save(kind: ChallengeKind, answers: GivenAnswer[]) {
    setScreen({ mode: "saving", kind, answers });
    try {
      const report = await api.finishChallenge(kind, answers);
      setScreen({ mode: "report", kind, report });
      setError(null);
      reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const nameOf = (kind: ChallengeKind) => list?.find((c) => c.kind === kind)?.name ?? "";

  if (screen.mode === "run") {
    return (
      <ChallengeRun
        name={nameOf(screen.kind)}
        seal={CHALLENGES[screen.kind].seal}
        start={screen.start}
        onFinish={(answers) => save(screen.kind, answers)}
      />
    );
  }

  if (screen.mode === "saving") {
    return (
      <div className="flex flex-col items-start gap-3">
        {error ? (
          <>
            <p className="error">{error}</p>
            <button type="button" className="btn-primary min-h-10 px-4" onClick={() => save(screen.kind, screen.answers)}>
              Réessayer l'enregistrement
            </button>
          </>
        ) : (
          <Loading label="Enregistrement du défi" className="w-full">
            <Skeleton className="h-40" />
          </Loading>
        )}
      </div>
    );
  }

  if (screen.mode === "report") {
    const errors = list?.find((c) => c.kind === "errors");
    return (
      <div className="flex flex-col gap-4">
        {error && <p className="error">{error}</p>}
        <ChallengeReportView
          name={nameOf(screen.kind)}
          seal={CHALLENGES[screen.kind].seal}
          report={screen.report}
          onReplay={() => launch(screen.kind)}
          onErrors={errors && errors.failed_count > 0 ? () => launch("errors") : null}
          onBack={() => setScreen({ mode: "list" })}
        />
      </div>
    );
  }

  if (list === null) {
    return (
      <div className="flex flex-col gap-4">
        {error && <p className="error">{error}</p>}
        <Loading label="Chargement des défis" className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </Loading>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1 rounded-[3px] border border-line bg-raised px-4 py-3.5">
        <span className="text-[15px] font-semibold">Défis de 60 secondes</span>
        <span className="text-xs text-muted">
          Questions à 4 choix, tirées des parties cochées "vu en cours". Les défis ne touchent pas
          aux révisions. Sceau d'un défi : 20 bonnes réponses en une fois.
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
        {list.map((c) => {
          const info = CHALLENGES[c.kind];
          const playable = c.kind === "errors" ? c.failed_count > 0 : c.question_count > 0;
          const detail =
            c.kind === "errors"
              ? `${c.failed_count} à retravailler`
              : `${c.question_count} ${c.question_count > 1 ? "questions" : "question"}`;
          return (
            <li key={c.kind} className="flex flex-col gap-3 rounded-[3px] border border-line bg-sheet p-4">
              <div className="flex items-start gap-3">
                {c.seal ? (
                  <Seal kanji={info.seal} size={40} label={`Sceau ${info.seal} gagné`} />
                ) : (
                  <span
                    aria-hidden="true"
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-xs border border-dashed border-muted font-mincho text-xl text-muted"
                  >
                    {info.seal}
                  </span>
                )}
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[15px] font-semibold">{c.name}</span>
                  <span className="text-xs text-muted">
                    {detail} · record {c.record}
                  </span>
                </div>
              </div>
              <p className="flex-1 text-[13px] leading-normal text-muted">{playable ? info.about : info.empty}</p>
              <button
                type="button"
                className="btn-primary min-h-10 px-4"
                disabled={!playable || busy}
                onClick={() => launch(c.kind)}
              >
                Lancer le défi
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

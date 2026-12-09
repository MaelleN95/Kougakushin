// Onglet "Défis" du carnet de règles (D132 A, D138 A) : un défi de 60 s par module, plus
// "Mes erreurs". Chaque défi a son record et son sceau (gagné à 20 bonnes réponses).
// L'écran passe par trois états : la liste, le défi en cours, le bilan.
// Un défi peut aussi être lancé depuis l'onglet de son module (D148 A) : autoStart.

import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import type { ChallengeKind, ChallengeReport, ChallengeStart, ChallengeSummary, GivenAnswer } from "../types";
import ChallengeReportView from "./ChallengeReportView";
import ChallengeRun from "./ChallengeRun";
import Seal from "./Seal";
import UiText from "./UiText";
import { Loading, Skeleton } from "./Skeleton";

// Kanji du sceau de chaque défi, ce qu'il interroge, et l'onglet où cocher ses parties
// (tab : libellé de l'onglet ; absent pour "Mes erreurs", qui n'a pas d'onglet).
const CHALLENGES: Record<ChallengeKind, { seal: string; about: string; empty: string; tab?: string }> = {
  calendar: {
    seal: "暦",
    about: "Mois, jours de la semaine, jours du mois.",
    empty: "Aucune partie cochée \"vu en cours\" pour l'instant.",
    tab: "Calendrier",
  },
  numbers: {
    seal: "数",
    about: "Nombres et compteurs : さんぼん, ろっぴゃく...",
    empty: "Aucune partie cochée \"vu en cours\" pour l'instant.",
    tab: "Compter",
  },
  tools: {
    seal: "指",
    about: "こそあど言葉 (ceci, ici, ce...) et mots pour poser une question.",
    empty: "Aucune partie cochée \"vu en cours\" pour l'instant.",
    tab: "Mots-outils",
  },
  adjectives: {
    seal: "形",
    about: "Les 4 formes polies de tes adjectifs, et le nom + です.",
    empty: "Aucun type d'adjectif coché \"vu en cours\" pour l'instant.",
    tab: "Adjectifs",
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

type Props = {
  autoStart: ChallengeKind | null; // défi à lancer dès l'ouverture (bouton "Défi" d'un module)
  onAutoStarted: () => void;
  onRunningChange: (running: boolean) => void; // défi en cours : la coque confirme avant de quitter
  onOpenModule: (kind: ChallengeKind) => void; // ouvre l'onglet où cocher les parties du défi
};

// Un défi se joue s'il a des questions (ou, pour "erreurs", des réponses ratées à reprendre).
function isPlayable(c: ChallengeSummary): boolean {
  return c.kind === "errors" ? c.failed_count > 0 : c.question_count > 0;
}

export default function ChallengesTab({ autoStart, onAutoStarted, onRunningChange, onOpenModule }: Props) {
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

  // Lancement demandé par un module : une seule fois, puis la demande est effacée.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStart === null || autoStarted.current) return;
    autoStarted.current = true;
    onAutoStarted();
    launch(autoStart);
  }, [autoStart]);

  // La coque sait si un défi tourne (D149 A) ; au retrait de l'onglet, plus aucun ne tourne.
  const running = screen.mode === "run";
  useEffect(() => {
    onRunningChange(running);
  }, [running]);
  useEffect(() => () => onRunningChange(false), []);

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

  // Défi quitté en route (D149 A) : l'écran n'est plus là pour afficher un bilan ou une erreur,
  // l'envoi part seul et un échec est seulement journalisé.
  function saveInBackground(kind: ChallengeKind, answers: GivenAnswer[]) {
    api.finishChallenge(kind, answers).catch((e) => console.error("Défi non enregistré :", errorMessage(e)));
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
        onLeave={(answers) => saveInBackground(screen.kind, answers)}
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

  // Défi conseillé : les erreurs à retravailler s'il y en a, sinon le premier défi jouable
  // sans sceau, sinon le premier jouable.
  const playables = list.filter(isPlayable);
  const suggested = (
    playables.find((c) => c.kind === "errors") ??
    playables.find((c) => !c.seal) ??
    playables[0]
  )?.kind;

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
          const playable = isPlayable(c);
          const detail =
            c.kind === "errors"
              ? `${c.failed_count} à retravailler`
              : `${c.question_count} ${c.question_count > 1 ? "questions" : "question"}`;
          return (
            <li
              key={c.kind}
              className={`flex flex-col gap-3 rounded-[3px] border p-4 ${
                playable ? "border-line bg-sheet" : "border-dashed border-line bg-transparent"
              }`}
            >
              <div className="flex items-start gap-3">
                {c.seal ? (
                  <Seal kanji={info.seal} size={40} label={`Sceau ${info.seal} gagné`} />
                ) : (
                  <Seal kanji={info.seal} size={40} pending />
                )}
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className={`text-[15px] font-semibold ${playable ? "" : "text-muted"}`}>{c.name}</span>
                  <span className="text-xs text-muted">
                    {detail} · record {c.record}
                  </span>
                </div>
              </div>
              <p className="flex-1 text-[13px] leading-normal text-muted">
                <UiText text={playable ? info.about : info.empty} />
              </p>
              {/* Défi vide : pas de bouton grisé, mais le chemin pour le remplir. */}
              {playable ? (
                <button
                  type="button"
                  // Un seul bouton plein : celui du défi conseillé (audit F15).
                  className={`${c.kind === suggested ? "btn-primary" : "btn"} min-h-10 px-4`}
                  disabled={busy}
                  onClick={() => launch(c.kind)}
                >
                  Lancer le défi
                </button>
              ) : (
                info.tab && (
                  <button type="button" className="btn min-h-10 px-4" onClick={() => onOpenModule(c.kind)}>
                    Cocher des parties dans {info.tab} →
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

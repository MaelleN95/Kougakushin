// Confirmation avant de quitter un défi en cours (D149 A) : par la barre latérale, Ctrl N ou un
// autre onglet du carnet. Quitter enregistre les réponses déjà données (voir ChallengeRun).
// Pendant la question, les touches ne vont pas au défi : l'écoute se fait en phase de capture
// sur window, avant celle du défi, et arrête la propagation (stopImmediatePropagation : même
// les autres écouteurs posés sur window ne la reçoivent pas). L'action par défaut reste : Tab
// passe d'un bouton à l'autre, Entrée et Espace cliquent le bouton qui a le focus.

import { useEffect, useRef } from "react";

type Props = {
  onLeave: () => void;
  onStay: () => void;
};

export default function LeaveChallengeDialog({ onLeave, onStay }: Props) {
  const stay = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    stay.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onStay();
      event.stopImmediatePropagation();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onStay]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/70 p-6">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="leave-challenge-title"
        aria-describedby="leave-challenge-text"
        className="flex w-full max-w-md flex-col gap-4 rounded-[3px] border border-line bg-sheet p-6 shadow-[0_18px_40px_rgb(8_6_20/0.35)]"
      >
        <h2 id="leave-challenge-title" className="text-lg font-semibold">
          Quitter le défi en cours ?
        </h2>
        <p id="leave-challenge-text" className="text-sm leading-normal text-muted">
          Les réponses déjà données sont enregistrées : elles comptent dans tes taux et pour "Mes
          erreurs". Le chrono continue tant que tu restes sur cette question.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn min-h-10 px-4 max-sm:flex-1" onClick={onLeave}>
            Quitter le défi
          </button>
          <button
            ref={stay}
            type="button"
            className="btn-primary min-h-10 px-4 max-sm:flex-1"
            onClick={onStay}
          >
            Continuer le défi
          </button>
        </div>
      </div>
    </div>
  );
}

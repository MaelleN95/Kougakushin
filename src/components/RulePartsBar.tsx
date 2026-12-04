// Interrupteurs "vu en cours" du carnet (D137 A), posés à côté de leur contenu (D151 A) :
// chaque section porte l'interrupteur de sa partie (PartSwitch). En haut du module, un bandeau
// de résumé (RulePartsBar) : "N parties vues en cours sur N", "Tout marquer vu" et le défi
// du module (D148 A).
// Cocher une partie crée ses cartes dans Réviser, dans les deux sens (D136 B). Décocher les
// supprime avec leur progression : confirmation d'abord, sur place.

import { useState, type Dispatch, type SetStateAction } from "react";
import { api, errorMessage } from "../api";
import type { RulePart } from "../types";
import Switch from "./Switch";

type SetParts = Dispatch<SetStateAction<RulePart[] | null>>;

// Taux de réussite en défi sur 30 jours (D138 A) ; rien si la partie n'a pas été interrogée.
function partRate(part: RulePart): string {
  if (part.answered_30d === 0) return "";
  return `${Math.round((part.correct_30d / part.answered_30d) * 100)} % en défi`;
}

// Enregistre une partie après l'autre. La liste est mise à jour par fonction (setParts(prev
// => ...)) : deux interrupteurs basculés coup sur coup ne s'écrasent pas.
function useSaveSeen(setParts: SetParts) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(targets: RulePart[], seen: boolean): Promise<boolean> {
    setBusy(true);
    try {
      for (const part of targets) {
        const saved = await api.setRulePartSeen(part.id, seen);
        setParts((prev) => prev && prev.map((p) => (p.id === saved.id ? saved : p)));
      }
      setError(null);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, save };
}

// Bandeau "décocher supprime N cartes" : Confirmer / Annuler.
function ConfirmOff({
  text,
  busy,
  onConfirm,
  onCancel,
}: {
  text: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex w-full flex-wrap items-center gap-3 rounded-[2px] border border-danger bg-danger-soft px-4 py-3 text-left text-sm font-normal text-ink"
    >
      <span className="min-w-0 flex-[1_1_240px]">{text}</span>
      <div className="flex gap-2 max-sm:w-full">
        <button type="button" className="btn-danger min-h-10 px-4 max-sm:flex-auto" disabled={busy} onClick={onConfirm}>
          Confirmer
        </button>
        <button type="button" className="btn min-h-10 px-4 max-sm:flex-auto" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  );
}

type SwitchProps = {
  part: RulePart;
  setParts: SetParts;
  withName?: boolean; // écrire le nom de la partie (sinon, le titre de la section le dit)
};

// Interrupteur d'une partie, posé dans sa section : "Vu en cours", et son taux en défi.
export function PartSwitch({ part, setParts, withName = false }: SwitchProps) {
  const { busy, error, save } = useSaveSeen(setParts);
  const [confirming, setConfirming] = useState(false);
  const rate = partRate(part);

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-2">
      <span className="inline-flex items-center gap-2.5">
        <Switch
          checked={part.seen}
          label={`${part.name} : vu en cours`}
          disabled={busy}
          onChange={() => (part.seen ? setConfirming(true) : save([part], true))}
        />
        <span className="flex flex-col text-left leading-tight">
          <span className={`text-[13px] font-medium ${part.seen ? "text-ink" : "text-muted"}`}>
            {withName && `${part.name} : `}
            {part.seen ? "vu en cours" : "pas encore vu"}
          </span>
          {rate && <span className="text-[11px] font-normal text-muted">{rate}</span>}
        </span>
      </span>
      {confirming && (
        <ConfirmOff
          text={`Marquer "${part.name}" comme pas encore vu supprime ses ${part.card_count} cartes et leur progression.`}
          busy={busy}
          onConfirm={async () => {
            if (await save([part], false)) setConfirming(false);
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
      {error && <span className="error w-full text-left font-normal">{error}</span>}
    </span>
  );
}

type BarProps = {
  title: string;
  parts: RulePart[];
  setParts: SetParts;
  hint?: string; // explication sous le titre, si le module crée ses cartes autrement
  onChallenge?: () => void; // lance le défi de 60 s du module
};

// Bandeau du module : le résumé, "Tout marquer vu" et le défi.
export default function RulePartsBar({ title, parts, setParts, hint, onChallenge }: BarProps) {
  const { busy, error, save } = useSaveSeen(setParts);
  const [confirming, setConfirming] = useState(false);
  const seenCount = parts.filter((p) => p.seen).length;
  const allSeen = seenCount === parts.length;
  const cardCount = parts.reduce((sum, p) => sum + p.card_count, 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-[3px] border border-line bg-raised px-4 py-3.5">
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[15px] font-semibold">{title}</span>
            <span className="text-[13px]">
              {seenCount} {seenCount > 1 ? "parties vues" : "partie vue"} en cours sur {parts.length}
            </span>
          </span>
          <span className="text-xs text-muted">
            {hint ??
              'Coche "vu en cours" sur chaque partie vue en classe : ses cartes arrivent alors dans Réviser, dans les deux sens, et dans le défi.'}
          </span>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          {onChallenge && seenCount > 0 && (
            <button type="button" className="btn-primary min-h-10 px-3.5 max-sm:flex-1" onClick={onChallenge}>
              Défi de 60 s
            </button>
          )}
          <button
            type="button"
            className="btn min-h-10 px-3.5 max-sm:flex-1"
            disabled={busy}
            onClick={() => (allSeen ? setConfirming(true) : save(parts.filter((p) => !p.seen), true))}
          >
            {allSeen ? 'Tout marquer "pas encore"' : "Tout marquer vu"}
          </button>
        </div>
      </div>
      {confirming && (
        <ConfirmOff
          text={`Tout marquer comme pas encore vu supprime ${cardCount} cartes et leur progression.`}
          busy={busy}
          onConfirm={async () => {
            if (await save(parts, false)) setConfirming(false);
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

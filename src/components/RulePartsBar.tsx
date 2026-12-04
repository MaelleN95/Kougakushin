// Bandeau d'un module du carnet (D137 A) : "N parties vues en cours sur N", "Tout marquer vu",
// puis un interrupteur par partie. Cocher une partie crée ses cartes dans Réviser, dans les
// deux sens (D136 B). Décocher les supprime avec leur progression : confirmation d'abord.
// Dès qu'une partie est cochée, les interrupteurs se replient derrière "Modifier" (D146 A) :
// le contenu du module remonte en haut de l'écran. Bouton "Défi" du module : D148 A.

import { useId, useState } from "react";
import { api, errorMessage } from "../api";
import type { RulePart } from "../types";
import Switch from "./Switch";

// "12 éléments" ; pour un type d'adjectif, sans élément propre : ses cartes.
function partSize(part: RulePart): string {
  const n = part.elements.length;
  if (n > 0) return `${n} ${n > 1 ? "éléments" : "élément"}`;
  return part.seen ? `${part.card_count} cartes` : "4 cartes par adjectif";
}

// Taux de réussite en défi sur 30 jours (D138 A) ; rien si la partie n'a pas été interrogée.
function partRate(part: RulePart): string {
  if (part.answered_30d === 0) return "";
  return ` · ${Math.round((part.correct_30d / part.answered_30d) * 100)} % en défi`;
}

type Props = {
  title: string;
  parts: RulePart[];
  onChange: (parts: RulePart[]) => void;
  // Interrupteurs rangés par groupe ("Compteurs", "Nombres") ; sans groupes, une seule liste.
  groups?: { label: string; ids: string[] }[];
  hint?: string; // explication sous le titre, si le module crée ses cartes autrement
  onChallenge?: () => void; // lance le défi de 60 s du module
};

export default function RulePartsBar({ title, parts, onChange, groups, hint, onChallenge }: Props) {
  // Parties dont le décochage attend une confirmation (une seule, ou toutes).
  const [pendingOff, setPendingOff] = useState<RulePart[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seenCount = parts.filter((p) => p.seen).length;
  const allSeen = seenCount === parts.length;
  // Dépliés d'office tant que rien n'est coché : il faut bien commencer quelque part.
  const [open, setOpen] = useState(() => seenCount === 0);
  const switchesId = useId();

  // Enregistre une partie après l'autre ; la liste suit chaque réponse de Rust.
  async function save(targets: RulePart[], seen: boolean) {
    setBusy(true);
    setPendingOff(null);
    try {
      let next = parts;
      for (const part of targets) {
        const saved = await api.setRulePartSeen(part.id, seen);
        next = next.map((p) => (p.id === saved.id ? saved : p));
        onChange(next);
      }
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function toggle(part: RulePart) {
    if (part.seen) setPendingOff([part]);
    else save([part], true);
  }

  function toggleAll() {
    if (allSeen) setPendingOff(parts);
    else save(parts.filter((p) => !p.seen), true);
  }

  const cardCount = (pendingOff ?? []).reduce((sum, p) => sum + p.card_count, 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-[3px] border border-line bg-raised px-4 py-3.5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[15px] font-semibold">{title}</span>
            <span className="text-[13px]">
              {seenCount} {seenCount > 1 ? "parties vues" : "partie vue"} en cours sur{" "}
              {parts.length}
            </span>
          </span>
          <span className="text-xs text-muted">
            {hint ??
              "Coche chaque partie quand elle a été vue en cours : ses cartes arrivent alors dans Réviser, dans les deux sens."}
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
            aria-expanded={open}
            aria-controls={switchesId}
            className="btn min-h-10 px-3.5 max-sm:flex-1"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? "Replier" : "Modifier les parties"}
          </button>
        </div>
      </div>

      <div id={switchesId} className={open ? "flex flex-col gap-3" : "hidden"}>
        <button
          type="button"
          className="btn min-h-10 self-start px-3.5 max-sm:w-full"
          disabled={busy}
          onClick={toggleAll}
        >
          {allSeen ? 'Tout marquer "pas encore"' : "Tout marquer vu"}
        </button>
        {(groups ?? [{ label: "", ids: parts.map((p) => p.id) }]).map((group) => (
          <div
            key={group.label}
            role="group"
            aria-label={group.label || "Parties vues en cours"}
            className="flex flex-col gap-2"
          >
            {group.label && (
              <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                {group.label}
              </span>
            )}
            {/* Colonnes de même largeur (sinon des rangées en escalier) ; mobile : deux colonnes. */}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2 max-sm:grid-cols-2">
              {parts
                .filter((p) => group.ids.includes(p.id))
                .map((part) => (
                  <div
                    key={part.id}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-[2px] border border-line px-3 py-1.5 max-sm:px-2.5"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[13px] font-medium">{part.name}</span>
                      <span className="text-[11px] text-muted">
                        {partSize(part)}
                        {partRate(part)}
                        {/* Mobile : l'interrupteur suffit à dire l'état. */}
                        <span className="max-sm:hidden">
                          {" "}
                          · {part.seen ? "vu en cours" : "pas encore vu"}
                        </span>
                      </span>
                    </span>
                    <Switch
                      checked={part.seen}
                      label={`${part.name} : vu en cours`}
                      disabled={busy}
                      onChange={() => toggle(part)}
                    />
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      {pendingOff !== null && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-[2px] border border-danger bg-danger-soft px-4 py-3 text-sm"
        >
          <span className="min-w-0 flex-[1_1_280px]">
            {pendingOff.length === 1
              ? `Marquer "${pendingOff[0].name}" comme pas encore vu`
              : "Tout marquer comme pas encore vu"}{" "}
            supprime ses {cardCount} cartes et leur progression.
          </span>
          <div className="flex gap-2 max-sm:w-full">
            <button
              type="button"
              className="btn-danger min-h-10 px-4 max-sm:flex-auto"
              disabled={busy}
              onClick={() => save(pendingOff, false)}
            >
              Confirmer
            </button>
            <button
              type="button"
              className="btn min-h-10 px-4 max-sm:flex-auto"
              onClick={() => setPendingOff(null)}
            >
              Annuler
            </button>
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

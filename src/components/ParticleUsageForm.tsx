// Formulaire d'un emploi de particule : ajout (particule modifiable) ou correction (D45).
// En correction, "Supprimer" retire l'emploi du catalogue (deux clics).

import { FormEvent, useState } from "react";
import { api, errorMessage } from "../api";
import type { ParticleUsage, ParticleUsageInput } from "../types";

type Props = {
  editing: ParticleUsage | null; // null = ajout
  particle?: string; // ajout d'un emploi à une particule existante
  onSaved: (saved: ParticleUsage) => void;
  onCancel: () => void;
  onDeleted?: () => void; // en correction seulement
};

export default function ParticleUsageForm({ editing, particle, onSaved, onCancel, onDeleted }: Props) {
  const [input, setInput] = useState<ParticleUsageInput>({
    particle: editing?.particle ?? particle ?? "",
    usage: editing?.usage ?? "",
    explanation: editing?.explanation ?? "",
    example_jp: editing?.example_jp ?? "",
    example_fr: editing?.example_fr ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false); // suppression en deux clics

  // Modifie un seul champ (comme updateFilter dans ItemsPage).
  function set(patch: Partial<ParticleUsageInput>) {
    setInput((current) => ({ ...current, ...patch }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      const saved =
        editing === null ? await api.createParticleUsage(input) : await api.updateParticleUsage(editing.id, input);
      onSaved(saved);
    } catch (e) {
      setError(errorMessage(e)); // ex. champ vide, refusé par Rust
    }
  }

  async function handleDelete() {
    if (editing === null) return;
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    try {
      await api.deleteParticleUsage(editing.id);
      onDeleted?.();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  // La particule n'est modifiable que pour une nouvelle particule.
  const particleLocked = editing !== null || particle !== undefined;
  const label = "flex flex-col gap-1.5 text-[13px] text-muted";

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {!particleLocked && (
          <label className={`${label} w-28 flex-none`}>
            Particule
            <input className="field min-h-[42px] font-jp text-lg" value={input.particle} onChange={(e) => set({ particle: e.target.value })} autoFocus />
          </label>
        )}
        <label className={`${label} min-w-0 flex-[1_1_200px]`}>
          Emploi
          <input
            className="field min-h-[42px]"
            placeholder="ex. Destination"
            value={input.usage}
            onChange={(e) => set({ usage: e.target.value })}
            autoFocus={particleLocked}
          />
        </label>
      </div>
      <label className={label}>
        Explication
        <textarea className="field resize-y text-sm" rows={2} value={input.explanation} onChange={(e) => set({ explanation: e.target.value })} />
      </label>
      <div className="flex flex-wrap gap-3">
        <label className={`${label} min-w-0 flex-[1_1_200px]`}>
          Exemple en japonais
          <input className="field min-h-[42px] font-jp" value={input.example_jp} onChange={(e) => set({ example_jp: e.target.value })} />
        </label>
        <label className={`${label} min-w-0 flex-[1_1_200px]`}>
          Traduction de l'exemple
          <input className="field min-h-[42px]" value={input.example_fr} onChange={(e) => set({ example_fr: e.target.value })} />
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary min-h-10 px-5 max-sm:flex-auto">
          {editing === null ? "Ajouter" : "Enregistrer"}
        </button>
        <button type="button" className="btn min-h-10 px-4 max-sm:flex-auto" onClick={onCancel}>
          Annuler
        </button>
        {editing !== null && (
          <button
            type="button"
            className={`ml-auto min-h-10 px-4 max-sm:ml-0 max-sm:flex-auto ${
              armed ? "rounded-[2px] bg-danger text-sm font-semibold text-night" : "btn-danger"
            }`}
            onClick={handleDelete}
            onBlur={() => setArmed(false)} // clic ailleurs : on désarme
          >
            {armed ? "Confirmer la suppression ?" : "Supprimer"}
          </button>
        )}
      </div>
    </form>
  );
}

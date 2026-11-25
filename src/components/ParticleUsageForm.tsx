// Formulaire d'un emploi de particule : ajout (particule modifiable) ou correction (D45).

import { FormEvent, useState } from "react";
import { api, errorMessage } from "../api";
import type { ParticleUsage, ParticleUsageInput } from "../types";

type Props = {
  editing: ParticleUsage | null; // null = ajout
  particle?: string; // ajout d'un emploi à une particule existante
  onSaved: () => void;
  onCancel: () => void;
};

export default function ParticleUsageForm({ editing, particle, onSaved, onCancel }: Props) {
  const [input, setInput] = useState<ParticleUsageInput>({
    particle: editing?.particle ?? particle ?? "",
    usage: editing?.usage ?? "",
    explanation: editing?.explanation ?? "",
    example_jp: editing?.example_jp ?? "",
    example_fr: editing?.example_fr ?? "",
  });
  const [error, setError] = useState<string | null>(null);

  // Modifie un seul champ (comme updateFilter dans ItemsPage).
  function set(patch: Partial<ParticleUsageInput>) {
    setInput((current) => ({ ...current, ...patch }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      if (editing === null) {
        await api.createParticleUsage(input);
      } else {
        await api.updateParticleUsage(editing.id, input);
      }
      onSaved();
    } catch (e) {
      setError(errorMessage(e)); // ex. champ vide, refusé par Rust
    }
  }

  // La particule n'est modifiable que pour une nouvelle particule.
  const particleLocked = editing !== null || particle !== undefined;

  return (
    <form onSubmit={handleSubmit} className="space-y-2 rounded-md bg-stone-50 p-3">
      <div className="grid gap-2 sm:grid-cols-[8rem_1fr]">
        <input
          className="field"
          placeholder="Particule"
          value={input.particle}
          disabled={particleLocked}
          onChange={(e) => set({ particle: e.target.value })}
        />
        <input
          className="field"
          placeholder="Emploi (ex. Destination)"
          value={input.usage}
          onChange={(e) => set({ usage: e.target.value })}
          autoFocus
        />
      </div>
      <textarea
        className="field"
        rows={2}
        placeholder="Explication"
        value={input.explanation}
        onChange={(e) => set({ explanation: e.target.value })}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className="field"
          placeholder="Exemple en japonais"
          value={input.example_jp}
          onChange={(e) => set({ example_jp: e.target.value })}
        />
        <input
          className="field"
          placeholder="Traduction de l'exemple"
          value={input.example_fr}
          onChange={(e) => set({ example_fr: e.target.value })}
        />
      </div>
      {error && <p className="error">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary">
          {editing === null ? "Ajouter" : "Enregistrer"}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}

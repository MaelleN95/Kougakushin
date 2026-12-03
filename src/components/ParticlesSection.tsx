// Section "Particules" de l'onglet Grammaire : catalogue fourni par l'application, un
// interrupteur "je connais" par emploi (D38 A), et correction du catalogue (D45) :
// modifier, ajouter ou supprimer un emploi, ajouter une particule.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { ParticleUsage } from "../types";
import ParticleUsageForm from "./ParticleUsageForm";
import { Loading, Skeleton } from "./Skeleton";

// Emplois regroupés par particule, dans l'ordre du catalogue (la liste arrive déjà triée).
function groupByParticle(usages: ParticleUsage[]): { particle: string; usages: ParticleUsage[] }[] {
  const groups: { particle: string; usages: ParticleUsage[] }[] = [];
  for (const usage of usages) {
    const last = groups[groups.length - 1];
    if (last && last.particle === usage.particle) {
      last.usages.push(usage);
    } else {
      groups.push({ particle: usage.particle, usages: [usage] });
    }
  }
  return groups;
}

// Formulaire ouvert : correction d'un emploi, ajout à une particule, ou nouvelle particule.
type Editing =
  | { kind: "usage"; usage: ParticleUsage }
  | { kind: "add"; particle: string }
  | { kind: "new-particle" }
  | null;

export default function ParticlesSection() {
  const [usages, setUsages] = useState<ParticleUsage[]>([]);
  const [editing, setEditing] = useState<Editing>(null);
  // Suppression en deux clics, comme ailleurs dans l'application.
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false); // première lecture faite

  async function reload() {
    try {
      setUsages(await api.listParticleUsages());
      setLoaded(true);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  useEffect(() => {
    reload();
  }, []);

  async function toggleUsage(usage: ParticleUsage) {
    try {
      const updated = await api.setParticleUsageActive(usage.id, !usage.active);
      setUsages((current) => current.map((u) => (u.id === updated.id ? updated : u)));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function setParticle(particle: string, active: boolean) {
    try {
      await api.setParticleActive(particle, active);
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function handleDelete(id: number) {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      return;
    }
    setPendingDeleteId(null);
    try {
      await api.deleteParticleUsage(id);
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function saved() {
    setEditing(null);
    reload();
  }

  const knownCount = usages.filter((u) => u.active).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h3 className="text-lg font-semibold">Particules</h3>
        {loaded && (
          <span className="text-sm text-muted">
            {knownCount} / {usages.length} emplois connus
          </span>
        )}
        <button className="btn ml-auto" onClick={() => setEditing({ kind: "new-particle" })}>
          + Nouvelle particule
        </button>
      </div>
      <p className="text-sm text-muted">
        Coche les emplois que tu connais : l'IA n'utilisera que ceux-là. Une particule dont aucun
        emploi n'est coché est signalée si elle apparaît dans une phrase. Si une explication ne
        correspond pas à ton cours, corrige-la.
      </p>

      {error && <p className="error">{error}</p>}

      {editing?.kind === "new-particle" && (
        <ParticleUsageForm editing={null} onSaved={saved} onCancel={() => setEditing(null)} />
      )}

      {!loaded && !error && (
        // Forme des cadres de particules : la particule, puis deux emplois.
        <Loading label="Chargement des particules" className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="card space-y-3">
              <Skeleton className="h-8 w-10" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </Loading>
      )}

      {groupByParticle(usages).map((group) => {
        const allActive = group.usages.every((u) => u.active);
        const activeCount = group.usages.filter((u) => u.active).length;
        return (
          <div key={group.particle} className="card space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h4 className="text-2xl font-bold">{group.particle}</h4>
              <span className="text-sm text-muted">
                {activeCount} / {group.usages.length} emploi(s) connu(s)
              </span>
              <div className="ml-auto flex gap-2">
                <button
                  className="btn"
                  onClick={() => setEditing({ kind: "add", particle: group.particle })}
                >
                  + Emploi
                </button>
                <button className="btn" onClick={() => setParticle(group.particle, !allActive)}>
                  {allActive ? "Tout décocher" : "Tout cocher"}
                </button>
              </div>
            </div>
            <ul className="space-y-2">
              {group.usages.map((usage) =>
                editing?.kind === "usage" && editing.usage.id === usage.id ? (
                  <li key={usage.id} className="border-t border-line-soft pt-2">
                    <ParticleUsageForm
                      editing={usage}
                      onSaved={saved}
                      onCancel={() => setEditing(null)}
                    />
                  </li>
                ) : (
                  <li
                    key={usage.id}
                    className={`flex items-start gap-3 border-t border-line-soft pt-2 ${
                      usage.active ? "" : "opacity-60"
                    }`}
                  >
                    <input
                      id={`particle-usage-${usage.id}`}
                      type="checkbox"
                      className="mt-1.5 shrink-0"
                      checked={usage.active}
                      onChange={() => toggleUsage(usage)}
                    />
                    <label htmlFor={`particle-usage-${usage.id}`} className="min-w-0 flex-1">
                      <p className="font-medium">{usage.usage}</p>
                      <p className="text-sm">{usage.explanation}</p>
                      <p className="mt-1 text-sm">
                        {usage.example_jp}
                        <span className="text-muted"> - {usage.example_fr}</span>
                      </p>
                    </label>
                    <div className="flex shrink-0 gap-1">
                      <button
                        className="btn"
                        onClick={() => setEditing({ kind: "usage", usage })}
                      >
                        Corriger
                      </button>
                      <button
                        className="btn-danger"
                        onClick={() => handleDelete(usage.id)}
                        onBlur={() => setPendingDeleteId(null)}
                      >
                        {pendingDeleteId === usage.id ? "Confirmer ?" : "Supprimer"}
                      </button>
                    </div>
                  </li>
                ),
              )}
            </ul>
            {editing?.kind === "add" && editing.particle === group.particle && (
              <ParticleUsageForm
                editing={null}
                particle={group.particle}
                onSaved={saved}
                onCancel={() => setEditing(null)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

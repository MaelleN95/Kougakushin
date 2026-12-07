// Section "Particules" de l'onglet Grammaire (D38 A, D45, D126 A) : une grille d'une case par
// particule (emplois connus et petite barre), et la fiche de la particule choisie, avec un
// interrupteur "je connais" par emploi. On y corrige aussi le catalogue : modifier, ajouter
// ou supprimer un emploi, ajouter une particule.
// Grand écran : fiche à droite. Écran étroit : fiche insérée sous la rangée de la case choisie.

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import type { ParticleUsage } from "../types";
import { WIDE_QUERY, useMediaQuery } from "../useMediaQuery";
import ParticleUsageForm from "./ParticleUsageForm";
import Sheet from "./Sheet";
import { Loading, Skeleton } from "./Skeleton";
import Switch from "./Switch";
import JpText from "./JpText";

// Emplois regroupés par particule, dans l'ordre du catalogue (la liste arrive déjà triée).
function groupByParticle(usages: ParticleUsage[]): { particle: string; usages: ParticleUsage[] }[] {
  const groups: { particle: string; usages: ParticleUsage[] }[] = [];
  for (const usage of usages) {
    const last = groups[groups.length - 1];
    if (last && last.particle === usage.particle) last.usages.push(usage);
    else groups.push({ particle: usage.particle, usages: [usage] });
  }
  return groups;
}

type Props = {
  usages: ParticleUsage[] | null; // null = pas encore lus
  onChange: (usages: ParticleUsage[]) => void;
  reload: () => Promise<void>;
};

export default function ParticlesSection({ usages, onChange, reload }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false); // formulaire "nouvelle particule" ouvert
  const [error, setError] = useState<string | null>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  // Nombre de colonnes de la grille, lu sur le rendu (comme la grille Kanji).
  const grid = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);

  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const measure = () =>
      setColumns(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [usages !== null]);

  const groups = groupByParticle(usages ?? []);

  async function act(action: () => Promise<void>) {
    try {
      await action();
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const toggleUsage = (usage: ParticleUsage) =>
    act(async () => {
      const updated = await api.setParticleUsageActive(usage.id, !usage.active);
      onChange((usages ?? []).map((u) => (u.id === updated.id ? updated : u)));
    });

  const setParticle = (particle: string, active: boolean) =>
    act(async () => {
      await api.setParticleActive(particle, active);
      await reload();
    });

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <h3 className="text-[17px] font-semibold">Particules</h3>
      <button
        type="button"
        aria-pressed={creating}
        className="btn min-h-10 px-3.5 max-sm:flex-auto"
        onClick={() => setCreating((c) => !c)}
      >
        + Ajouter une particule
      </button>
    </div>
  );

  if (usages === null) {
    return (
      <section className="flex flex-col gap-3.5">
        {header}
        <Loading label="Chargement des particules" className="grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="h-[84px]" />
          ))}
        </Loading>
      </section>
    );
  }

  // Grand écran : la fiche n'est jamais vide, la première particule est choisie d'office.
  const current = groups.find((g) => g.particle === selected) ?? (wide ? groups[0] : undefined);
  const pick = (particle: string) => setSelected(!wide && current?.particle === particle ? null : particle);
  const selectedIndex = current ? groups.indexOf(current) : -1;
  const rowEnd =
    selectedIndex < 0 ? -1 : Math.min(groups.length - 1, (Math.floor(selectedIndex / columns) + 1) * columns - 1);

  const newParticleForm = creating && (
    <Sheet className="p-6">
      <h4 className="mb-4 text-lg font-semibold">Nouvelle particule</h4>
      <ParticleUsageForm
        editing={null}
        onSaved={async (saved) => {
          setCreating(false);
          await reload();
          setSelected(saved.particle);
        }}
        onCancel={() => setCreating(false)}
      />
    </Sheet>
  );

  return (
    <section aria-labelledby="particles-title" className="flex flex-col gap-3.5">
      {header}
      <p className="text-[13px] text-muted">
        L'IA n'utilise que les emplois que tu connais. Une particule dont aucun emploi n'est connu
        est signalée si elle apparaît dans une phrase. Si une explication ne correspond pas à ton
        cours, corrige-la.
      </p>
      {error && <p className="error">{error}</p>}
      {!wide && newParticleForm}

      <div className={`flex items-start gap-6 ${wide ? "" : "flex-col"}`}>
        <div
          ref={grid}
          role="group"
          aria-label="Choisir une particule"
          className={`grid w-full min-w-0 grid-cols-[repeat(auto-fill,minmax(72px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 ${wide ? "flex-[2_1_380px]" : ""}`}
        >
          {groups.map((group, i) => {
            const known = group.usages.filter((u) => u.active).length;
            const total = group.usages.length;
            const on = current?.particle === group.particle;
            return (
              // Fragment : la case et la fiche éventuelle sont deux enfants directs de la grille.
              <Fragment key={group.particle}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${group.particle}, ${known} emploi${known > 1 ? "s" : ""} connu${known > 1 ? "s" : ""} sur ${total}`}
                  onClick={() => pick(group.particle)}
                  className={`flex min-h-[76px] flex-col sm:min-h-[84px] items-center justify-center gap-1.5 border-2 transition-colors ${
                    on ? "border-copper bg-line" : "border-transparent bg-raised hover:border-line"
                  }`}
                >
                  <span className="font-jp text-[26px] leading-none">{group.particle}</span>
                  <span className="text-[11px] text-muted">
                    {known}/{total}
                  </span>
                  <span aria-hidden="true" className="block h-[3px] w-[70%] bg-line-soft">
                    <span className="block h-full bg-copper" style={{ width: `${Math.round((known / total) * 100)}%` }} />
                  </span>
                </button>
                {!wide && i === rowEnd && current && (
                  <div className="col-span-full py-1">
                    <ParticleDetail
                      key={current.particle}
                      particle={current.particle}
                      usages={current.usages}
                      onToggle={toggleUsage}
                      onSetAll={setParticle}
                      reload={reload}
                    />
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
        {wide && (
          <aside aria-label="Emplois de la particule" className="sticky top-6 min-w-0 flex-[3_1_420px]">
            {newParticleForm ||
              (current && (
                <ParticleDetail
                  key={current.particle}
                  particle={current.particle}
                  usages={current.usages}
                  onToggle={toggleUsage}
                  onSetAll={setParticle}
                  reload={reload}
                />
              ))}
          </aside>
        )}
      </div>
    </section>
  );
}

// Fiche d'une particule : ses emplois avec leur interrupteur, correction et ajout.
function ParticleDetail({
  particle,
  usages,
  onToggle,
  onSetAll,
  reload,
}: {
  particle: string;
  usages: ParticleUsage[];
  onToggle: (usage: ParticleUsage) => void;
  onSetAll: (particle: string, active: boolean) => void;
  reload: () => Promise<void>;
}) {
  // Emploi en cours de correction, ou "add" pour l'ajout d'un emploi.
  const [editing, setEditing] = useState<number | "add" | null>(null);
  const known = usages.filter((u) => u.active).length;
  const allKnown = known === usages.length;

  async function saved() {
    setEditing(null);
    await reload();
  }

  return (
    <Sheet className="flex flex-col gap-4 p-6 max-sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="font-jp text-[56px] leading-none">{particle}</span>
          <span className="text-sm text-muted">
            {known} emploi{known > 1 ? "s" : ""} connu{known > 1 ? "s" : ""} sur {usages.length}
          </span>
        </div>
        <button type="button" className="btn min-h-10 px-3.5 max-sm:flex-auto" onClick={() => onSetAll(particle, !allKnown)}>
          {allKnown ? `Tout marquer "pas encore"` : "Je les connais tous"}
        </button>
      </div>
      <ul className="flex flex-col">
        {usages.map((usage) => (
          <li key={usage.id} className="border-t border-dashed border-line py-3.5">
            {editing === usage.id ? (
              <ParticleUsageForm editing={usage} onSaved={saved} onCancel={() => setEditing(null)} onDeleted={saved} />
            ) : (
              <div className="flex items-start gap-3.5">
                <div className="pt-0.5">
                  <Switch label={`${usage.usage} : je connais`} checked={usage.active} onChange={() => onToggle(usage)} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {/* "Modifier" sur la ligne du titre : l'explication garde toute la largeur. */}
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[15px] font-semibold">{usage.usage}</span>
                    <button
                      type="button"
                      className="-mt-1.5 min-h-9 flex-none px-2.5 text-[13px] font-medium text-copper hover:text-ink"
                      onClick={() => setEditing(usage.id)}
                    >
                      Modifier
                    </button>
                  </div>
                  <span className="text-[13px] leading-normal text-muted">{usage.explanation}</span>
                  <span className="text-sm">
                    <span className="font-jp text-base">
                      <JpText text={usage.example_jp} />
                    </span>
                    <span className="text-muted"> - {usage.example_fr}</span>
                  </span>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {editing === "add" ? (
        <div className="border-t border-dashed border-line pt-3.5">
          <ParticleUsageForm editing={null} particle={particle} onSaved={saved} onCancel={() => setEditing(null)} />
        </div>
      ) : (
        <button
          type="button"
          className="min-h-10 self-start rounded-[2px] border border-dashed border-line px-3.5 text-sm font-medium text-muted hover:border-copper hover:text-ink"
          onClick={() => setEditing("add")}
        >
          + Ajouter un emploi de <span className="font-jp">{particle}</span>
        </button>
      )}
    </Sheet>
  );
}

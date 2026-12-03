// Une ligne de réglage (D128 A) : libellé et explication à gauche, commande à droite. Quand la
// place manque, la commande passe dessous et prend toute la largeur si elle est extensible.

import type { ReactNode } from "react";

type Props = {
  label: ReactNode;
  help?: ReactNode;
  htmlFor?: string; // id de la commande, si c'est un champ (select) : le libellé devient cliquable
  // Petite commande (interrupteur) : reste toujours à droite du libellé, sans passer dessous.
  compact?: boolean;
  children: ReactNode; // la commande
};

export default function SettingRow({ label, help, htmlFor, compact = false, children }: Props) {
  const Text = htmlFor ? "label" : "div";
  return (
    <div className={`flex items-center justify-between gap-x-6 gap-y-3 border-t border-line-soft py-4 ${compact ? "" : "flex-wrap"}`}>
      <Text htmlFor={htmlFor} className={`flex min-w-0 flex-col gap-0.5 ${compact ? "flex-1" : "flex-[1_1_260px]"}`}>
        <span className="text-[15px] font-medium">{label}</span>
        {help && <span className="text-[13px] text-muted">{help}</span>}
      </Text>
      {children}
    </div>
  );
}

// Rubrique de réglages : petit titre en capitales, puis ses lignes.
export function SettingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col">
      <h3 className="mb-1.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">{title}</h3>
      {children}
    </section>
  );
}

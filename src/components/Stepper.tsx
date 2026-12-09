// Nombre réglable entre deux bornes : boutons − et +, et le nombre lui-même modifiable au clavier
// (aller de 10 à 50 en quarante clics serait pénible). Seule une valeur dans les bornes est
// transmise ; en quittant le champ, une saisie invalide reprend la dernière valeur valide.

import { useEffect, useState } from "react";

type Props = {
  value: number;
  min: number;
  max: number;
  label: string; // nom du réglage, pour les lecteurs d'écran
  onChange: (value: number) => void;
};

export default function Stepper({ value, min, max, label, onChange }: Props) {
  // Texte en cours de saisie : peut être vide ou hors bornes le temps de taper.
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  function type(text: string) {
    setDraft(text);
    const n = Number(text);
    if (text.trim() !== "" && Number.isInteger(n) && n >= min && n <= max && n !== value) onChange(n);
  }

  const step = (delta: number) => onChange(Math.min(max, Math.max(min, value + delta)));
  const button = "w-11 min-h-[42px] text-xl font-medium hover:bg-raised disabled:opacity-40";

  return (
    <div role="group" aria-label={label} className="inline-flex flex-none items-stretch rounded-[2px] border border-field max-sm:w-full">
      <button type="button" aria-label="Un de moins" className={button} disabled={value <= min} onClick={() => step(-1)}>
        −
      </button>
      <input
        aria-label={`${label} (de ${min} à ${max})`}
        inputMode="numeric"
        value={draft}
        onChange={(e) => type(e.target.value)}
        onBlur={() => setDraft(String(value))}
        className="w-14 min-w-0 border-x border-field bg-transparent max-sm:flex-1 text-center text-base font-semibold outline-none focus:bg-raised"
      />
      <button type="button" aria-label="Un de plus" className={button} disabled={value >= max} onClick={() => step(1)}>
        +
      </button>
    </div>
  );
}

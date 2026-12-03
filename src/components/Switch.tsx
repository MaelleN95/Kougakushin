// Interrupteur marche / arrêt (Réglages, Grammaire). role="switch" + aria-checked : les lecteurs
// d'écran annoncent "activé" ou "désactivé", comme une case à cocher.

type Props = {
  checked: boolean;
  label: string; // lu par les lecteurs d'écran (le libellé visible est à côté)
  onChange: (checked: boolean) => void;
  disabled?: boolean;
};

export default function Switch({ checked, label, onChange, disabled = false }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-[26px] w-11 flex-none rounded-full transition-colors disabled:opacity-50 ${
        checked ? "bg-copper" : "bg-line"
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-1 h-[18px] w-[18px] rounded-full transition-[left] ${
          checked ? "left-[22px] bg-night" : "left-1 bg-muted"
        }`}
      />
    </button>
  );
}

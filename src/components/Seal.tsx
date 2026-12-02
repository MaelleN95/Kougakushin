// Sceau vermillon (D87) : un kanji crème en mincho sur un carré légèrement penché, comme un tampon.
// Sert aux récompenses (carnet de sceaux, D91), aux verdicts et à la série de jours.

type Props = {
  kanji: string;
  size?: number; // côté du carré, en pixels
  label?: string; // texte pour les lecteurs d'écran ; sans label, le sceau est décoratif
};

export default function Seal({ kanji, size = 34, label }: Props) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="inline-flex shrink-0 -rotate-3 items-center justify-center rounded-xs bg-seal font-mincho font-bold text-on-seal"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.56) }}
    >
      {kanji}
    </span>
  );
}

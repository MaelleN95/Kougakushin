// Lecture avec la partie qui change entre crochets : "い[っぽ]ん". La partie entre crochets
// est en cuivre, soulignée (D132 A). Sans crochets, le texte s'affiche tel quel.

export default function MarkedReading({ text }: { text: string }) {
  const pieces = text.split(/[[\]]/); // indices impairs : entre crochets
  return (
    <>
      {pieces.map((piece, i) =>
        i % 2 === 1 ? (
          <span key={i} className="text-copper shadow-[inset_0_-3px_0_rgb(209_139_101/0.45)]">
            {piece}
          </span>
        ) : (
          piece
        ),
      )}
    </>
  );
}

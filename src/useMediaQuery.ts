// Vrai tant que la fenêtre correspond à la requête média ; suit les redimensionnements.
// Partagé par les écrans à panneau de détail (Éléments, Kanji).

import { useEffect, useState } from "react";

// Largeur d'écran assez grande pour un panneau de détail à droite. En dessous, le détail
// s'ouvre juste sous l'élément choisi.
export const WIDE_QUERY = "(min-width: 1200px)";

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

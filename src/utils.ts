// Petites fonctions partagées par les écrans.

// Date du jour en AAAA-MM-JJ, en heure locale.
// Pas toISOString() : il donne la date UTC, donc la veille entre minuit et 1h en France.
export function todayLocal(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Champ facultatif : texte vide ou espaces => null (NULL en base).
export function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

// Copie mélangée d'une liste (Fisher-Yates) : évite de voir les deux sens d'un mot à la suite.
export function shuffled<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// "1 carte", "3 cartes", "1 234 mots" : nombre et mot accordé. En français, 0 et 1 sont
// au singulier ("0 carte"). Seule copie de l'appli (audit F13).
export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
}

// "25 nov." : date d'une leçon (AAAA-MM-JJ), lue comme date locale.
export function shortDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

// Chiffre tapé (1 à 9), quelle que soit la disposition du clavier (D145 A).
// event.key donne le caractère produit : en AZERTY, la touche "3" sans Maj donne '"'.
// event.code désigne la touche physique : "Digit3" (rangée du haut) ou "Numpad3".
export function digitKey(event: KeyboardEvent): number | null {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
  return match ? Number(match[1]) : null;
}

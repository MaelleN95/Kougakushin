// Squelettes de chargement : des blocs à la forme du contenu attendu, qui remplacent les
// phrases du type "Chargement..." (le reflet animé montre que l'application travaille).
// Le style et l'animation sont dans App.css (classe .skeleton).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Un bloc gris animé ; sa taille vient de `className` (ex. "h-4 w-2/3").
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} />;
}

// Zone en cours de chargement : annoncée aux lecteurs d'écran par `label`, les blocs
// eux-mêmes étant masqués (aria-hidden).
export function Loading({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

// Attente d'une réponse de l'IA (audit F5) : barre de progression sous le squelette.
// La barre est estimée, pas mesurée : Ollama ne dit pas où il en est. Elle avance au rythme
// habituel (90 % à la durée prévue), puis ralentit sans jamais dépasser 98 % tant que la
// réponse n'est pas là. Réponse arrivée (done) : elle file à 100 %, puis le contenu s'affiche
// (voir useAiWait). Rien pendant la première seconde : une réponse rapide ne fait rien clignoter.
// aria-hidden : le Loading parent annonce déjà l'attente aux lecteurs d'écran.
const SHOW_AFTER_MS = 1000;
const FINISH_MS = 400; // temps laissé à la barre pour finir avant d'afficher la réponse

export function AiProgress({ expectedSeconds, done }: { expectedSeconds: number; done: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => setElapsed((performance.now() - start) / 1000), 250);
    return () => window.clearInterval(timer);
  }, []);

  if (elapsed * 1000 < SHOW_AFTER_MS && !done) return null;
  const ratio = done
    ? 1
    : elapsed <= expectedSeconds
      ? (0.9 * elapsed) / expectedSeconds
      : 0.9 + 0.08 * (1 - Math.exp(-(elapsed - expectedSeconds) / expectedSeconds));
  return (
    <div aria-hidden="true" className="h-1 w-full bg-line-soft">
      <div
        className="h-full bg-copper transition-[width] ease-linear"
        style={{ width: `${ratio * 100}%`, transitionDuration: done ? `${FINISH_MS - 50}ms` : "300ms" }}
      />
    </div>
  );
}

// Écran d'attente d'une réponse de l'IA : visible pendant l'attente (pending), puis encore
// FINISH_MS après la réponse, le temps que la barre atteigne 100 %. done passe à vrai dès la
// réponse. Une attente de moins d'une seconde n'a pas montré de barre : pas de délai ajouté.
// useLayoutEffect : le délai est posé avant l'affichage, sans image où la réponse apparaît.
export function useAiWait(pending: boolean): { visible: boolean; done: boolean } {
  const startedAt = useRef<number | null>(null);
  const [lingering, setLingering] = useState(false);
  useLayoutEffect(() => {
    if (pending) {
      startedAt.current = performance.now();
      setLingering(false);
      return;
    }
    const started = startedAt.current;
    startedAt.current = null;
    if (started === null || performance.now() - started < SHOW_AFTER_MS) return;
    setLingering(true);
    const timer = window.setTimeout(() => setLingering(false), FINISH_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);
  return { visible: pending || lingering, done: !pending };
}

// Quelques lignes de texte, la dernière plus courte, comme un paragraphe.
export function SkeletonLines({ lines = 3, className = "h-3.5" }: { lines?: number; className?: string }) {
  return (
    <div className="flex flex-col gap-2.5">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={`${className} ${i === lines - 1 ? "w-3/5" : "w-full"}`} />
      ))}
    </div>
  );
}

// Liste de lignes (éléments, leçons...) : un carré à gauche, deux traits de texte.
export function SkeletonList({ rows = 5 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="card flex items-center gap-4 py-3">
          <Skeleton className="h-9 w-9 shrink-0" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

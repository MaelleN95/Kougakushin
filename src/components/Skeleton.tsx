// Squelettes de chargement : des blocs à la forme du contenu attendu, qui remplacent les
// phrases du type "Chargement..." (le reflet animé montre que l'application travaille).
// Le style et l'animation sont dans App.css (classe .skeleton).

import type { ReactNode } from "react";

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

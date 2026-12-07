// Bandeau "Aujourd'hui" : la date du jour en japonais, calculée par Rust à l'heure locale.
// La lecture est cachée d'abord : on essaie de lire la date, puis on vérifie (bouton).
// Affiché en haut de Réviser et dans l'onglet Calendrier de Grammaire.

import { useEffect, useState } from "react";
import { api } from "../api";
import type { JapaneseDate } from "../types";
import { ContentHints, ContentWord } from "./JpText";

type Props = {
  className?: string;
};

export default function TodayBanner({ className = "" }: Props) {
  const [date, setDate] = useState<JapaneseDate | null>(null);
  const [showReading, setShowReading] = useState(false);

  useEffect(() => {
    // Sans date (erreur improbable), le bandeau ne s'affiche pas : il n'est qu'un bonus.
    api.getJapaneseDate().then(setDate).catch(() => setDate(null));
  }, []);

  if (date === null) return null;
  return (
    <section
      aria-label="Date du jour"
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-[3px] border border-seal/50 bg-linear-to-br from-seal/20 to-raised px-6 py-5 ${className}`}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-copper">
          Aujourd'hui
        </span>
        <span className="whitespace-nowrap font-mincho text-3xl leading-tight sm:text-4xl">
          {/* Info-bulle seulement une fois la lecture affichée : avant, c'est la question. */}
          <ContentHints off={!showReading}>
            <ContentWord word={date.written} entry={{ word: date.written, kana: date.kana, meaning: date.french, romaji: true }}>
              {date.written}
            </ContentWord>
          </ContentHints>
        </span>
        {showReading && (
          <>
            <span className="font-jp text-lg">{date.kana}</span>
            <span className="text-[13px] text-muted">{date.french}</span>
          </>
        )}
      </div>
      <button
        type="button"
        aria-pressed={showReading}
        onClick={() => setShowReading((s) => !s)}
        className="btn min-h-10 px-4 font-semibold max-sm:w-full"
      >
        {showReading ? "Masquer la lecture" : "Lire la date"}
      </button>
    </section>
  );
}

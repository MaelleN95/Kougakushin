// Onglet "Compter" du carnet de règles : les compteurs (つ, 個, 人, 冊, 本, 枚, 歳), les grands
// nombres lus par blocs à partir d'un prix, puis une grille par tranche de nombres.
// Lectures, irrégularités et règles viennent du catalogue Rust ; ici, seulement l'affichage.

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { Dispatch, SetStateAction } from "react";
import type { NumberBlock, RuleElement, RulePart } from "../types";

type SetParts = Dispatch<SetStateAction<RulePart[] | null>>;
import RecentDots from "./RecentDots";
import Furigana from "./Furigana";
import RulePartsBar, { PartSwitch } from "./RulePartsBar";
import UiText from "./UiText";
import { useDisplay } from "../displaySettings";
import Seal from "./Seal";
import MarkedReading from "./MarkedReading";
import { Loading, Skeleton } from "./Skeleton";
import JpText, { ContentWord } from "./JpText";

// Prix proposés dans la fiche des grands nombres : ils couvrent les irrégularités.
const PRICES = [300, 600, 800, 1500, 3000, 3800, 8000, 12800];

// Petit carré vermillon : lecture irrégulière.
function IrregularMark({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-[1px] bg-seal ${className}`} />;
}

// Choix d'un compteur, puis du nombre : la lecture, la partie qui change et la règle.
function CountersSection({ counters, setParts }: { counters: RulePart[]; setParts: SetParts }) {
  const { furigana } = useDisplay();
  const [counterId, setCounterId] = useState(counters[0]?.id ?? "");
  const [index, setIndex] = useState(2); // 3, comme dans "3 stylos"
  const part = counters.find((c) => c.id === counterId) ?? counters[0];
  if (part === undefined || part.counter === null) return null;
  const element: RuleElement | undefined = part.elements[index] ?? part.elements[0];
  if (element === undefined) return null;
  const regular = "Régulier : le chiffre suivi du compteur, sans changement.";

  return (
    <section aria-labelledby="counters-title" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="counters-title" className="text-[17px] font-semibold">
          Les compteurs
        </h3>
        <p className="text-[13px] text-muted">Choisis ce que tu comptes, puis combien.</p>
      </div>
      {/* 7 compteurs : 4 + 3, ou une seule ligne quand la place suffit (jamais 6 + 1). */}
      <div role="group" aria-label="Choisir un compteur" className="grid grid-cols-4 gap-2 xl:grid-cols-7">
        {counters.map((c) => {
          const on = c.id === part.id;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setCounterId(c.id);
                setIndex((i) => Math.min(i, c.elements.length - 1));
              }}
              className={`flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-[2px] border-2 p-2.5 text-center ${
                on ? "border-copper bg-raised" : "border-transparent bg-line-soft hover:bg-raised"
              } ${c.seen ? "" : "opacity-65"}`}
            >
              <span className="font-jp text-[26px] leading-none">
                {c.counter && (
                  <ContentWord
                    word={c.counter.symbol}
                    entry={{ word: c.counter.symbol, kana: c.counter.reading, meaning: `compteur : ${c.counter.what}`, romaji: true }}
                  >
                    <Furigana kanji={c.counter.symbol} kana={c.counter.reading} show={furigana} />
                  </ContentWord>
                )}
              </span>
              <span className="text-xs text-muted">{c.counter?.what}</span>
              <span className="text-[11px] text-muted">
                {c.lessons.length > 0 && `${c.lessons.join(", ")} · `}
                {c.seen ? "vu en cours" : "pas encore vu"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-stretch gap-4">
        <div
          aria-live="polite"
          className="flex min-w-0 flex-[3_1_420px] flex-col gap-3.5 rounded-[3px] border border-line bg-sheet p-6 outline outline-1 -outline-offset-8 outline-copper/20"
        >
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <span className="font-jp text-3xl text-muted">
              <JpText text={element.written} />
            </span>
            <span className="font-jp text-5xl leading-tight">
              <MarkedReading text={element.marked ?? element.kana} />
            </span>
            {element.irregular && <Seal kanji="例" size={28} label="Lecture irrégulière" />}
          </div>
          <p className="flex flex-wrap items-center gap-3 text-sm text-muted">
            {element.prompt}
            <RecentDots answers={part.recent[element.key]} />
          </p>
          <p className="break-keep text-sm leading-relaxed">
            {element.rule ?? (part.id === "counters.tsu" ? part.summary : regular)}
          </p>
          <p className="border-t border-dashed border-line pt-3 text-[13px] text-muted">
            Pour demander combien :{" "}
            <span className="font-jp text-base text-ink">{part.counter.question}</span>
          </p>
          {/* Interrupteur du compteur affiché (D151 A). */}
          <PartSwitch part={part} setParts={setParts} withName />
        </div>
        <div
          role="group"
          aria-label="Choisir le nombre"
          className="grid min-w-0 flex-[2_1_280px] grid-cols-5 content-start gap-1.5"
        >
          {part.elements.map((e, i) => {
            const on = i === index;
            return (
              <button
                key={e.key}
                type="button"
                aria-pressed={on}
                aria-label={`${e.prompt} : ${e.kana}${e.irregular ? ", irrégulier" : ""}`}
                onClick={() => setIndex(i)}
                className={`relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-[2px] border-2 px-0.5 py-1.5 ${
                  on ? "border-copper bg-raised" : "border-line-soft bg-sheet hover:bg-raised"
                }`}
              >
                <span className="text-lg font-semibold">{e.key.split(":")[1]}</span>
                <span className="whitespace-nowrap font-jp text-[11px] text-muted">{e.kana}</span>
                {e.irregular && <IrregularMark className="absolute right-1 top-1" />}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// Un prix lu par blocs : 万, milliers, centaines, dizaines, unités, puis 円.
function PriceSection() {
  const [price, setPrice] = useState(3800);
  const [draft, setDraft] = useState("3800");
  const [blocks, setBlocks] = useState<NumberBlock[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .readNumber(price)
      .then((b) => {
        setBlocks(b);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [price]);

  function choose(n: number) {
    setPrice(n);
    setDraft(String(n));
  }

  return (
    <section aria-labelledby="prices-title" className="flex flex-col gap-3.5 border-t border-line-soft pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="prices-title" className="text-[17px] font-semibold">
          Les grands nombres, par les prix
        </h3>
        <p className="text-[13px] text-muted">
          <UiText text="On lit par blocs : 万 (10 000), puis 千, 百, 十, unités." />
        </p>
      </div>
      <div role="group" aria-label="Choisir un prix" className="flex flex-wrap items-center gap-2">
        {PRICES.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === price}
            onClick={() => choose(p)}
            className={`min-h-10 rounded-[2px] border px-3.5 text-sm font-medium ${
              p === price ? "border-ink bg-ink text-night" : "border-field hover:bg-raised"
            }`}
          >
            {p.toLocaleString("fr-FR")} <UiText text="円" />
          </button>
        ))}
        <label className="inline-flex items-center gap-2 text-sm text-muted">
          ou
          <input
            type="number"
            min={1}
            max={99999}
            inputMode="numeric"
            aria-label="Prix à lire, de 1 à 99 999"
            className="field min-h-10 w-28"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= 1 && n <= 99999) setPrice(n);
            }}
          />
          <UiText text="円" />
        </label>
      </div>
      {blocks !== null && (
        <div aria-live="polite" className="flex flex-wrap items-stretch gap-2">
          {blocks.map((b) => (
            <div
              key={b.value}
              className={`flex min-w-24 flex-col justify-center gap-1.5 rounded-[2px] border px-4 py-3 ${
                b.why ? "border-seal/70 bg-seal/15" : "border-transparent bg-line-soft"
              }`}
            >
              <span className="text-xs text-muted">{b.value}</span>
              <span className="font-jp text-2xl">{b.kana}</span>
              {b.why && <span className="text-[11px] font-semibold text-danger">{b.why}</span>}
            </div>
          ))}
          <div className="flex min-w-16 flex-col justify-center gap-1.5 rounded-[2px] border border-dashed border-line px-4 py-3">
            <span className="text-xs text-muted">
              <UiText text="円" />
            </span>
            <span className="font-jp text-2xl">えん</span>
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

type Props = {
  onChallenge: () => void; // lance le défi de 60 s du module (D148 A)
};

export default function CountingTab({ onChallenge }: Props) {
  const [parts, setParts] = useState<RulePart[] | null>(null);
  const [selected, setSelected] = useState<RuleElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listRuleParts("numbers")
      .then(setParts)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (parts === null) {
    return (
      <div className="flex flex-col gap-6">
        {error && <p className="error">{error}</p>}
        <Loading label="Chargement des nombres" className="flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </Loading>
      </div>
    );
  }

  const counters = parts.filter((p) => p.counter !== null);
  const numbers = parts.filter((p) => p.counter === null);

  return (
    <div className="flex flex-col gap-6">
      <RulePartsBar title="Compter" parts={parts} setParts={setParts} onChallenge={onChallenge} />
      <CountersSection counters={counters} setParts={setParts} />
      <PriceSection />

      <p className="flex items-center gap-2 border-t border-line-soft pt-6 text-[13px] text-muted">
        <IrregularMark />
        Lecture irrégulière, à surveiller. Clique sur un nombre pour voir sa règle.
      </p>
      {numbers.map((part) => (
        <section key={part.id} aria-labelledby={`${part.id}-title`} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h3 id={`${part.id}-title`} className="text-[17px] font-semibold">
                <UiText text={part.name} />
              </h3>
              <PartSwitch part={part} setParts={setParts} />
            </span>
            <p className="text-[13px] text-muted">{part.summary}</p>
          </div>
          {/* 160 px : きゅうじゅうきゅう (99) tient sur une ligne. */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2">
            {part.elements.map((e) => {
              const on = selected?.key === e.key;
              return (
                <button
                  key={e.key}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${e.prompt} : ${e.kana}`}
                  onClick={() => setSelected(on ? null : e)}
                  className={`relative flex flex-col items-start gap-1 rounded-[2px] border-2 px-3 py-2.5 text-left ${
                    on
                      ? "border-copper bg-raised"
                      : e.irregular
                        ? "border-seal/60 bg-seal/15 hover:bg-raised"
                        : "border-transparent bg-line-soft hover:bg-raised"
                  }`}
                >
                  <span className="text-[13px] font-semibold">{e.prompt}</span>
                  <span className="font-jp text-lg">
                    <JpText text={e.written} />
                  </span>
                  <span className={`whitespace-nowrap font-jp text-sm ${e.irregular ? "font-bold text-copper" : ""}`}>
                    {e.kana}
                  </span>
                  <RecentDots answers={part.recent[e.key]} />
                  {e.irregular && <IrregularMark className="absolute right-1.5 top-1.5" />}
                </button>
              );
            })}
          </div>
          {selected !== null && part.elements.some((e) => e.key === selected.key) && (
            <div aria-live="polite" className="flex flex-wrap items-center gap-4 rounded-[3px] border border-line bg-sheet px-5 py-4">
              <span className="font-jp text-3xl">
                <JpText text={selected.written} />
              </span>
              <span className="font-jp text-2xl">{selected.kana}</span>
              {selected.irregular && <Seal kanji="例" size={28} label="Lecture irrégulière" />}
              <p className="min-w-0 flex-[1_1_260px] break-keep text-sm leading-relaxed text-muted">
                {selected.rule ?? part.summary}
              </p>
            </div>
          )}
        </section>
      ))}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

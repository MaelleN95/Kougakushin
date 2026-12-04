// Onglet "Mots-outils" du carnet de règles : こそあど (une scène où l'on choisit où est la
// chose, et le tableau des trois lignes), puis les mots pour poser une question, chacun avec
// un exemple dont la traduction s'affiche au clic. Contenu : catalogue Rust (list_rule_parts).

import { useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import type { RulePart } from "../types";
import MarkedReading from "./MarkedReading";
import RecentDots from "./RecentDots";
import RulePartsBar from "./RulePartsBar";
import { Loading, Skeleton } from "./Skeleton";

// Les quatre zones de こそあど, dans l'ordre des éléments (valeurs 0 à 3).
// x, y : position de la chose dans la scène (わたし à gauche, あなた à droite).
const ZONES = [
  { kana: "こ", label: "Près de moi", x: 98, y: 62, caption: "la chose est près de moi." },
  { kana: "そ", label: "Près de toi", x: 322, y: 62, caption: "la chose est près de toi." },
  { kana: "あ", label: "Loin des deux", x: 395, y: 28, caption: "la chose est loin de nous deux." },
  { kana: "ど", label: "Laquelle ?", x: 210, y: 190, caption: "je demande laquelle." },
];

// Libellés des lignes du tableau, par partie.
const ROW_LABELS: Record<string, string> = {
  "kosoado.thing": "Une chose",
  "kosoado.place": "Un lieu",
  "kosoado.noun": "+ nom",
};

function KosoadoSection({ rows }: { rows: RulePart[] }) {
  const [zone, setZone] = useState(1);
  const z = ZONES[zone];
  const thing = rows.find((r) => r.id === "kosoado.thing")?.elements[zone];
  const word = thing?.kana ?? "";
  // Étiquette sous la chose quand elle est trop haut dans la scène.
  const labelY = z.y - 16 < 12 ? z.y + 28 : z.y - 16;

  return (
    <section aria-labelledby="kosoado-title" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="kosoado-title" className="text-[17px] font-semibold">
          こそあど : montrer du doigt
        </h3>
        <p className="text-[13px] text-muted">
          Le premier son dit où est la chose, par rapport à toi et à l'autre.
        </p>
      </div>
      <div role="group" aria-label="Où est la chose ?" className="flex flex-wrap gap-2">
        {ZONES.map((option, i) => (
          <button
            key={option.kana}
            type="button"
            aria-pressed={i === zone}
            onClick={() => setZone(i)}
            className={`inline-flex min-h-11 items-center gap-2.5 rounded-[2px] border-2 px-4 text-sm font-medium max-sm:flex-[1_1_40%] ${
              i === zone ? "border-copper bg-raised" : "border-transparent bg-line-soft hover:bg-raised"
            }`}
          >
            <span className="font-jp text-xl text-copper">{option.kana}</span>
            {option.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-stretch gap-5">
        <figure className="m-0 flex min-w-0 flex-[2_1_340px] flex-col gap-2 rounded-[3px] border border-line bg-raised p-4">
          <svg viewBox="0 0 420 210" width="100%" role="img" aria-label={`${word} : ${z.caption}`}>
            <circle cx="120" cy="115" r="78" strokeDasharray="4 4" className={`stroke-line ${zone === 0 ? "fill-copper/20" : "fill-line-soft"}`} />
            <circle cx="300" cy="115" r="78" strokeDasharray="4 4" className={`stroke-line ${zone === 1 ? "fill-copper/20" : "fill-line-soft"}`} />
            <circle cx="120" cy="115" r="22" className="fill-line" />
            <text x="120" y="121" textAnchor="middle" fontSize="15" className="fill-ink font-jp">
              わたし
            </text>
            <circle cx="300" cy="115" r="22" className="fill-line" />
            <text x="300" y="121" textAnchor="middle" fontSize="15" className="fill-ink font-jp">
              あなた
            </text>
            <circle cx={z.x} cy={z.y} r="11" className="fill-copper" />
            <text x={z.x} y={labelY} textAnchor="middle" fontSize="14" className="fill-ink font-jp">
              {zone === 3 ? `${word} ?` : word}
            </text>
          </svg>
          <figcaption className="text-center text-[13px] text-muted">
            <span className="font-jp text-ink">{word}</span> : {z.caption}
          </figcaption>
        </figure>

        <div className="min-w-0 flex-[3_1_400px] overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className="px-2.5 py-2 text-left text-xs font-semibold text-muted">
                  Pour désigner
                </th>
                {ZONES.map((option, i) => (
                  <th
                    key={option.kana}
                    scope="col"
                    className={`px-2.5 py-2 text-left font-jp text-base ${i === zone ? "text-copper" : "text-muted"}`}
                  >
                    {option.kana}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className={`border-t border-dashed border-line ${row.seen ? "" : "opacity-65"}`}>
                  <th scope="row" className="px-2.5 py-3 text-left font-medium text-muted">
                    {ROW_LABELS[row.id] ?? row.name}
                  </th>
                  {row.elements.map((e, i) => (
                    <td
                      key={e.key}
                      title={e.prompt}
                      className={`px-2.5 py-3 font-jp text-lg ${i === zone ? "bg-copper/15 font-bold" : ""}`}
                    >
                      <MarkedReading text={e.marked ?? e.kana} />
                      <RecentDots answers={row.recent[e.key]} className="ml-2 align-middle" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mx-2.5 mt-3 text-[13px] leading-normal text-muted">
            この, その, あの, どの ne s'emploient jamais seuls : toujours suivis d'un nom (この
            ほん). Pour un lieu, あそこ prend un そ en plus.
          </p>
        </div>
      </div>
    </section>
  );
}

// Mots interrogatifs : une carte par mot ; un clic affiche la traduction de l'exemple.
function QuestionsSection({ questions }: { questions: RulePart[] }) {
  const [open, setOpen] = useState<string[]>([]);

  return (
    <section aria-labelledby="questions-title" className="flex flex-col gap-3.5 border-t border-line-soft pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="questions-title" className="text-[17px] font-semibold">
          Les mots pour poser une question
        </h3>
        <p className="text-[13px] text-muted">
          Clique sur une carte pour voir la traduction de l'exemple. どこ est avec こそあど.
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-2.5">
        {questions.map((q) => {
          const e = q.elements[0];
          if (e === undefined) return null;
          const on = open.includes(q.id);
          return (
            <button
              key={q.id}
              type="button"
              aria-expanded={on}
              onClick={() => setOpen((o) => (on ? o.filter((id) => id !== q.id) : [...o, q.id]))}
              className={`flex flex-col items-start gap-1.5 rounded-[2px] border px-4.5 py-4 text-left ${
                on ? "border-copper/55 bg-line-soft" : "border-line bg-raised hover:bg-line-soft"
              } ${q.seen ? "" : "opacity-65"}`}
            >
              <span className="flex w-full items-baseline justify-between gap-2">
                <span className="font-jp text-2xl">{e.kana}</span>
                <span className="text-[11px] text-muted">
                  {q.lessons.join(" · ")}
                  {!q.seen && " · pas encore vu"}
                </span>
              </span>
              <span className="flex w-full items-center justify-between gap-2 text-sm font-semibold">
                {e.prompt}
                <RecentDots answers={q.recent[e.key]} />
              </span>
              {e.example_jp && <span className="font-jp text-[15px] text-muted">{e.example_jp}</span>}
              {on && e.example_fr && <span className="text-[13px] text-ok">{e.example_fr}</span>}
              {e.rule && <span className="text-xs text-copper">{e.rule}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

type Props = {
  onChallenge: () => void; // lance le défi de 60 s du module (D148 A)
};

export default function ToolsTab({ onChallenge }: Props) {
  const [parts, setParts] = useState<RulePart[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listRuleParts("tools")
      .then(setParts)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (parts === null) {
    return (
      <div className="flex flex-col gap-6">
        {error && <p className="error">{error}</p>}
        <Loading label="Chargement des mots-outils" className="flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-72" />
        </Loading>
      </div>
    );
  }

  const kosoado = parts.filter((p) => p.id.startsWith("kosoado."));
  const questions = parts.filter((p) => p.id.startsWith("questions."));

  return (
    <div className="flex flex-col gap-6">
      <RulePartsBar
        title="Mots-outils"
        onChallenge={onChallenge}
        parts={parts}
        onChange={setParts}
        groups={[
          { label: "こそあど", ids: kosoado.map((p) => p.id) },
          { label: "Mots interrogatifs", ids: questions.map((p) => p.id) },
        ]}
      />
      <KosoadoSection rows={kosoado} />
      <QuestionsSection questions={questions} />
      {error && <p className="error">{error}</p>}
    </div>
  );
}

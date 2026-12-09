// Onglet "Adjectifs" du carnet de règles (D135 A, D144 B) : un interrupteur par type
// (adjectifs en い, en な, nom + です), le tableau des formes sur un exemple, les pièges, puis
// mes adjectifs avec leurs 4 formes polies (calculées par Rust, corrections comprises).
// Cocher un type d'adjectif donne 4 cartes à chacun de ses adjectifs (D142 A).

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { api, errorMessage } from "../api";
import { ADJECTIVE_FORMS } from "../adjectiveForms";
import type { AdjectiveForm, AdjectiveForms, RulePart } from "../types";
import MarkedReading from "./MarkedReading";
import RulePartsBar, { PartSwitch } from "./RulePartsBar";
import { Loading, Skeleton } from "./Skeleton";
import JpText from "./JpText";

const FORM_ORDER: AdjectiveForm[] = ["adj_present", "adj_negative", "adj_past", "adj_past_negative"];

// Tableau d'exemple : une colonne par type, la fin qui change entre crochets. Ligne polie
// (avec cartes) puis familière (montrée seulement, D142 A).
const EXAMPLES: { part: string; title: string; polite: string[]; familiar: string[] }[] = [
  {
    part: "adjectives.i",
    title: "たかい (cher)",
    polite: ["たか[い]です", "たか[くない]です", "たか[かった]です", "たか[くなかった]です"],
    familiar: ["たか[い]", "たか[くない]", "たか[かった]", "たか[くなかった]"],
  },
  {
    part: "adjectives.na",
    title: "しずか (calme)",
    polite: ["しずか[です]", "しずか[じゃないです]", "しずか[でした]", "しずか[じゃなかったです]"],
    familiar: ["しずか[だ]", "しずか[じゃない]", "しずか[だった]", "しずか[じゃなかった]"],
  },
  {
    part: "adjectives.noun",
    title: "がくせい (étudiant)",
    polite: ["がくせい[です]", "がくせい[じゃないです]", "がくせい[でした]", "がくせい[じゃなかったです]"],
    familiar: ["がくせい[だ]", "がくせい[じゃない]", "がくせい[だった]", "がくせい[じゃなかった]"],
  },
];

const PITFALLS = [
  { word: "いい", text: "いい devient よ dès qu'il change : よくないです, よかったです, よくなかったです." },
  { word: "きれい", text: "Finit par い, mais c'est un adjectif en な : きれいじゃないです (jamais きれくない)." },
  { word: "ゆうめい", text: "Même piège : ゆうめいでした, pas ゆうめかった." },
  { word: "しずかな", text: "Le な ne sert que devant un nom (しずかな へや) ; devant です, il disparaît." },
];

function FormsTable({
  parts,
  setParts,
}: {
  parts: RulePart[];
  setParts: Dispatch<SetStateAction<RulePart[] | null>>;
}) {
  return (
    <section aria-labelledby="adj-table-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="adj-table-title" className="text-[17px] font-semibold">
          Les quatre formes
        </h3>
        <p className="text-[13px] text-muted">
          Les formes polies ont leurs cartes ; les familières sont là pour les reconnaître.
        </p>
      </div>
      {/* break-keep : une forme ne se coupe jamais au milieu. Pour que les trois cartes tiennent
          côte à côte, la forme familière est sous la forme polie (2 colonnes, pas 3). */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3">
        {EXAMPLES.map((example) => {
          const part = parts.find((p) => p.id === example.part);
          return (
            <div
              key={example.part}
              className={`flex flex-col gap-3 rounded-[3px] border border-line bg-sheet p-4 ${part?.seen ? "" : "opacity-75"}`}
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-[15px] font-semibold">{part?.name}</span>
                {/* Interrupteur du type, dans sa carte (D151 A). */}
                {part && (
                  <span className="mt-1.5">
                    <PartSwitch part={part} setParts={setParts} />
                  </span>
                )}
                <span className="font-jp text-sm text-muted">
                  <JpText text={example.title} />
                </span>
              </div>
              <table className="w-full border-collapse break-keep text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th scope="col" className="py-1 pr-2 font-medium">
                      Forme
                    </th>
                    <th scope="col" className="py-1 font-medium">
                      Poli <span className="font-normal">/ familier</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {FORM_ORDER.map((form, i) => (
                    <tr key={form} className="border-t border-dashed border-line">
                      <th scope="row" className="py-2 pr-2 text-left text-xs font-medium text-muted">
                        {ADJECTIVE_FORMS[form].name.replace(" poli", "")}
                      </th>
                      <td className="py-2 font-jp">
                        <span className="block text-[15px]">
                          <MarkedReading text={example.polite[i]} />
                        </span>
                        <span className="block text-[13px] text-muted">
                          <MarkedReading text={example.familiar[i]} />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {part && <p className="text-xs leading-normal text-muted">{part.summary}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Pitfalls() {
  return (
    <section aria-labelledby="adj-pitfalls-title" className="flex flex-col gap-3">
      <h3 id="adj-pitfalls-title" className="text-[17px] font-semibold">
        Pièges
      </h3>
      {/* 4 pièges : 2 colonnes, jamais 3 + 1 seul en bas. */}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {PITFALLS.map((p) => (
          <li key={p.word} className="flex gap-3 rounded-[2px] border border-seal/50 bg-seal/10 px-4 py-3">
            <span className="shrink-0 whitespace-nowrap font-jp text-lg">
              <JpText text={p.word} />
            </span>
            <span className="break-keep text-[13px] leading-normal text-muted">{p.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Mes adjectifs : une ligne par mot, ses 4 formes polies.
function MyAdjectives({ adjectives, parts }: { adjectives: AdjectiveForms[]; parts: RulePart[] }) {
  const seenOf = (type: AdjectiveForms["adjective_type"]) =>
    parts.find((p) => p.id === (type === "i_adjective" ? "adjectives.i" : "adjectives.na"))?.seen ?? false;
  return (
    <section aria-labelledby="my-adj-title" className="flex flex-col gap-3 border-t border-line-soft pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="my-adj-title" className="text-[17px] font-semibold">
          Mes adjectifs ({adjectives.length})
        </h3>
        <p className="text-[13px] text-muted">
          Une négation corrigée à la main dans Éléments est reprise ici et dans les cartes.
        </p>
      </div>
      {adjectives.length === 0 ? (
        <p className="text-sm text-muted">Aucun adjectif activé dans ta base.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="px-2.5 py-2 font-medium">
                  Adjectif
                </th>
                {FORM_ORDER.map((form) => (
                  <th key={form} scope="col" className="px-2.5 py-2 font-medium">
                    {ADJECTIVE_FORMS[form].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {adjectives.map((a) => (
                <tr
                  key={a.item_id}
                  className={`border-t border-dashed border-line ${seenOf(a.adjective_type) ? "" : "text-muted"}`}
                >
                  <th scope="row" className="px-2.5 py-2.5 text-left font-normal">
                    <span className="flex flex-col">
                      <span className="font-jp text-[15px]">
                        {a.kana}
                        {a.kanji && (
                          <span className="ml-1.5 text-muted">
                            <JpText text={a.kanji} />
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-muted">
                        {a.meaning} · {a.adjective_type === "i_adjective" ? "en い" : "en な"}
                      </span>
                    </span>
                  </th>
                  {a.forms.length === 0 ? (
                    <td colSpan={4} className="px-2.5 py-2.5 text-xs text-warn">
                      Ne finit pas par い : vérifie son type, ou saisis sa négation dans Éléments.
                    </td>
                  ) : (
                    FORM_ORDER.map((form) => (
                      <td key={form} className="px-2.5 py-2.5 font-jp">
                        {a.forms.find((f) => f.form === form)?.kana}
                      </td>
                    ))
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

type Props = {
  onChallenge: () => void; // lance le défi de 60 s du module (D148 A)
};

export default function AdjectivesTab({ onChallenge }: Props) {
  const [parts, setParts] = useState<RulePart[] | null>(null);
  const [adjectives, setAdjectives] = useState<AdjectiveForms[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listRuleParts("adjectives")
      .then(setParts)
      .catch((e) => setError(errorMessage(e)));
    api
      .listAdjectiveForms()
      .then(setAdjectives)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (parts === null || adjectives === null) {
    return (
      <div className="flex flex-col gap-6">
        {error && <p className="error">{error}</p>}
        <Loading label="Chargement des adjectifs" className="flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-72" />
        </Loading>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <RulePartsBar
        title="Adjectifs"
        onChallenge={onChallenge}
        parts={parts}
        setParts={setParts}
        hint='Coche "vu en cours" sur chaque type vu en classe : chacun de tes adjectifs de ce type reçoit 4 cartes (ses formes polies), et le nom + です ses 4 fins.'
      />
      <FormsTable parts={parts} setParts={setParts} />
      <Pitfalls />
      <MyAdjectives adjectives={adjectives} parts={parts} />
      {error && <p className="error">{error}</p>}
    </div>
  );
}

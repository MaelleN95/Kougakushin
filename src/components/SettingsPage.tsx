// Écran des réglages (D128 A) : chaque changement est enregistré tout de suite, sans bouton
// "Enregistrer". Les réglages sont rangés par rubriques ; Rust vérifie toujours les bornes.

import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { pageKanji } from "../pages";
import { applyTheme } from "../theme";
import type { OllamaStatus, Settings, Theme } from "../types";
import BackupSection from "./BackupSection";
import PageHeader from "./PageHeader";
import SettingRow, { SettingSection } from "./SettingRow";
import { Loading, Skeleton } from "./Skeleton";
import Stepper from "./Stepper";
import Switch from "./Switch";
import Select from "./Select";

// Choix proposés pour le thème (D82), avec une pastille de la couleur du fond.
const THEMES: { id: Theme; label: string; swatch: string }[] = [
  { id: "dark", label: "Sombre", swatch: "bg-[#19172e]" },
  { id: "light", label: "Clair", swatch: "bg-[#f0e5dc]" },
  { id: "system", label: "Comme Windows", swatch: "bg-[linear-gradient(90deg,#19172e_50%,#f0e5dc_50%)]" },
];

// État de l'enregistrement, affiché dans l'en-tête.
type SaveState = "idle" | "saving" | "saved";

export default function SettingsPage() {
  // null tant que les réglages ne sont pas chargés.
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  // Enregistrements mis en file : chacun attend le précédent, pour qu'un clic rapide sur "+"
  // ne puisse pas être écrasé par un enregistrement plus ancien arrivé en retard.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);

  // Test de connexion : null = pas encore testé ; ollamaError = Ollama injoignable.
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const [ollamaError, setOllamaError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  async function testOllama() {
    setTesting(true);
    try {
      setOllama(await api.checkOllama());
      setOllamaError(null);
    } catch (e) {
      setOllama(null);
      setOllamaError(errorMessage(e));
    } finally {
      setTesting(false);
    }
  }

  function reload() {
    api.getSettings().then(setSettings).catch((e) => setError(errorMessage(e)));
  }

  useEffect(() => {
    reload();
    testOllama(); // état d'Ollama et liste des modèles dès l'ouverture
  }, []);

  // Applique un changement à l'écran tout de suite, puis l'enregistre.
  function change(patch: Partial<Settings>) {
    if (settings === null) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    if (patch.theme) applyTheme(patch.theme);
    setSaveState("saving");
    setError(null);
    pending.current += 1;
    queue.current = queue.current
      .then(() => api.updateSettings(next))
      .then(() => {
        if (pending.current === 1) setSaveState("saved");
        // Le modèle choisi a pu changer : on revérifie qu'il est installé.
        if (patch.ollama_model || patch.translation_model) testOllama();
      })
      .catch((e) => {
        // Refusé par Rust (ex. hors bornes) : on réaffiche ce qui est réellement enregistré.
        setSaveState("idle");
        setError(errorMessage(e));
        reload();
      })
      .finally(() => {
        pending.current -= 1;
      });
  }

  const header = (
    <PageHeader
      kanji={pageKanji("settings")}
      title="Réglages"
      subtitle="Chaque changement est enregistré tout de suite."
      actions={
        <p role="status" className="flex items-center gap-2 text-[13px] text-muted">
          {saveState === "saving" && "Enregistrement…"}
          {saveState === "saved" && (
            <>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-ok">
                <polyline points="2,7.5 5.5,11 12,3.5" />
              </svg>
              Enregistré
            </>
          )}
        </p>
      }
    />
  );

  if (settings === null) {
    return (
      <section className="flex flex-col gap-7">
        {header}
        {error ? (
          <p className="error">{error}</p>
        ) : (
          // Forme des rubriques : un titre puis des lignes (libellé à gauche, commande à droite).
          <Loading label="Chargement des réglages" className="flex max-w-[820px] flex-col gap-4">
            <Skeleton className="h-3.5 w-28" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center justify-between gap-6 border-t border-line-soft py-4">
                <Skeleton className="h-4 w-60 max-w-[60%]" />
                <Skeleton className="h-9 w-32" />
              </div>
            ))}
          </Loading>
        )}
      </section>
    );
  }

  // Modèles proposés : ceux d'Ollama, plus le modèle enregistré s'il n'est pas installé.
  const models = ollama?.models ?? [];
  const withCurrent = (current: string) => (models.includes(current) ? models : [current, ...models]);
  const modelSelect = (id: string, value: string, key: "ollama_model" | "translation_model") => (
    <Select id={id} className="field min-h-[42px] min-w-0 flex-[1_1_240px] sm:max-w-80" value={value} onChange={(e) => change({ [key]: e.target.value })}>
      {withCurrent(value).map((model) => (
        <option key={model} value={model}>
          {model}
          {ollama && !models.includes(model) && " (non installé)"}
        </option>
      ))}
    </Select>
  );

  const ollamaText = testing
    ? "Test en cours…"
    : ollama
      ? [
          `${ollama.models.length} modèle${ollama.models.length > 1 ? "s" : ""} installé${ollama.models.length > 1 ? "s" : ""}`,
          !ollama.configured_model_installed && "le modèle principal n'est pas installé",
          !ollama.translation_model_installed && "le traducteur n'est pas installé",
        ]
          .filter(Boolean)
          .join(" · ")
      : (ollamaError ?? "");

  return (
    <section className="flex flex-col gap-7">
      {header}
      {error && <p className="error">{error}</p>}

      <div className="flex w-full max-w-[820px] flex-col gap-8">
        <SettingSection title="Apparence">
          <SettingRow label="Thème" help={`"Comme Windows" suit le mode clair ou sombre du système.`}>
            <div role="group" aria-label="Thème" className="flex min-w-0 flex-auto rounded-[2px] border border-field sm:flex-none">
              {THEMES.map((t) => {
                const on = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => change({ theme: t.id })}
                    className={`inline-flex min-h-[42px] min-w-0 flex-auto items-center justify-center gap-2 px-4 text-center text-sm font-medium max-sm:flex-1 max-sm:px-2 ${
                      on ? "bg-ink text-night" : "text-muted hover:bg-raised hover:text-ink"
                    }`}
                  >
                    <span aria-hidden="true" className={`h-3.5 w-3.5 flex-none border border-line ${t.swatch}`} />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </SettingRow>
        </SettingSection>

        <SettingSection title="Révisions">
          <SettingRow
            label="Nouvelles cartes par jour"
            help={`De 0 à 100, mots et kanji ensemble. Chaque nouvelle carte revient les jours suivants : trop de nouvelles cartes fait vite grossir les révisions. Le bouton "de plus" en fin de session dépasse ponctuellement cette limite.`}
          >
            <Stepper
              label="Nouvelles cartes par jour"
              value={settings.new_cards_per_day}
              min={0}
              max={100}
              onChange={(n) => change({ new_cards_per_day: n })}
            />
          </SettingRow>
          <SettingRow compact label="Furigana au-dessus des kanji" help="Dans Réviser et sur tous les kanji de l'interface (titres, sceaux, grades) ; la touche F les affiche ou les masque à la volée dans Réviser.">
            <Switch label="Furigana au-dessus des kanji" checked={settings.show_furigana} onChange={(v) => change({ show_furigana: v })} />
          </SettingRow>
          <SettingRow compact label="Romaji" help="Sous les réponses et dans la liste des éléments ; touche R dans Réviser.">
            <Switch label="Romaji" checked={settings.show_romaji} onChange={(v) => change({ show_romaji: v })} />
          </SettingRow>
          <SettingRow compact label="Sens des kanji au survol" help="Lecture et sens au passage de la souris : kanji de l'interface, mots de ta base, carnet de règles, avec le romaji s'il est activé. Jamais sur une question en cours (recto d'une carte, phrase à traduire, défi).">
            <Switch label="Sens des kanji au survol" checked={settings.kanji_hints} onChange={(v) => change({ kanji_hints: v })} />
          </SettingRow>
        </SettingSection>

        <SettingSection title="Traduction et conversation">
          <SettingRow label="Phrases par série de traduction" help="De 3 à 20. Aussi modifiable au lancement d'une série.">
            <Stepper
              label="Phrases par série de traduction"
              value={settings.translation_series_length}
              min={3}
              max={20}
              onChange={(n) => change({ translation_series_length: n })}
            />
          </SettingRow>
          <SettingRow
            compact
            label="Phrases de l'IA sans espaces"
            help="Comme dans un vrai texte japonais (わたしはがくせいです). L'IA écrit avec des espaces pour vérifier ses phrases : seul l'affichage change."
          >
            <Switch label="Phrases de l'IA sans espaces" checked={settings.compact_japanese} onChange={(v) => change({ compact_japanese: v })} />
          </SettingRow>
        </SettingSection>

        <SettingSection title="Intelligence artificielle (Ollama)">
          <SettingRow
            label={
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${testing ? "bg-muted" : ollama ? "bg-ok" : "bg-danger"}`}
                />
                {testing ? "Ollama : test…" : ollama ? `Ollama ${ollama.version} répond` : "Ollama ne répond pas"}
              </span>
            }
            help={ollamaText}
          >
            <button type="button" className="btn min-h-[42px] px-4 max-sm:flex-auto" disabled={testing} onClick={testOllama}>
              Tester la connexion
            </button>
          </SettingRow>
          <SettingRow htmlFor="model-main" label="Modèle principal" help="Phrases à traduire, corrections, conversation, bilans.">
            {modelSelect("model-main", settings.ollama_model, "ollama_model")}
          </SettingRow>
          <SettingRow
            htmlFor="model-translator"
            label="Traducteur (japonais vers français)"
            help="Traduit les phrases des exercices et les messages de la conversation. Il tourne sur le processeur, pour laisser la carte graphique au modèle principal."
          >
            {modelSelect("model-translator", settings.translation_model, "translation_model")}
          </SettingRow>
        </SettingSection>

        <BackupSection onImported={reload} />
      </div>
    </section>
  );
}

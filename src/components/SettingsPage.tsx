// Écran des réglages : nouvelles cartes par jour, romaji, modèle d'IA et test de connexion à Ollama.

import { FormEvent, useEffect, useState } from "react";
import { api, errorMessage } from "../api";
import { applyTheme } from "../theme";
import type { OllamaStatus, Settings, Theme } from "../types";

// Choix proposés pour le thème (D82).
const THEMES: { id: Theme; label: string }[] = [
  { id: "dark", label: "Sombre" },
  { id: "light", label: "Clair" },
  { id: "system", label: "Comme Windows" },
];
import BackupSection from "./BackupSection";
import PageHeader from "./PageHeader";
import { Loading, Skeleton } from "./Skeleton";
import { pageKanji } from "../pages";

export default function SettingsPage() {
  // null tant que les réglages ne sont pas chargés.
  const [settings, setSettings] = useState<Settings | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    api.getSettings().then(setSettings).catch((e) => setError(errorMessage(e)));
    testOllama(); // remplit la liste des modèles dès l'ouverture
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (settings === null) return;
    try {
      const saved = await api.updateSettings(settings);
      setSettings(saved);
      applyTheme(saved.theme);
      setError(null);
      setMessage("Réglages enregistrés.");
      testOllama(); // le modèle choisi a pu changer
    } catch (e) {
      setMessage(null);
      setError(errorMessage(e)); // ex. nombre hors bornes, refusé par Rust
    }
  }

  if (settings === null) {
    if (error) return <p className="error">{error}</p>;
    // Forme du formulaire : titre de section puis quelques champs (libellé + case).
    return (
      <section className="space-y-6">
        <PageHeader kanji={pageKanji("settings")} title="Réglages" />
        <Loading label="Chargement des réglages" className="card space-y-5">
          <Skeleton className="h-5 w-28" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3.5 w-52" />
              <Skeleton className="h-10 w-full max-w-md" />
            </div>
          ))}
        </Loading>
      </section>
    );
  }

  // Modèles proposés : ceux d'Ollama, plus le modèle enregistré s'il n'est pas installé.
  const models = ollama?.models ?? [];
  const withCurrent = (current: string) =>
    models.includes(current) ? models : [current, ...models];
  const modelOptions = withCurrent(settings.ollama_model);
  const translatorOptions = withCurrent(settings.translation_model);

  return (
    <section className="space-y-6">
      <PageHeader kanji={pageKanji("settings")} title="Réglages" />

      <form onSubmit={handleSubmit} className="card space-y-4">
        <h3 className="font-medium">Apparence</h3>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Thème</legend>
          <div className="flex flex-wrap gap-1 pt-1">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={settings.theme === t.id}
                className={settings.theme === t.id ? "btn-primary" : "btn"}
                onClick={() => setSettings({ ...settings, theme: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted">Appliqué à l'enregistrement des réglages.</p>
        </fieldset>

        <h3 className="border-t border-line pt-4 font-medium">Révisions</h3>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Nouvelles cartes par jour (0 à 100)</span>
          <input
            className="field w-32"
            type="number"
            min={0}
            max={100}
            value={settings.new_cards_per_day}
            onChange={(e) => setSettings({ ...settings, new_cards_per_day: Number(e.target.value) })}
          />
          <span className="block text-xs text-muted">
            Chaque nouvelle carte revient les jours suivants : trop de nouvelles cartes par jour
            fait vite grossir les révisions. Le bouton "de plus" en fin de session permet de
            dépasser cette limite ponctuellement.
          </span>
        </label>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={settings.show_romaji}
            onChange={(e) => setSettings({ ...settings, show_romaji: e.target.checked })}
          />
          <span className="text-sm">Afficher le romaji (réponses et liste des éléments)</span>
        </label>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={settings.show_furigana}
            onChange={(e) => setSettings({ ...settings, show_furigana: e.target.checked })}
          />
          <span className="text-sm">Afficher les furigana au-dessus des kanji (Réviser, touche F)</span>
        </label>

        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1"
            checked={settings.compact_japanese}
            onChange={(e) => setSettings({ ...settings, compact_japanese: e.target.checked })}
          />
          <span className="text-sm">
            Afficher les phrases de l'IA sans espaces (わたしはがくせいです)
            <span className="block text-muted">
              Le japonais s'écrit sans espaces. L'IA en met entre les mots pour faciliter la
              lecture tout en kana et pour vérifier ses phrases : seul l'affichage change.
            </span>
          </span>
        </label>

        <h3 className="border-t border-line pt-4 font-medium">Intelligence artificielle</h3>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Modèle Ollama</span>
          <select
            className="field w-auto"
            value={settings.ollama_model}
            onChange={(e) => setSettings({ ...settings, ollama_model: e.target.value })}
          >
            {modelOptions.map((model) => (
              <option key={model} value={model}>
                {model}
                {!models.includes(model) && " (non installé)"}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium">Traducteur (japonais vers français)</span>
          <select
            className="field w-auto"
            value={settings.translation_model}
            onChange={(e) => setSettings({ ...settings, translation_model: e.target.value })}
          >
            {translatorOptions.map((model) => (
              <option key={model} value={model}>
                {model}
                {!models.includes(model) && " (non installé)"}
              </option>
            ))}
          </select>
          <span className="block text-xs text-muted">
            Traduit les phrases des exercices et les messages de la conversation. Il tourne sur le
            processeur, pour laisser la carte graphique au modèle principal.
          </span>
        </label>

        <div className="space-y-1">
          <button type="button" className="btn" disabled={testing} onClick={testOllama}>
            Tester la connexion
          </button>
          {testing && (
            <Loading label="Test de la connexion en cours">
              <Skeleton className="h-3.5 w-80 max-w-full" />
            </Loading>
          )}
          {!testing && ollama && (
            <p className="text-sm text-muted">
              Ollama {ollama.version} répond, {ollama.models.length} modèle(s) installé(s).
              {!ollama.configured_model_installed &&
                " Le modèle enregistré n'est pas installé : choisis-en un autre ou télécharge-le."}
              {!ollama.translation_model_installed &&
                " Le traducteur enregistré n'est pas installé : choisis-en un autre ou télécharge-le."}
            </p>
          )}
          {ollamaError && <p className="error">{ollamaError}</p>}
        </div>

        <button type="submit" className="btn-primary">
          Enregistrer
        </button>
      </form>

      {message && <p className="text-sm text-muted">{message}</p>}
      {error && <p className="error">{error}</p>}

      <BackupSection
        onImported={() => api.getSettings().then(setSettings).catch((e) => setError(errorMessage(e)))}
      />
    </section>
  );
}

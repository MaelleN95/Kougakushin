// Section "Sauvegarde" des Réglages : export et import JSON de toutes les données.
// L'import remplace tout (D23) : il demande une confirmation en deux clics, et Rust garde une
// copie automatique de l'état d'avant.

import { useState } from "react";
import { api, errorMessage } from "../api";
import SettingRow, { SettingSection } from "./SettingRow";
import { plural } from "../utils";

type Props = {
  onImported: () => void; // pour recharger les réglages affichés
};

export default function BackupSection({ onImported }: Props) {
  const [busy, setBusy] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportData() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const path = await api.exportData();
      if (path !== null) setMessage(`Données exportées dans : ${path}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function importData() {
    if (!confirmImport) {
      setConfirmImport(true); // premier clic : on arme le bouton
      return;
    }
    setConfirmImport(false);
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const report = await api.importData();
      if (report !== null) {
        setMessage(
          `Import terminé : ${plural(report.books, "manuel", "manuels")}, ` +
            `${plural(report.topics, "topic", "topics")}, ` +
            `${plural(report.lessons, "leçon", "leçons")}, ` +
            `${plural(report.items, "élément", "éléments")}, ` +
            `${plural(report.cards, "carte", "cartes")}, ` +
            `${plural(report.review_logs, "révision", "révisions")}. ` +
            `Copie de tes anciennes données : ${report.safety_backup}`,
        );
        onImported();
      }
    } catch (e) {
      setError(errorMessage(e)); // fichier refusé : rien n'a été modifié
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingSection title="Sauvegarde">
      <SettingRow
        label="Exporter mes données"
        help="Un fichier avec tout : manuels, leçons, éléments, progression des cartes, historique, réglages. À garder ailleurs que sur ce PC."
      >
        <button type="button" className="btn min-h-[42px] px-4 max-sm:flex-auto" disabled={busy} onClick={exportData}>
          Exporter…
        </button>
      </SettingRow>
      <SettingRow
        label="Importer une sauvegarde"
        help="Remplace toutes les données actuelles. Une copie de l'état actuel est enregistrée automatiquement juste avant."
      >
        <button
          type="button"
          className={`min-h-[42px] px-4 max-sm:flex-auto ${confirmImport ? "rounded-[2px] bg-danger text-sm font-semibold text-night" : "btn-danger"}`}
          disabled={busy}
          onClick={importData}
          onBlur={() => setConfirmImport(false)} // clic ailleurs : on désarme
        >
          {confirmImport ? "Confirmer : tout remplacer ?" : "Importer…"}
        </button>
      </SettingRow>
      {message && <p className="break-all text-sm text-muted">{message}</p>}
      {error && <p className="error">{error}</p>}
    </SettingSection>
  );
}

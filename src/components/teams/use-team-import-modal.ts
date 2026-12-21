import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { importRoster } from "#vgclaw/lib/teams/showdown.ts";
import { useState } from "react";

export function useTeamImportModal(onImport: (roster: Roster) => void) {
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  function openImportModal() {
    setImportText("");
    setImportError(null);
    setImportModalOpen(true);
  }

  function closeImportModal() {
    setImportModalOpen(false);
    setImportText("");
    setImportError(null);
  }

  function handleImportTextChange(value: string) {
    setImportText(value);
    if (importError) {
      setImportError(null);
    }
  }

  function handleImportSubmit() {
    try {
      const nextRoster = importRoster(importText);
      onImport(nextRoster);
      closeImportModal();
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Unable to import team.");
    }
  }

  return {
    importModalOpen,
    openImportModal,
    closeImportModal,
    importText,
    importError,
    handleImportTextChange,
    handleImportSubmit,
  };
}

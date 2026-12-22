import { useTeamAdvisorPanel } from "#vgclaw/components/teams/use-team-advisor-panel.ts";
import { useTeamAutosave } from "#vgclaw/components/teams/use-team-save.ts";
import { useTeamExportModal } from "#vgclaw/components/teams/use-team-export-modal.ts";
import { useTeamImportModal } from "#vgclaw/components/teams/use-team-import-modal.ts";
import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { useMediaQuery } from "@mantine/hooks";
import { useState } from "react";

export function useTeamEditor(
  teamId: string,
  initialName: string,
  initialDescription: string,
  initialRoster: Roster,
  initialBattleFormat: BattleFormat,
) {
  const autosave = useTeamAutosave(
    teamId,
    initialName,
    initialDescription,
    initialRoster,
    initialBattleFormat,
  );
  const [teamNotesModalOpen, setTeamNotesModalOpen] = useState(false);
  const [chatDeleteModalOpen, setChatDeleteModalOpen] = useState(false);
  const [activeNotesSlotIndex, setActiveNotesSlotIndex] = useState<number | null>(null);

  const isMobile = useMediaQuery("(max-width: 1120px)", false);
  const isSmallViewport = useMediaQuery("(max-width: 600px)", false);

  const exportModal = useTeamExportModal(autosave.roster, autosave.isMountedRef);
  const importModal = useTeamImportModal((nextRoster) => {
    autosave.setRoster(nextRoster);
    setActiveNotesSlotIndex(null);
  });

  const effectiveActiveNotesSlotIndex =
    activeNotesSlotIndex !== null && autosave.roster[activeNotesSlotIndex] !== null
      ? activeNotesSlotIndex
      : null;

  const advisorPanel = useTeamAdvisorPanel({
    isMobile,
    importModalOpen: importModal.importModalOpen,
    exportModalOpen: exportModal.exportModalOpen,
    teamNotesModalOpen,
    chatDeleteModalOpen,
    activeNotesSlotIndex: effectiveActiveNotesSlotIndex,
  });

  function updateSlotAt(
    index: number,
    update: (slot: NonNullable<RosterSlot>) => NonNullable<RosterSlot>,
  ) {
    autosave.setRoster((current) => {
      const slot = current[index];
      if (!slot) {
        return current;
      }

      const next: Roster = [...current];
      next[index] = update(slot);
      return next;
    });
  }

  return {
    autosave,
    exportModal,
    importModal,
    advisorPanel,
    teamNotesModalOpen,
    setTeamNotesModalOpen,
    chatDeleteModalOpen,
    setChatDeleteModalOpen,
    activeNotesSlotIndex,
    setActiveNotesSlotIndex,
    effectiveActiveNotesSlotIndex,
    isMobile,
    isSmallViewport,
    updateSlotAt,
  };
}

import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { exportRoster } from "#vgclaw/lib/teams/showdown.ts";
import { useEffect, useRef, useState, type RefObject } from "react";

export function useTeamExportModal(roster: Roster, isMountedRef: RefObject<boolean>) {
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(
    () => () => {
      if (copyResetTimerRef.current !== null) {
        clearTimeout(copyResetTimerRef.current);
        copyResetTimerRef.current = null;
      }
    },
    [],
  );

  const populatedCount = roster.filter((slot) => slot !== null).length;
  const exportPreview = (() => {
    if (!exportModalOpen || populatedCount === 0) {
      return { text: "", error: null as string | null };
    }
    try {
      return { text: exportRoster(roster), error: null as string | null };
    } catch (error) {
      return {
        text: "",
        error: error instanceof Error ? error.message : "Unable to export team.",
      };
    }
  })();
  const exportText = exportPreview.text;
  const exportError = exportPreview.error;

  function openExportModal() {
    if (copyResetTimerRef.current !== null) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
    setCopyState("idle");
    setCopyError(null);
    setExportModalOpen(true);
  }

  function closeExportModal() {
    if (copyResetTimerRef.current !== null) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
    setCopyState("idle");
    setCopyError(null);
    setExportModalOpen(false);
  }

  async function handleCopyExport() {
    if (copyResetTimerRef.current !== null) {
      clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }

    if (!exportText) {
      return;
    }

    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      setCopyState("error");
      setCopyError("Clipboard access is unavailable. Select the text above and copy it manually.");
      exportTextareaRef.current?.focus();
      exportTextareaRef.current?.select();
      return;
    }

    try {
      await navigator.clipboard.writeText(exportText);
      if (!isMountedRef.current) {
        return;
      }
      setCopyState("copied");
      setCopyError(null);
      copyResetTimerRef.current = setTimeout(() => {
        copyResetTimerRef.current = null;
        if (isMountedRef.current) {
          setCopyState("idle");
        }
      }, 2000);
    } catch {
      if (!isMountedRef.current) {
        return;
      }
      setCopyState("error");
      setCopyError("Could not copy to clipboard. Select the text above and copy it manually.");
      exportTextareaRef.current?.focus();
      exportTextareaRef.current?.select();
    }
  }

  return {
    populatedCount,
    exportModalOpen,
    openExportModal,
    closeExportModal,
    exportText,
    exportError,
    copyState,
    copyError,
    exportTextareaRef,
    handleCopyExport,
  };
}

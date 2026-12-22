import { useEffect, useId, useRef, useState } from "react";

export function useTeamAdvisorPanel({
  isMobile,
  importModalOpen,
  exportModalOpen,
  teamNotesModalOpen,
  chatDeleteModalOpen,
  activeNotesSlotIndex,
}: Readonly<{
  isMobile: boolean;
  importModalOpen: boolean;
  exportModalOpen: boolean;
  teamNotesModalOpen: boolean;
  chatDeleteModalOpen: boolean;
  activeNotesSlotIndex: number | null;
}>) {
  const [advisorOpen, setAdvisorOpen] = useState(false);
  const advisorDialogId = useId();
  const advisorTitleId = useId();
  const advisorFabRef = useRef<HTMLButtonElement | null>(null);
  const advisorCloseRef = useRef<HTMLButtonElement | null>(null);
  const advisorFocusFrameRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (advisorFocusFrameRef.current !== null) {
        cancelAnimationFrame(advisorFocusFrameRef.current);
        advisorFocusFrameRef.current = null;
      }
    },
    [],
  );

  function openAdvisor() {
    if (advisorFocusFrameRef.current !== null) {
      cancelAnimationFrame(advisorFocusFrameRef.current);
    }
    setAdvisorOpen(true);
    advisorFocusFrameRef.current = requestAnimationFrame(() => {
      advisorFocusFrameRef.current = null;
      advisorCloseRef.current?.focus();
    });
  }

  function closeAdvisor() {
    if (advisorFocusFrameRef.current !== null) {
      cancelAnimationFrame(advisorFocusFrameRef.current);
      advisorFocusFrameRef.current = null;
    }
    setAdvisorOpen(false);
    advisorFabRef.current?.focus();
  }

  useEffect(() => {
    if (
      !isMobile ||
      !advisorOpen ||
      importModalOpen ||
      exportModalOpen ||
      teamNotesModalOpen ||
      chatDeleteModalOpen ||
      activeNotesSlotIndex !== null
    ) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (advisorFocusFrameRef.current !== null) {
          cancelAnimationFrame(advisorFocusFrameRef.current);
          advisorFocusFrameRef.current = null;
        }
        setAdvisorOpen(false);
        advisorFabRef.current?.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    isMobile,
    advisorOpen,
    importModalOpen,
    exportModalOpen,
    teamNotesModalOpen,
    chatDeleteModalOpen,
    activeNotesSlotIndex,
  ]);

  return {
    advisorOpen,
    advisorDialogId,
    advisorTitleId,
    advisorFabRef,
    advisorCloseRef,
    openAdvisor,
    closeAdvisor,
  };
}

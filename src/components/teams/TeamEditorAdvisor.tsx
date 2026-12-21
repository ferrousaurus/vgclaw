import classes from "#vgclaw/components/teams/TeamEditor.module.css";
import { Dialog } from "@mantine/core";
import type { ReactNode, RefObject } from "react";

export default function TeamEditorAdvisor({
  isMobile,
  isSmallViewport,
  advisorOpen,
  advisorDialogId,
  advisorTitleId,
  advisorFabRef,
  advisorCloseRef,
  advisorChat,
  onOpen,
  onClose,
}: Readonly<{
  isMobile: boolean;
  isSmallViewport: boolean;
  advisorOpen: boolean;
  advisorDialogId: string;
  advisorTitleId: string;
  advisorFabRef: RefObject<HTMLButtonElement | null>;
  advisorCloseRef: RefObject<HTMLButtonElement | null>;
  advisorChat: ReactNode;
  onOpen: () => void;
  onClose: () => void;
}>) {
  return (
    <>
      {!isMobile && (
        <aside className={`${classes.frame} ${classes.chatFrame}`} aria-label="Team AI Advisor">
          <header className={classes.topBar}>
            <h2 className={classes.topBarTitle}>
              <span className={classes.topBarEmblem} aria-hidden="true" />
              <span>AI ADVISOR</span>
            </h2>
          </header>

          {advisorChat}
        </aside>
      )}

      {isMobile && (
        <>
          <button
            ref={advisorFabRef}
            type="button"
            className={`${classes.advisorFab} ${advisorOpen ? classes.advisorFabOpen : ""}`}
            aria-expanded={advisorOpen}
            aria-controls={advisorDialogId}
            aria-label={advisorOpen ? "Close AI Advisor" : "Open AI Advisor"}
            onClick={() => (advisorOpen ? onClose() : onOpen())}
          >
            <span className={classes.topBarEmblem} aria-hidden="true" />
            <span>AI ADVISOR</span>
          </button>

          <Dialog
            id={advisorDialogId}
            opened={advisorOpen}
            keepMounted
            withCloseButton={false}
            zIndex={195}
            role="dialog"
            aria-modal="false"
            aria-labelledby={advisorTitleId}
            className={classes.advisorDialog}
            transitionProps={{ transition: "pop-bottom-right", duration: 160 }}
            position={
              isSmallViewport
                ? {
                    bottom: "calc(68px + env(safe-area-inset-bottom, 0px))",
                    right: "calc(12px + env(safe-area-inset-right, 0px))",
                  }
                : {
                    bottom: "calc(76px + env(safe-area-inset-bottom, 0px))",
                    right: "calc(16px + env(safe-area-inset-right, 0px))",
                  }
            }
          >
            <header className={classes.topBar}>
              <h2 id={advisorTitleId} className={classes.topBarTitle}>
                <span className={classes.topBarEmblem} aria-hidden="true" />
                <span>AI ADVISOR</span>
              </h2>
              <button
                ref={advisorCloseRef}
                type="button"
                className={classes.advisorCloseButton}
                aria-label="Close AI Advisor"
                onClick={onClose}
              >
                ×
              </button>
            </header>

            {advisorChat}
          </Dialog>
        </>
      )}
    </>
  );
}

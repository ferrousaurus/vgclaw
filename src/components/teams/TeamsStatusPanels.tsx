import common from "#vgclaw/styles/UiCommon.module.css";
import { Button } from "@mantine/core";

export function TeamsLoadErrorPanel({
  message,
  onRetry,
}: Readonly<{
  message: string;
  onRetry: () => void;
}>) {
  return (
    <div className={`${common.stage} ${common.stageCentered}`}>
      <div className={common.dialogueBox} role="alert">
        <span className={common.pokeballSocket} aria-hidden="true" />
        <h1 className={common.dialogueTitle}>TEAMS COULD NOT BE LOADED</h1>
        <p className={common.dialogueBody}>{message}</p>
        <Button type="button" onClick={onRetry}>
          Retry
        </Button>
      </div>
    </div>
  );
}

export function TeamsLoadingPanel() {
  return (
    <div className={`${common.stage} ${common.stageCentered}`}>
      <div className={common.dialogueBox} role="status">
        <span className={common.pokeballSocket} aria-hidden="true" />
        <h1 className={common.dialogueTitle}>LOADING TEAMS...</h1>
      </div>
    </div>
  );
}

export function TeamsLoginRequiredPanel() {
  return (
    <div className={`${common.stage} ${common.stageCentered}`}>
      <div className={common.dialogueBox}>
        <span className={common.pokeballSocket} aria-hidden="true" />
        <h1 className={common.dialogueTitle}>PLEASE LOG IN</h1>
        <p className={common.dialogueBody}>
          Sign in from the top bar to view and create your teams.
        </p>
      </div>
    </div>
  );
}

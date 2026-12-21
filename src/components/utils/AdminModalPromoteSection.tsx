import { Alert, Button, Stack, TextInput } from "@mantine/core";
import type { FormEvent } from "react";
import type { AdminFeedback } from "./admin-modal-actions.ts";
import classes from "./AdminModal.module.css";

type AdminModalPromoteSectionProps = {
  discordUsername: string;
  isPromoting: boolean;
  feedback: AdminFeedback;
  onDiscordUsernameChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export default function AdminModalPromoteSection({
  discordUsername,
  isPromoting,
  feedback,
  onDiscordUsernameChange,
  onSubmit,
}: Readonly<AdminModalPromoteSectionProps>) {
  return (
    <section className={classes.section} aria-labelledby="admin-promote-heading">
      <div className={classes.sectionHeader}>
        <h2 id="admin-promote-heading" className={classes.sectionTitle}>
          PROMOTE TO ADMIN
        </h2>
      </div>

      <form onSubmit={onSubmit} aria-busy={isPromoting}>
        <Stack gap="sm">
          <TextInput
            label="Discord username"
            placeholder="e.g. trainer_red"
            value={discordUsername}
            onChange={(event) => onDiscordUsernameChange(event.currentTarget.value)}
            disabled={isPromoting}
            autoComplete="off"
            description="Use their exact Discord username, not their server or display name. They must have signed in to VGClaw at least once."
          />

          <p className={classes.helpText}>
            Promoting a user grants admin access and also approves their account if it is still
            pending.
          </p>

          {feedback && (
            <Alert
              className={feedback.kind === "success" ? classes.successAlert : undefined}
              role={feedback.kind === "error" ? "alert" : "status"}
              aria-live={feedback.kind === "error" ? "assertive" : "polite"}
            >
              {feedback.message}
            </Alert>
          )}

          <Button
            type="submit"
            loading={isPromoting}
            disabled={isPromoting || discordUsername.trim().length === 0}
          >
            {isPromoting ? "PROMOTING..." : "PROMOTE TO ADMIN"}
          </Button>
        </Stack>
      </form>
    </section>
  );
}

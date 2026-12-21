import { centsToDollars, DEFAULT_CHAT_CAPS } from "#vgclaw/lib/chats/caps.ts";
import { Alert, Button, Stack, TextInput } from "@mantine/core";
import type { FormEvent } from "react";
import type { AdminCapsTarget, AdminFeedback } from "./admin-modal-actions.ts";
import classes from "./AdminModal.module.css";

type AdminModalChatCapsSectionProps = {
  capsLookupUsername: string;
  isLoadingCaps: boolean;
  isSavingCaps: boolean;
  feedback: AdminFeedback;
  capsTarget: AdminCapsTarget | null;
  capsRateInput: string;
  capsSpendInput: string;
  capsConcurrentInput: string;
  onCapsLookupUsernameChange: (value: string) => void;
  onCapsRateInputChange: (value: string) => void;
  onCapsSpendInputChange: (value: string) => void;
  onCapsConcurrentInputChange: (value: string) => void;
  onLoadCaps: (event: FormEvent<HTMLFormElement>) => void;
  onSaveCaps: (event: FormEvent<HTMLFormElement>) => void;
};

type CapsLookupFormProps = {
  capsLookupUsername: string;
  isLoadingCaps: boolean;
  isSavingCaps: boolean;
  onCapsLookupUsernameChange: (value: string) => void;
  onLoadCaps: (event: FormEvent<HTMLFormElement>) => void;
};

function CapsLookupForm({
  capsLookupUsername,
  isLoadingCaps,
  isSavingCaps,
  onCapsLookupUsernameChange,
  onLoadCaps,
}: Readonly<CapsLookupFormProps>) {
  return (
    <form onSubmit={onLoadCaps} aria-busy={isLoadingCaps}>
      <Stack gap="sm">
        <TextInput
          label="Discord username"
          placeholder="e.g. trainer_red"
          value={capsLookupUsername}
          onChange={(event) => onCapsLookupUsernameChange(event.currentTarget.value)}
          disabled={isLoadingCaps || isSavingCaps}
          autoComplete="off"
          description="Use their exact Discord username, not their server or display name. They must have signed in to VGClaw at least once."
        />

        <p className={classes.helpText}>
          Defaults for a user with no override: {DEFAULT_CHAT_CAPS.ratePerMinute} requests per
          minute, ${centsToDollars(DEFAULT_CHAT_CAPS.dailySpendCapCents)} per day, and{" "}
          {DEFAULT_CHAT_CAPS.maxConcurrentStreams} concurrent streams. Admins have the same caps as
          any user.
        </p>

        <Button
          type="submit"
          variant="default"
          loading={isLoadingCaps}
          disabled={isLoadingCaps || isSavingCaps || capsLookupUsername.trim().length === 0}
        >
          {isLoadingCaps ? "LOADING CAPS..." : "LOAD CAPS"}
        </Button>
      </Stack>
    </form>
  );
}

function CapsFeedbackAlert({ feedback }: Readonly<{ feedback: AdminFeedback }>) {
  if (feedback === null) {
    return null;
  }

  return (
    <Alert
      className={feedback.kind === "success" ? classes.successAlert : undefined}
      role={feedback.kind === "error" ? "alert" : "status"}
      aria-live={feedback.kind === "error" ? "assertive" : "polite"}
    >
      {feedback.message}
    </Alert>
  );
}

type CapsEditorFormProps = {
  capsTarget: AdminCapsTarget | null;
  isLoadingCaps: boolean;
  isSavingCaps: boolean;
  capsRateInput: string;
  capsSpendInput: string;
  capsConcurrentInput: string;
  onCapsRateInputChange: (value: string) => void;
  onCapsSpendInputChange: (value: string) => void;
  onCapsConcurrentInputChange: (value: string) => void;
  onSaveCaps: (event: FormEvent<HTMLFormElement>) => void;
};

function CapsEditorForm({
  capsTarget,
  isLoadingCaps,
  isSavingCaps,
  capsRateInput,
  capsSpendInput,
  capsConcurrentInput,
  onCapsRateInputChange,
  onCapsSpendInputChange,
  onCapsConcurrentInputChange,
  onSaveCaps,
}: Readonly<CapsEditorFormProps>) {
  if (capsTarget === null) {
    return null;
  }

  return (
    <form onSubmit={onSaveCaps} aria-busy={isSavingCaps}>
      <Stack gap="sm">
        <div className={classes.capsTarget}>
          <span className={classes.userName}>{capsTarget.label}</span>
          <span className={classes.userDiscord}>
            {capsTarget.isDefault ? "Using default caps (no override saved)" : "Using custom caps"}
          </span>
        </div>

        <div className={classes.capsFields}>
          <TextInput
            label="Requests per minute"
            type="number"
            min={1}
            step={1}
            value={capsRateInput}
            onChange={(event) => onCapsRateInputChange(event.currentTarget.value)}
            disabled={isSavingCaps || isLoadingCaps}
            autoComplete="off"
          />
          <TextInput
            label="Daily spend cap (USD)"
            inputMode="decimal"
            placeholder="5.00"
            value={capsSpendInput}
            onChange={(event) => onCapsSpendInputChange(event.currentTarget.value)}
            disabled={isSavingCaps || isLoadingCaps}
            autoComplete="off"
          />
          <TextInput
            label="Concurrent streams"
            type="number"
            min={1}
            step={1}
            value={capsConcurrentInput}
            onChange={(event) => onCapsConcurrentInputChange(event.currentTarget.value)}
            disabled={isSavingCaps || isLoadingCaps}
            autoComplete="off"
          />
        </div>

        <Button type="submit" loading={isSavingCaps} disabled={isSavingCaps || isLoadingCaps}>
          {isSavingCaps ? "SAVING..." : "SAVE CAPS"}
        </Button>
      </Stack>
    </form>
  );
}

export default function AdminModalChatCapsSection({
  capsLookupUsername,
  isLoadingCaps,
  isSavingCaps,
  feedback,
  capsTarget,
  capsRateInput,
  capsSpendInput,
  capsConcurrentInput,
  onCapsLookupUsernameChange,
  onCapsRateInputChange,
  onCapsSpendInputChange,
  onCapsConcurrentInputChange,
  onLoadCaps,
  onSaveCaps,
}: Readonly<AdminModalChatCapsSectionProps>) {
  return (
    <section className={classes.section} aria-labelledby="admin-chat-caps-heading">
      <div className={classes.sectionHeader}>
        <h2 id="admin-chat-caps-heading" className={classes.sectionTitle}>
          CHAT CAPS
        </h2>
      </div>

      <CapsLookupForm
        capsLookupUsername={capsLookupUsername}
        isLoadingCaps={isLoadingCaps}
        isSavingCaps={isSavingCaps}
        onCapsLookupUsernameChange={onCapsLookupUsernameChange}
        onLoadCaps={onLoadCaps}
      />

      <CapsFeedbackAlert feedback={feedback} />

      <CapsEditorForm
        capsTarget={capsTarget}
        isLoadingCaps={isLoadingCaps}
        isSavingCaps={isSavingCaps}
        capsRateInput={capsRateInput}
        capsSpendInput={capsSpendInput}
        capsConcurrentInput={capsConcurrentInput}
        onCapsRateInputChange={onCapsRateInputChange}
        onCapsSpendInputChange={onCapsSpendInputChange}
        onCapsConcurrentInputChange={onCapsConcurrentInputChange}
        onSaveCaps={onSaveCaps}
      />
    </section>
  );
}

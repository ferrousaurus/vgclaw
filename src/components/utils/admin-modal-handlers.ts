import type { Dispatch, FormEvent, SetStateAction } from "react";
import {
  parseCapsFormValues,
  type AdminCapsTarget,
  type AdminFeedback,
  type SaveCapsVariables,
} from "./admin-modal-actions.ts";

type MutationHandle<TVariables> = {
  isPending: boolean;
  mutate: (variables: TVariables) => void;
};

type AdminModalHandlersDeps = {
  onClose: () => void;
  isBusy: boolean;
  discordUsername: string;
  promoteFeedback: AdminFeedback;
  approveMutation: MutationHandle<{ userId: string; label: string }>;
  promoteMutation: MutationHandle<{ discordUsername: string }>;
  setApproveFeedback: Dispatch<SetStateAction<AdminFeedback>>;
  setPromoteFeedback: Dispatch<SetStateAction<AdminFeedback>>;
  setCapsFeedback: Dispatch<SetStateAction<AdminFeedback>>;
  setDiscordUsername: Dispatch<SetStateAction<string>>;
};

export function createAdminModalHandlers(deps: AdminModalHandlersDeps) {
  const {
    onClose,
    isBusy,
    discordUsername,
    promoteFeedback,
    approveMutation,
    promoteMutation,
    setApproveFeedback,
    setPromoteFeedback,
    setCapsFeedback,
    setDiscordUsername,
  } = deps;

  function handleClose() {
    if (isBusy) {
      return;
    }
    setApproveFeedback(null);
    setPromoteFeedback(null);
    setCapsFeedback(null);
    onClose();
  }

  function handleApprove(userId: string, label: string) {
    if (approveMutation.isPending) {
      return;
    }

    setApproveFeedback(null);
    approveMutation.mutate({ userId, label });
  }

  function handleDiscordUsernameChange(value: string) {
    setDiscordUsername(value);
    if (promoteFeedback) {
      setPromoteFeedback(null);
    }
  }

  function handlePromote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (promoteMutation.isPending) {
      return;
    }

    const trimmedUsername = discordUsername.trim();
    if (!trimmedUsername) {
      setPromoteFeedback({
        kind: "error",
        message: "Enter a Discord username before submitting.",
      });
      return;
    }

    setPromoteFeedback(null);
    promoteMutation.mutate({ discordUsername: trimmedUsername });
  }

  return { handleClose, handleApprove, handleDiscordUsernameChange, handlePromote };
}

type CapsHandlersDeps = {
  isLoadingCaps: boolean;
  isSavingCaps: boolean;
  capsLookupUsername: string;
  capsRateInput: string;
  capsSpendInput: string;
  capsConcurrentInput: string;
  capsTarget: AdminCapsTarget | null;
  capsFeedback: AdminFeedback;
  loadCapsMutation: MutationHandle<{ discordUsername: string }>;
  saveCapsMutation: MutationHandle<SaveCapsVariables>;
  setCapsLookupUsername: Dispatch<SetStateAction<string>>;
  setCapsRateInput: Dispatch<SetStateAction<string>>;
  setCapsSpendInput: Dispatch<SetStateAction<string>>;
  setCapsConcurrentInput: Dispatch<SetStateAction<string>>;
  setCapsFeedback: Dispatch<SetStateAction<AdminFeedback>>;
};

export function createCapsHandlers(deps: CapsHandlersDeps) {
  const {
    isLoadingCaps,
    isSavingCaps,
    capsLookupUsername,
    capsRateInput,
    capsSpendInput,
    capsConcurrentInput,
    capsTarget,
    capsFeedback,
    loadCapsMutation,
    saveCapsMutation,
    setCapsLookupUsername,
    setCapsRateInput,
    setCapsSpendInput,
    setCapsConcurrentInput,
    setCapsFeedback,
  } = deps;

  function clearCapsFeedback() {
    if (capsFeedback) {
      setCapsFeedback(null);
    }
  }

  function handleCapsLookupUsernameChange(value: string) {
    setCapsLookupUsername(value);
    clearCapsFeedback();
  }

  function handleCapsRateInputChange(value: string) {
    setCapsRateInput(value);
    clearCapsFeedback();
  }

  function handleCapsSpendInputChange(value: string) {
    setCapsSpendInput(value);
    clearCapsFeedback();
  }

  function handleCapsConcurrentInputChange(value: string) {
    setCapsConcurrentInput(value);
    clearCapsFeedback();
  }

  function handleLoadCaps(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoadingCaps) {
      return;
    }

    const trimmedUsername = capsLookupUsername.trim();
    if (!trimmedUsername) {
      setCapsFeedback({
        kind: "error",
        message: "Enter a Discord username before loading chat caps.",
      });
      return;
    }

    setCapsFeedback(null);
    loadCapsMutation.mutate({ discordUsername: trimmedUsername });
  }

  function handleSaveCaps(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSavingCaps || capsTarget === null) {
      return;
    }

    const parsed = parseCapsFormValues(capsRateInput, capsSpendInput, capsConcurrentInput);
    if (!parsed.ok) {
      setCapsFeedback({ kind: "error", message: parsed.message });
      return;
    }

    setCapsFeedback(null);
    saveCapsMutation.mutate({
      userId: capsTarget.id,
      label: capsTarget.label,
      ...parsed.values,
    });
  }

  return {
    handleCapsLookupUsernameChange,
    handleCapsRateInputChange,
    handleCapsSpendInputChange,
    handleCapsConcurrentInputChange,
    handleLoadCaps,
    handleSaveCaps,
  };
}

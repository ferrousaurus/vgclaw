import type { FormEvent } from "react";
import type { ChatModelStatus } from "#vgclaw/lib/db/schema.ts";
import type { AdminFeedback } from "./admin-modal-actions.ts";
import type {
  AddModelVariables,
  AdminGrantsTarget,
  GrantModelVariables,
  SetModelStatusVariables,
} from "./admin-model-actions.ts";

type MutationLike<TVariables> = {
  isPending: boolean;
  mutate: (variables: TVariables) => void;
};

type ModelPanelHandlersParams = {
  addOpenrouterId: string;
  addDisplayName: string;
  grantsTarget: AdminGrantsTarget | null;
  catalogFeedback: AdminFeedback;
  grantsFeedback: AdminFeedback;
  addModelMutation: MutationLike<AddModelVariables>;
  setModelStatusMutation: MutationLike<SetModelStatusVariables>;
  grantMutation: MutationLike<GrantModelVariables>;
  revokeMutation: MutationLike<GrantModelVariables>;
  setAddOpenrouterId: (value: string) => void;
  setAddDisplayName: (value: string) => void;
  setCatalogFeedback: (value: AdminFeedback) => void;
  setGrantsFeedback: (value: AdminFeedback) => void;
  setGrantsTarget: (value: AdminGrantsTarget | null) => void;
};

export function createModelPanelHandlers({
  addOpenrouterId,
  addDisplayName,
  grantsTarget,
  catalogFeedback,
  grantsFeedback,
  addModelMutation,
  setModelStatusMutation,
  grantMutation,
  revokeMutation,
  setAddOpenrouterId,
  setAddDisplayName,
  setCatalogFeedback,
  setGrantsFeedback,
  setGrantsTarget,
}: ModelPanelHandlersParams) {
  function handleOpenrouterIdChange(value: string) {
    setAddOpenrouterId(value);
    if (catalogFeedback !== null) {
      setCatalogFeedback(null);
    }
  }

  function handleDisplayNameChange(value: string) {
    setAddDisplayName(value);
    if (catalogFeedback !== null) {
      setCatalogFeedback(null);
    }
  }

  function handleAddModel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (addModelMutation.isPending) {
      return;
    }

    setCatalogFeedback(null);
    addModelMutation.mutate({ openrouterId: addOpenrouterId, displayName: addDisplayName });
  }

  function handleSetStatus(modelId: string, status: ChatModelStatus, label: string) {
    if (setModelStatusMutation.isPending) {
      return;
    }

    setCatalogFeedback(null);
    setModelStatusMutation.mutate({ modelId, status, label });
  }

  function handleSelectGrantUser(userId: string, label: string) {
    setGrantsTarget({ id: userId, label });
    if (grantsFeedback !== null) {
      setGrantsFeedback(null);
    }
  }

  function handleGrant(modelId: string, modelLabel: string) {
    if (grantsTarget === null || grantMutation.isPending || revokeMutation.isPending) {
      return;
    }

    setGrantsFeedback(null);
    grantMutation.mutate({
      userId: grantsTarget.id,
      userLabel: grantsTarget.label,
      modelId,
      modelLabel,
    });
  }

  function handleRevoke(modelId: string, modelLabel: string) {
    if (grantsTarget === null || grantMutation.isPending || revokeMutation.isPending) {
      return;
    }

    setGrantsFeedback(null);
    revokeMutation.mutate({
      userId: grantsTarget.id,
      userLabel: grantsTarget.label,
      modelId,
      modelLabel,
    });
  }

  return {
    handleOpenrouterIdChange,
    handleDisplayNameChange,
    handleAddModel,
    handleSetStatus,
    handleSelectGrantUser,
    handleGrant,
    handleRevoke,
  };
}

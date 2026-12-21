import type {
  addChatModel,
  grantChatModel,
  revokeChatModel,
  setChatModelStatus,
} from "#vgclaw/lib/admin/server.ts";
import type { ChatModelStatus } from "#vgclaw/lib/db/schema.ts";
import { queryKeyRoots, queryKeys } from "#vgclaw/lib/query-keys.ts";
import type { QueryClient, UseMutationOptions } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";
import { AdminActionError, type AdminFeedback } from "./admin-modal-actions.ts";

type AddChatModelFn = (...args: Parameters<typeof addChatModel>) => ReturnType<typeof addChatModel>;
type SetChatModelStatusFn = (
  ...args: Parameters<typeof setChatModelStatus>
) => ReturnType<typeof setChatModelStatus>;
type GrantChatModelFn = (
  ...args: Parameters<typeof grantChatModel>
) => ReturnType<typeof grantChatModel>;
type RevokeChatModelFn = (
  ...args: Parameters<typeof revokeChatModel>
) => ReturnType<typeof revokeChatModel>;

type AddChatModelResult = Extract<Awaited<ReturnType<typeof addChatModel>>, { status: "ok" }>;
type SetChatModelStatusResult = Extract<
  Awaited<ReturnType<typeof setChatModelStatus>>,
  { status: "ok" }
>;
type GrantChatModelResult = Extract<Awaited<ReturnType<typeof grantChatModel>>, { status: "ok" }>;
type RevokeChatModelResult = Extract<Awaited<ReturnType<typeof revokeChatModel>>, { status: "ok" }>;

/** The account whose grants the admin is managing. */
export type AdminGrantsTarget = {
  id: string;
  label: string;
};

export type AddModelVariables = {
  openrouterId: string;
  displayName: string;
};

const ADD_MODEL_FALLBACK = "Unable to add the model. Please try again.";

export function createAddModelMutationOptions(
  addChatModelFn: AddChatModelFn,
  queryClient: QueryClient,
  setCatalogFeedback: Dispatch<SetStateAction<AdminFeedback>>,
  clearAddInputs: () => void,
): UseMutationOptions<AddChatModelResult, Error, AddModelVariables> {
  return {
    mutationFn: async (variables) => {
      const result = await addChatModelFn({
        data: { openrouterId: variables.openrouterId, displayName: variables.displayName },
      });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to manage the catalog.",
          "forbidden",
        );
      }

      if (result.status === "duplicate") {
        throw new AdminActionError(
          `"${variables.openrouterId.trim()}" is already in the catalog.`,
          "duplicate",
        );
      }

      throw new AdminActionError(
        "Enter both an OpenRouter identifier and a display name.",
        "not_found",
      );
    },
    onSuccess: async (result) => {
      clearAddInputs();
      setCatalogFeedback({
        kind: "success",
        message: `Added ${result.model.displayName} to the catalog as active.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.adminChatModels() });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setCatalogFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setCatalogFeedback({
        kind: "error",
        message: error instanceof Error && error.message ? error.message : ADD_MODEL_FALLBACK,
      });
    },
  };
}

export type SetModelStatusVariables = {
  modelId: string;
  status: ChatModelStatus;
  label: string;
};

const STATUS_MESSAGE: Record<ChatModelStatus, string> = {
  active: "restored to active",
  disabled: "disabled",
  removed: "removed",
};

export function createSetModelStatusMutationOptions(
  setChatModelStatusFn: SetChatModelStatusFn,
  queryClient: QueryClient,
  setCatalogFeedback: Dispatch<SetStateAction<AdminFeedback>>,
): UseMutationOptions<SetChatModelStatusResult, Error, SetModelStatusVariables> {
  return {
    mutationFn: async (variables) => {
      const result = await setChatModelStatusFn({
        data: { modelId: variables.modelId, status: variables.status },
      });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to manage the catalog.",
          "forbidden",
        );
      }

      throw new AdminActionError(
        "That model is no longer in the catalog. Refresh the list and retry.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setCatalogFeedback({
        kind: "success",
        message: `${variables.label} is now ${STATUS_MESSAGE[variables.status]}.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.adminChatModels() });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setCatalogFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setCatalogFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to change the model's status. Please try again.",
      });
    },
  };
}

export type GrantModelVariables = {
  userId: string;
  userLabel: string;
  modelId: string;
  modelLabel: string;
};

export function createGrantModelMutationOptions(
  grantChatModelFn: GrantChatModelFn,
  queryClient: QueryClient,
  setGrantsFeedback: Dispatch<SetStateAction<AdminFeedback>>,
): UseMutationOptions<GrantChatModelResult, Error, GrantModelVariables> {
  return {
    mutationFn: async (variables) => {
      const result = await grantChatModelFn({
        data: { userId: variables.userId, modelId: variables.modelId },
      });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to manage grants.",
          "forbidden",
        );
      }

      throw new AdminActionError(
        "That account or model no longer exists. Refresh and retry.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setGrantsFeedback({
        kind: "success",
        message: `Granted ${variables.modelLabel} to ${variables.userLabel}.`,
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.adminUserGrants(variables.userId),
      });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setGrantsFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setGrantsFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to grant the model. Please try again.",
      });
    },
  };
}

export function createRevokeModelMutationOptions(
  revokeChatModelFn: RevokeChatModelFn,
  queryClient: QueryClient,
  setGrantsFeedback: Dispatch<SetStateAction<AdminFeedback>>,
): UseMutationOptions<RevokeChatModelResult, Error, GrantModelVariables> {
  return {
    mutationFn: async (variables) => {
      const result = await revokeChatModelFn({
        data: { userId: variables.userId, modelId: variables.modelId },
      });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to manage grants.",
          "forbidden",
        );
      }

      throw new AdminActionError(
        "That account or model no longer exists. Refresh and retry.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setGrantsFeedback({
        kind: "success",
        message: `Revoked ${variables.modelLabel} from ${variables.userLabel}. Their next chat falls back to the default until they pick another model.`,
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.adminUserGrants(variables.userId),
      });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setGrantsFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setGrantsFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to revoke the model. Please try again.",
      });
    },
  };
}

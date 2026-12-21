import type {
  approveUser,
  getUserChatCaps,
  promoteUser,
  setUserChatCaps,
} from "#vgclaw/lib/admin/server.ts";
import { centsToDollars, dollarsToCents } from "#vgclaw/lib/chats/caps.ts";
import { queryKeyRoots, queryKeys } from "#vgclaw/lib/query-keys.ts";
import type { QueryClient, UseMutationOptions } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";

export type AdminFeedback = {
  kind: "success" | "error";
  message: string;
} | null;

export type AdminCapsTarget = {
  id: string;
  label: string;
  isDefault: boolean;
};

/** Non-ok server outcomes for admin actions, carrying which cache to refresh. */
export class AdminActionError extends Error {
  readonly outcome: "forbidden" | "not_found" | "ambiguous" | "duplicate";
  name = "AdminActionError";

  constructor(message: string, outcome: "forbidden" | "not_found" | "ambiguous" | "duplicate") {
    super(message);
    this.outcome = outcome;
  }
}

type ApproveUserFn = (...args: Parameters<typeof approveUser>) => ReturnType<typeof approveUser>;
type PromoteUserFn = (...args: Parameters<typeof promoteUser>) => ReturnType<typeof promoteUser>;
type GetUserChatCapsFn = (
  ...args: Parameters<typeof getUserChatCaps>
) => ReturnType<typeof getUserChatCaps>;
type SetUserChatCapsFn = (
  ...args: Parameters<typeof setUserChatCaps>
) => ReturnType<typeof setUserChatCaps>;

type ApproveUserResult = Extract<Awaited<ReturnType<typeof approveUser>>, { status: "ok" }>;
type PromoteUserResult = Extract<Awaited<ReturnType<typeof promoteUser>>, { status: "ok" }>;
type GetUserChatCapsResult = Extract<Awaited<ReturnType<typeof getUserChatCaps>>, { status: "ok" }>;
type SetUserChatCapsResult = Extract<Awaited<ReturnType<typeof setUserChatCaps>>, { status: "ok" }>;

export type SaveCapsVariables = {
  userId: string;
  label: string;
  ratePerMinute: number;
  dailySpendCapCents: number;
  maxConcurrentStreams: number;
};

type CapsFormValues = {
  ratePerMinute: number;
  dailySpendCapCents: number;
  maxConcurrentStreams: number;
};

export function parseCapsFormValues(
  rateInput: string,
  spendInput: string,
  concurrentInput: string,
): { ok: true; values: CapsFormValues } | { ok: false; message: string } {
  const ratePerMinute = Number(rateInput.trim());
  const maxConcurrentStreams = Number(concurrentInput.trim());
  const dailySpendCapCents = dollarsToCents(spendInput);

  if (!Number.isInteger(ratePerMinute) || ratePerMinute < 1) {
    return { ok: false, message: "Requests per minute must be a whole number of at least 1." };
  }

  if (dailySpendCapCents === null) {
    return {
      ok: false,
      message: "Daily spend cap must be a dollar amount with at most two decimal places.",
    };
  }

  if (!Number.isInteger(maxConcurrentStreams) || maxConcurrentStreams < 1) {
    return { ok: false, message: "Concurrent streams must be a whole number of at least 1." };
  }

  return { ok: true, values: { ratePerMinute, dailySpendCapCents, maxConcurrentStreams } };
}

export function createApproveMutationOptions(
  approveUserFn: ApproveUserFn,
  queryClient: QueryClient,
  setApproveFeedback: Dispatch<SetStateAction<AdminFeedback>>,
): UseMutationOptions<ApproveUserResult, Error, { userId: string; label: string }> {
  return {
    mutationFn: async ({ userId }) => {
      const result = await approveUserFn({ data: { userId } });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to approve accounts.",
          "forbidden",
        );
      }

      throw new AdminActionError(
        "That account could not be found. It may have already been approved.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setApproveFeedback({
        kind: "success",
        message: `Approved ${variables.label}. They can now access teams and the AI advisor.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.adminPendingUsers() });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setApproveFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        } else if (error.outcome === "not_found") {
          await queryClient.invalidateQueries({ queryKey: queryKeys.adminPendingUsers() });
        }
        return;
      }

      setApproveFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to approve account. Please try again.",
      });
    },
  };
}

export function createPromoteMutationOptions(
  promoteUserFn: PromoteUserFn,
  queryClient: QueryClient,
  setPromoteFeedback: Dispatch<SetStateAction<AdminFeedback>>,
  setDiscordUsername: Dispatch<SetStateAction<string>>,
): UseMutationOptions<PromoteUserResult, Error, { discordUsername: string }> {
  return {
    mutationFn: async ({ discordUsername }) => {
      const result = await promoteUserFn({ data: { discordUsername } });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to promote users.",
          "forbidden",
        );
      }

      if (result.status === "ambiguous") {
        throw new AdminActionError(
          "More than one account matched that Discord username. Verify the exact username before retrying.",
          "ambiguous",
        );
      }

      throw new AdminActionError(
        "No matching user was found. Make sure you entered their Discord username (not display name) and that they have signed in at least once.",
        "not_found",
      );
    },
    onSuccess: async (_result, variables) => {
      setDiscordUsername("");
      setPromoteFeedback({
        kind: "success",
        message: `Promoted "${variables.discordUsername}" to admin. Any pending approval was also completed.`,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.adminPendingUsers() });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setPromoteFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setPromoteFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to promote user. Please try again.",
      });
    },
  };
}

type LoadCapsSetters = {
  setCapsFeedback: Dispatch<SetStateAction<AdminFeedback>>;
  setCapsTarget: Dispatch<SetStateAction<AdminCapsTarget | null>>;
  setCapsRateInput: Dispatch<SetStateAction<string>>;
  setCapsSpendInput: Dispatch<SetStateAction<string>>;
  setCapsConcurrentInput: Dispatch<SetStateAction<string>>;
};

export function createLoadCapsMutationOptions(
  getUserChatCapsFn: GetUserChatCapsFn,
  queryClient: QueryClient,
  setters: LoadCapsSetters,
): UseMutationOptions<GetUserChatCapsResult, Error, { discordUsername: string }> {
  const {
    setCapsFeedback,
    setCapsTarget,
    setCapsRateInput,
    setCapsSpendInput,
    setCapsConcurrentInput,
  } = setters;

  return {
    mutationFn: async ({ discordUsername }) => {
      const result = await getUserChatCapsFn({ data: { discordUsername } });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to view chat caps.",
          "forbidden",
        );
      }

      if (result.status === "ambiguous") {
        throw new AdminActionError(
          "More than one account matched that Discord username. Verify the exact username before retrying.",
          "ambiguous",
        );
      }

      throw new AdminActionError(
        "No matching user was found. Make sure you entered their Discord username (not display name) and that they have signed in at least once.",
        "not_found",
      );
    },
    onSuccess: (result) => {
      setCapsFeedback(null);
      setCapsTarget({
        id: result.user.id,
        label: result.user.discordUsername ? `@${result.user.discordUsername}` : result.user.name,
        isDefault: result.isDefault,
      });
      setCapsRateInput(String(result.caps.ratePerMinute));
      setCapsSpendInput(centsToDollars(result.caps.dailySpendCapCents));
      setCapsConcurrentInput(String(result.caps.maxConcurrentStreams));
    },
    onError: async (error) => {
      setCapsTarget(null);

      if (error instanceof AdminActionError) {
        setCapsFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setCapsFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to load chat caps. Please try again.",
      });
    },
  };
}

type SaveCapsSetters = {
  setCapsTarget: Dispatch<SetStateAction<AdminCapsTarget | null>>;
  setCapsFeedback: Dispatch<SetStateAction<AdminFeedback>>;
};

export function createSaveCapsMutationOptions(
  setUserChatCapsFn: SetUserChatCapsFn,
  queryClient: QueryClient,
  setters: SaveCapsSetters,
): UseMutationOptions<SetUserChatCapsResult, Error, SaveCapsVariables> {
  const { setCapsTarget, setCapsFeedback } = setters;

  return {
    mutationFn: async ({ userId, ratePerMinute, dailySpendCapCents, maxConcurrentStreams }) => {
      const result = await setUserChatCapsFn({
        data: { userId, ratePerMinute, dailySpendCapCents, maxConcurrentStreams },
      });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "forbidden") {
        throw new AdminActionError(
          "You do not have admin permission to change chat caps.",
          "forbidden",
        );
      }

      throw new AdminActionError(
        "That account could not be found. Load their caps again and retry.",
        "not_found",
      );
    },
    onSuccess: (_result, variables) => {
      setCapsTarget((current) => (current === null ? current : { ...current, isDefault: false }));
      setCapsFeedback({
        kind: "success",
        message: `Saved chat caps for ${variables.label}. They take effect on that user's next chat request.`,
      });
    },
    onError: async (error) => {
      if (error instanceof AdminActionError) {
        setCapsFeedback({ kind: "error", message: error.message });

        if (error.outcome === "forbidden") {
          await queryClient.invalidateQueries({ queryKey: queryKeyRoots.accountStatus });
        }
        return;
      }

      setCapsFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to save chat caps. Please try again.",
      });
    },
  };
}

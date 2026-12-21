/** Per-user chat limits. Money is stored as integer cents, never floats. */
export type UserChatCaps = {
  ratePerMinute: number;
  dailySpendCapCents: number;
  maxConcurrentStreams: number;
};

/** Defaults for a user with no row in `user_chat_caps`. */
export const DEFAULT_CHAT_CAPS: Readonly<UserChatCaps> = {
  ratePerMinute: 10,
  dailySpendCapCents: 500,
  maxConcurrentStreams: 2,
};

/** The nullable cap columns of a left-joined caps row, or an explicit override. */
export type ChatCapsOverride = {
  [Key in keyof UserChatCaps]?: number | null;
};

/** Fill missing cap values from the defaults. */
export function resolveChatCaps(override: ChatCapsOverride | null): UserChatCaps {
  return {
    ratePerMinute: override?.ratePerMinute ?? DEFAULT_CHAT_CAPS.ratePerMinute,
    dailySpendCapCents: override?.dailySpendCapCents ?? DEFAULT_CHAT_CAPS.dailySpendCapCents,
    maxConcurrentStreams: override?.maxConcurrentStreams ?? DEFAULT_CHAT_CAPS.maxConcurrentStreams,
  };
}

/** Format integer cents as a dollar string with two decimal places, without floats. */
export function centsToDollars(cents: number): string {
  const safe = Number.isFinite(cents) && cents > 0 ? Math.round(cents) : 0;
  const dollars = Math.floor(safe / 100);
  const remainder = String(safe % 100).padStart(2, "0");
  return `${dollars}.${remainder}`;
}

/** Parse a dollar string like "5" or "5.00" into integer cents; null when invalid. */
export function dollarsToCents(value: string): number | null {
  const match = /^(?<dollars>\d+)(?:\.(?<fraction>\d{0,2}))?$/.exec(value.trim());
  const groups = match?.groups;
  if (groups === undefined) {
    return null;
  }
  const dollars = Math.trunc(Number(groups.dollars));
  const fraction = (groups.fraction ?? "").padEnd(2, "0");
  return dollars * 100 + Math.trunc(Number(fraction));
}

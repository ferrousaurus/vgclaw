import { advisorContextSchema, type AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import { rosterSchema, rosterSlotSchema, type Roster } from "#vgclaw/lib/teams/roster.ts";
import { z } from "zod";

export const suggestToolName = "suggest";

export const suggestionGroupSchema = z
  .object({
    version: z.literal(1),
    status: z.literal("ready"),
    slot: z.number().int().min(1).max(6),
    base: advisorContextSchema,
    options: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(240),
            afterSlot: rosterSlotSchema,
            changes: z.array(z.string().max(400)).max(32),
            warnings: z.array(z.string().max(400)).max(16),
          })
          .strict(),
      )
      .min(1)
      .max(3),
  })
  .strict()
  .superRefine((group, context) => {
    for (const [index, option] of group.options.entries()) {
      const roster: Roster = [...group.base.roster];
      roster[group.slot - 1] = option.afterSlot;
      if (!advisorContextSchema.safeParse({ ...group.base, roster }).success) {
        context.addIssue({
          code: "custom",
          path: ["options", index, "afterSlot"],
          message: "Suggestion must contain a valid roster slot with canonical identifiers.",
        });
      }
    }
  });

export type SuggestionGroup = z.infer<typeof suggestionGroupSchema>;
export type SuggestionState = "ready" | "already-matches" | "stale" | "unavailable";
export type TeamSuggestionControls = {
  onApply: (group: SuggestionGroup, optionIndex: number) => void;
  saveStatus: "idle" | "saving" | "saved" | "error";
  saveError: string | null;
  onRetrySave: () => void;
};

/** Sibling options remain interchangeable until an unrelated edit changes the snapshot. */
export function getSuggestionState(
  group: SuggestionGroup,
  optionIndex: number,
  current: AdvisorContext | undefined,
): SuggestionState {
  const option = group.options[optionIndex];
  if (!current || !option) return "unavailable";
  if (current.battleFormat !== group.base.battleFormat) return "stale";
  if (sameValue(current.roster[group.slot - 1], option.afterSlot)) return "already-matches";
  if (sameValue(current.roster, group.base.roster)) return "ready";

  for (const sibling of group.options) {
    const roster: Roster = [...group.base.roster];
    roster[group.slot - 1] = sibling.afterSlot;
    if (sameValue(current.roster, roster)) return "ready";
  }
  return "stale";
}

/** Revalidates saved payloads and the latest editor state before changing one slot. */
export function applySuggestion(
  current: AdvisorContext,
  rawGroup: unknown,
  optionIndex: number,
): { status: "applied"; roster: Roster } | { status: SuggestionState | "invalid" } {
  const parsed = suggestionGroupSchema.safeParse(rawGroup);
  if (!parsed.success) return { status: "invalid" };
  const group = parsed.data;
  const status = getSuggestionState(group, optionIndex, current);
  if (status !== "ready") return { status };

  const roster: Roster = [...current.roster];
  roster[group.slot - 1] = group.options[optionIndex]!.afterSlot;
  const validated = rosterSchema.safeParse(roster);
  return validated.success ? { status: "applied", roster: validated.data } : { status: "invalid" };
}

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length && left.every((value, index) => sameValue(value, right[index]))
    );
  }
  if (left && right && typeof left === "object" && typeof right === "object") {
    const a = left as Record<string, unknown>;
    const b = right as Record<string, unknown>;
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
    );
  }
  return false;
}

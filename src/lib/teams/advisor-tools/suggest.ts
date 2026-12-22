import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import {
  readSlotFieldValue,
  resetSlotFieldValue,
  sameValue,
  suggestionGroupSchema,
  type SuggestionEffect,
  type SuggestionGroupV2,
} from "#vgclaw/lib/teams/advisor-suggest.ts";
import { z } from "zod";
import { statKeys } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getSharedReferenceResolver,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  cloneRoster,
  cloneSlot,
  proposeSlotPatch,
  rosterPatchSchema,
  type SlotPatchResult,
} from "#vgclaw/lib/teams/advisor-tools/roster-patch.ts";
import {
  inspectRoster,
  type LegalityIssue,
} from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";

export const suggestTeamChangeInputSchema = z.strictObject({
  slot: z.number().int().min(1).max(6),
  options: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(240),
        patch: rosterPatchSchema,
      }),
    )
    .min(1)
    .max(3),
});
export type SuggestTeamChangeInput = z.infer<typeof suggestTeamChangeInputSchema>;

export const suggestRejectedSchema = z.strictObject({
  version: z.literal(1),
  status: z.literal("rejected"),
  message: z.string().trim().min(1),
});
export type SuggestRejected = z.infer<typeof suggestRejectedSchema>;
export const suggestOutputSchema = z.union([suggestionGroupSchema, suggestRejectedSchema]);
export type SuggestOutput = z.infer<typeof suggestOutputSchema>;

export async function suggestTeamChange(
  context: { roster: Roster; battleFormat: BattleFormat },
  rawInput: unknown,
  options: {
    resolver?: ReferenceResolver;
    resolutionTimeoutMs?: number;
    resolutionDeadlineMs?: number;
    maxConcurrentResolutions?: number;
    resolutionConcurrency?: number;
    resolutionNow?: () => number;
  } = {},
): Promise<SuggestOutput> {
  const parsed = suggestTeamChangeInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return rejected(
      `Invalid suggestion input: ${parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; ")}. Provide slot 1-6 and 1-3 options with labels and patches.`,
    );
  }
  const input = parsed.data;
  const budget: ResolutionBudgetOptions = {
    ...(options.resolutionTimeoutMs === undefined
      ? {}
      : { timeoutMs: options.resolutionTimeoutMs }),
    ...(options.resolutionDeadlineMs === undefined
      ? {}
      : { timeoutMs: options.resolutionDeadlineMs }),
    ...(options.maxConcurrentResolutions === undefined
      ? {}
      : { maxConcurrent: options.maxConcurrentResolutions }),
    ...(options.resolutionConcurrency === undefined
      ? {}
      : { maxConcurrent: options.resolutionConcurrency }),
    ...(options.resolutionNow === undefined ? {} : { now: options.resolutionNow }),
  };
  const resolver = ensureBoundedReferenceResolver(
    options.resolver ?? getSharedReferenceResolver(),
    budget,
  );
  const before = cloneRoster(context.roster);
  const beforeInspection = await inspectRoster(before, resolver);
  const beforeErrorKeys = new Set(
    beforeInspection.issues
      .filter((issue) => issue.severity === "error")
      .map((issue) => issueKey(issue)),
  );

  const readyOptions: SuggestionGroupV2["options"] = [];
  for (const [index, option] of input.options.entries()) {
    const proposed = await proposeSlotPatch(
      { roster: before },
      { slot: input.slot, patch: option.patch },
      resolver,
    );
    if (proposed.status === "rejected") {
      return rejected(`Option ${index + 1} "${option.label}" rejected: ${proposed.message}`);
    }
    if (proposed.diff.length === 0) {
      return rejected(
        `Option ${index + 1} "${option.label}" rejected: it does not change slot ${input.slot}.`,
      );
    }
    const afterInspection = await inspectRoster(proposed.afterRoster, resolver);
    const introducedErrors = afterInspection.issues.filter(
      (issue) => issue.severity === "error" && !beforeErrorKeys.has(issueKey(issue)),
    );
    const unverifiableIssues = findUnverifiableIssues(afterInspection.issues, {
      slot: input.slot,
      patch: option.patch,
      speciesChanged: (before[input.slot - 1]?.id ?? null) !== proposed.afterSlot.id,
      changedFields: new Set(proposed.diff.map((entry) => entry.field)),
    });
    if (introducedErrors.length > 0 || unverifiableIssues.length > 0) {
      const problems = [
        ...introducedErrors.map((issue) => issue.message),
        ...unverifiableIssues.map((issue) => `legality could not be verified: ${issue.message}`),
      ];
      const summary =
        introducedErrors.length > 0
          ? "newly introduced legality error(s)"
          : "changed legality checks could not be verified";
      return rejected(
        `Option ${index + 1} "${option.label}" rejected: ${summary}: ${problems.join("; ")}`,
      );
    }
    const slotInspection = afterInspection.slots[input.slot - 1];
    const warnings = [
      ...new Set(
        (slotInspection?.issues ?? [])
          .filter((issue) => issue.severity !== "error")
          .map((issue) => issue.message.slice(0, 400)),
      ),
    ].slice(0, 16);
    readyOptions.push({
      label: option.label,
      effects: buildOptionEffects(option.patch, proposed),
      slotReset: proposed.slotReset,
      afterSlot: cloneSlot(proposed.afterSlot)!,
      changes: proposed.changes.slice(0, 32),
      warnings,
    });
  }

  return suggestionGroupSchema.parse({
    version: 2,
    status: "ready",
    slot: input.slot,
    base: {
      battleFormat: context.battleFormat,
      roster: cloneRoster(before),
    },
    options: readyOptions,
  } satisfies SuggestionGroupV2);
}

function rejected(message: string): SuggestRejected {
  return { version: 1, status: "rejected", message: message.trim() };
}

const RESET_EFFECT_FIELDS = [
  "ability",
  "item",
  "nature",
  "moves[1]",
  "moves[2]",
  "moves[3]",
  "moves[4]",
  "points.hp",
  "points.atk",
  "points.def",
  "points.spa",
  "points.spd",
  "points.spe",
] as const;

/**
 * Builds the machine-checkable change records for one option. Records cover
 * only the explicitly patched fields, never the side effects of a species
 * reset. For resetting options the before-values are the reset slot's
 * defaults, because applying discards the previous Pokémon's set; for
 * set-only options they are the base slot's live values.
 */
function buildOptionEffects(
  patch: SuggestTeamChangeInput["options"][number]["patch"],
  proposed: Extract<SlotPatchResult, { status: "applied" }>,
): SuggestionEffect[] {
  const explicit = new Set<string>();
  if (patch.species !== undefined) {
    explicit.add("species");
  }
  if (patch.ability !== undefined) {
    explicit.add("ability");
  }
  if (patch.item !== undefined) {
    explicit.add("item");
  }
  if (patch.nature !== undefined) {
    explicit.add("nature");
  }
  if (patch.move !== undefined) {
    explicit.add(`moves[${patch.move.index}]`);
  }
  if (patch.moves !== undefined) {
    for (let moveNumber = 1; moveNumber <= 4; moveNumber += 1) {
      explicit.add(`moves[${moveNumber}]`);
    }
  }
  if (patch.points !== undefined) {
    for (const key of statKeys) {
      if (patch.points[key] !== undefined) {
        explicit.add(`points.${key}`);
      }
    }
  }

  const effects: SuggestionEffect[] = [];
  if (proposed.slotReset) {
    const speciesEntry = proposed.diff.find((entry) => entry.field === "species");
    if (speciesEntry !== undefined) {
      effects.push({
        field: "species",
        before: speciesEntry.before === null ? null : `${speciesEntry.before}`,
        after: `${speciesEntry.after}`,
      });
    }
    for (const field of RESET_EFFECT_FIELDS) {
      if (!explicit.has(field)) {
        continue;
      }
      const before = resetSlotFieldValue(field);
      const after = readSlotFieldValue(proposed.afterSlot, field);
      if (sameValue(before, after)) {
        continue;
      }
      effects.push({ field, before, after } as SuggestionEffect);
    }
    return effects;
  }

  for (const entry of proposed.diff) {
    if (!explicit.has(entry.field)) {
      continue;
    }
    // The diff records bare ids for reference fields; the effect contract
    // carries the slot values themselves ({ id } objects, natures, numbers).
    effects.push({
      field: entry.field,
      before: readSlotFieldValue(proposed.beforeSlot, entry.field),
      after: readSlotFieldValue(proposed.afterSlot, entry.field),
    } as SuggestionEffect);
  }
  return effects;
}

function issueKey(issue: LegalityIssue): string {
  return [issue.code, issue.slot ?? "", issue.field, issue.message].join("|");
}

type ChangedLegalityContext = {
  slot: number;
  patch: SuggestTeamChangeInput["options"][number]["patch"];
  speciesChanged: boolean;
  changedFields: Set<string>;
};

function findUnverifiableIssues(
  afterIssues: LegalityIssue[],
  context: ChangedLegalityContext,
): LegalityIssue[] {
  return afterIssues.filter(
    (issue) => isBlockingInspectionIssue(issue) && isAffectedField(issue, context),
  );
}

function isBlockingInspectionIssue(issue: LegalityIssue): boolean {
  if (issue.severity !== "unknown") {
    return false;
  }
  return (
    issue.code.endsWith("_resolution_unavailable") || issue.code.endsWith("_unknown_reference")
  );
}

function isAffectedField(issue: LegalityIssue, context: ChangedLegalityContext): boolean {
  if (context.speciesChanged && issue.field === "species") {
    return true;
  }
  if (issue.slot !== context.slot) {
    return false;
  }
  const changedMoves = [...context.changedFields].some((field) => field.startsWith("moves["));
  const patchTouchesMoves =
    context.patch.move !== undefined || context.patch.moves !== undefined || changedMoves;
  if (context.speciesChanged) {
    return true;
  }
  if (issue.field === "species") {
    return (
      context.patch.species !== undefined ||
      patchTouchesMoves ||
      context.patch.ability !== undefined ||
      context.changedFields.has("ability") ||
      context.patch.item !== undefined ||
      context.changedFields.has("item")
    );
  }
  if (issue.field === "ability") {
    return context.patch.ability !== undefined || context.changedFields.has("ability");
  }
  if (issue.field === "item") {
    return context.patch.item !== undefined || context.changedFields.has("item");
  }
  if (issue.field === "nature") {
    return context.patch.nature !== undefined || context.changedFields.has("nature");
  }
  if (issue.field.startsWith("moves[")) {
    return patchTouchesMoves;
  }
  return context.changedFields.has(issue.field);
}

import { advisorContextSchema, type AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import {
  rosterSchema,
  rosterSlotSchema,
  type Roster,
  type RosterSlot,
} from "#vgclaw/lib/teams/roster.ts";
import { z } from "zod";

import {
  formatReferenceId,
  moveNumberFromField,
  readSlotFieldValue,
  resetSlotFieldValue,
  sameValue,
  statLabels,
  suggestionEffectSchema,
  writeSlotFieldValue,
  type StatKey,
  type SuggestionEffect,
} from "#vgclaw/lib/teams/suggestion-values.ts";

export {
  readSlotFieldValue,
  resetSlotFieldValue,
  sameValue,
  suggestionEffectSchema,
  writeSlotFieldValue,
} from "#vgclaw/lib/teams/suggestion-values.ts";
export type {
  SuggestionEffect,
  SuggestionEffectField,
} from "#vgclaw/lib/teams/suggestion-values.ts";

export const suggestToolName = "suggest";

// --- Suggestion contracts ----------------------------------------------------

const changeMessageSchema = z.string().max(400);
const changeListSchema = z.array(changeMessageSchema).max(32);
const warningListSchema = z.array(changeMessageSchema).max(16);

/** Version 1 groups (commit 85706ee) stay parseable for saved chat history, read-only. */
const suggestionGroupV1Schema = z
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
            changes: changeListSchema,
            warnings: warningListSchema,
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

export const suggestionGroupV2Schema = z
  .object({
    version: z.literal(2),
    status: z.literal("ready"),
    slot: z.number().int().min(1).max(6),
    base: advisorContextSchema,
    options: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(240),
            effects: z.array(suggestionEffectSchema).min(1).max(32),
            slotReset: z.boolean(),
            afterSlot: rosterSlotSchema,
            changes: changeListSchema,
            warnings: warningListSchema,
          })
          .strict(),
      )
      .min(1)
      .max(3),
  })
  .strict()
  .superRefine((group, context) => {
    for (const [optionIndex, option] of group.options.entries()) {
      const baseSlot = group.base.roster[group.slot - 1] ?? null;

      const roster: Roster = [...group.base.roster];
      roster[group.slot - 1] = option.afterSlot;
      if (!advisorContextSchema.safeParse({ ...group.base, roster }).success) {
        context.addIssue({
          code: "custom",
          path: ["options", optionIndex, "afterSlot"],
          message: "Suggestion must contain a valid roster slot with canonical identifiers.",
        });
      }

      const speciesEffects = option.effects.filter((effect) => effect.field === "species");
      if (option.slotReset) {
        if (speciesEffects.length !== 1) {
          context.addIssue({
            code: "custom",
            path: ["options", optionIndex, "effects"],
            message: "A slot-resetting option must record exactly one species effect.",
          });
        }
      } else {
        if (baseSlot === null) {
          context.addIssue({
            code: "custom",
            path: ["options", optionIndex, "slotReset"],
            message: "A non-resetting option requires a populated base slot.",
          });
        }
        if (speciesEffects.length > 0) {
          context.addIssue({
            code: "custom",
            path: ["options", optionIndex, "effects"],
            message: "A non-resetting option must not record a species effect.",
          });
        }
      }

      for (const [effectIndex, effect] of option.effects.entries()) {
        const path = ["options", optionIndex, "effects", effectIndex];
        if (sameValue(effect.before, effect.after)) {
          context.addIssue({
            code: "custom",
            path,
            message: "Each effect must record a real change: before and after must differ.",
          });
          continue;
        }
        if (!sameValue(effect.after, readSlotFieldValue(option.afterSlot, effect.field))) {
          context.addIssue({
            code: "custom",
            path,
            message: "Effect after-value must match the resulting slot.",
          });
          continue;
        }
        if (effect.field === "species") {
          const expectedBefore = baseSlot === null ? null : baseSlot.id;
          if (option.slotReset && !sameValue(effect.before, expectedBefore)) {
            context.addIssue({
              code: "custom",
              path,
              message: "Species effect before-value must match the base slot.",
            });
          }
          continue;
        }
        const expectedBefore = option.slotReset
          ? resetSlotFieldValue(effect.field)
          : readSlotFieldValue(baseSlot, effect.field);
        if (!sameValue(effect.before, expectedBefore)) {
          context.addIssue({
            code: "custom",
            path,
            message: option.slotReset
              ? "Effect before-value must match the reset slot defaults."
              : "Effect before-value must match the base slot.",
          });
        }
      }
    }
  });

export const suggestionGroupSchema = z.union([suggestionGroupV2Schema, suggestionGroupV1Schema]);
export type SuggestionGroupV1 = z.infer<typeof suggestionGroupV1Schema>;
export type SuggestionGroupV2 = z.infer<typeof suggestionGroupV2Schema>;
export type SuggestionGroup = z.infer<typeof suggestionGroupSchema>;
export type SuggestionState = "ready" | "already-matches" | "stale" | "unavailable";
export type SuggestionEvaluation = { state: SuggestionState; reason: string | null };
export type TeamSuggestionControls = {
  onApply: (group: SuggestionGroup, optionIndex: number) => void;
  saveStatus: "idle" | "saving" | "saved" | "error";
  saveError: string | null;
  onRetrySave: () => void;
};

export const legacySuggestionReason =
  "This suggestion uses an older format and can no longer be applied.";

// --- Semantic validity and apply ---------------------------------------------

/** Classifies one effect against the live slot. */
function classifyEffect(
  effect: SuggestionEffect,
  liveSlot: NonNullable<RosterSlot>,
): "applied" | "pending" | "broken" {
  const live = readSlotFieldValue(liveSlot, effect.field);
  if (sameValue(live, effect.after)) {
    return "applied";
  }
  if (sameValue(live, effect.before)) {
    return "pending";
  }
  return "broken";
}

function isDuplicateMove(
  slot: NonNullable<RosterSlot>,
  moveNumber: number,
  moveId: string,
): boolean {
  return slot.moves.some((move, index) => index !== moveNumber - 1 && move?.id === moveId);
}

function brokenEffectReason(effect: SuggestionEffect): string {
  switch (effect.field) {
    case "ability": {
      return effect.before === null
        ? "The ability is no longer empty."
        : `${formatReferenceId(effect.before.id)} is no longer the ability.`;
    }
    case "item": {
      return effect.before === null
        ? "The item is no longer empty."
        : `${formatReferenceId(effect.before.id)} is no longer the item.`;
    }
    case "moves[1]":
    case "moves[2]":
    case "moves[3]":
    case "moves[4]": {
      const moveNumber = moveNumberFromField(effect.field);
      return effect.before === null
        ? `Move ${moveNumber} is no longer empty.`
        : `No longer has ${formatReferenceId(effect.before.id)} in Move ${moveNumber}.`;
    }
    case "nature": {
      return `Nature is no longer ${formatReferenceId(effect.before)}.`;
    }
    case "species": {
      // Species reasons are produced where targeting is checked, never here.
      return "Team changed since this suggestion.";
    }
    default: {
      const stat = effect.field.slice("points.".length) as StatKey;
      return `${statLabels[stat]} points are no longer ${effect.before}.`;
    }
  }
}

/** Evaluates the non-species effects after targeting checks have passed. */
function evaluateFieldEffects(
  option: SuggestionGroupV2["options"][number],
  liveSlot: NonNullable<RosterSlot>,
  skipSpecies: boolean,
): SuggestionEvaluation {
  let sawPending = false;
  for (const effect of option.effects) {
    if (skipSpecies && effect.field === "species") {
      continue;
    }
    const status = classifyEffect(effect, liveSlot);
    if (status === "applied") {
      continue;
    }
    if (status === "broken") {
      return { state: "stale", reason: brokenEffectReason(effect) };
    }
    if (
      (effect.field === "moves[1]" ||
        effect.field === "moves[2]" ||
        effect.field === "moves[3]" ||
        effect.field === "moves[4]") &&
      effect.after !== null &&
      isDuplicateMove(liveSlot, moveNumberFromField(effect.field), effect.after.id)
    ) {
      return { state: "stale", reason: `${formatReferenceId(effect.after.id)} is already known.` };
    }
    sawPending = true;
  }
  return sawPending ? { state: "ready", reason: null } : { state: "already-matches", reason: null };
}

/**
 * A suggestion option stays actionable only while its own change is still
 * applicable: the recorded Pokémon still occupies the slot, each changed
 * field still holds its recorded before-value (or the trainer already applied
 * the after-value by hand), and no pending move would duplicate one the
 * Pokémon already knows. Unrelated edits never invalidate an option.
 */
export function evaluateSuggestion(
  group: SuggestionGroup,
  optionIndex: number,
  current: AdvisorContext | undefined,
): SuggestionEvaluation {
  if (!current) {
    return { state: "unavailable", reason: null };
  }
  if (group.version === 1) {
    return { state: "unavailable", reason: legacySuggestionReason };
  }
  const option = group.options[optionIndex];
  if (!option) {
    return { state: "unavailable", reason: null };
  }
  if (current.battleFormat !== group.base.battleFormat) {
    return { state: "stale", reason: "The battle format changed since this suggestion." };
  }

  const baseSlot = group.base.roster[group.slot - 1] ?? null;
  const liveSlot = current.roster[group.slot - 1] ?? null;
  const liveSpecies = liveSlot === null ? null : liveSlot.id;
  const speciesEffect = option.effects.find((effect) => effect.field === "species") ?? null;

  if (!option.slotReset) {
    // Set-only change: the recorded Pokémon must still occupy this slot.
    const baseSpecies = baseSlot === null ? null : baseSlot.id;
    if (liveSlot === null || liveSlot.id !== baseSpecies) {
      return {
        state: "stale",
        reason: `${formatReferenceId(baseSpecies ?? "")} is no longer in Slot ${group.slot}.`,
      };
    }
    return evaluateFieldEffects(option, liveSlot, false);
  }

  // Slot-resetting change: a species replacement, or filling an empty slot.
  if (speciesEffect === null) {
    // Schema-invalid groups are never actionable.
    return { state: "stale", reason: "Team changed since this suggestion." };
  }
  if (sameValue(liveSpecies, speciesEffect.before)) {
    // The species change is still pending; applying replaces the whole slot,
    // so the remaining effects ride along with the canonical result.
    return { state: "ready", reason: null };
  }
  if (!sameValue(liveSpecies, speciesEffect.after)) {
    return {
      state: "stale",
      reason:
        speciesEffect.before === null
          ? `Slot ${group.slot} is no longer empty.`
          : `${formatReferenceId(speciesEffect.before)} is no longer in Slot ${group.slot}.`,
    };
  }
  // The trainer already made the same species change by hand; finish the rest.
  if (liveSlot === null) {
    // Unreachable: an applied species effect always names a non-null id.
    return { state: "stale", reason: "Team changed since this suggestion." };
  }
  return evaluateFieldEffects(option, liveSlot, true);
}

/** Suggestion state for rendering; evaluateSuggestion also carries the reason. */
export function getSuggestionState(
  group: SuggestionGroup,
  optionIndex: number,
  current: AdvisorContext | undefined,
): SuggestionState {
  return evaluateSuggestion(group, optionIndex, current).state;
}

/** Revalidates saved payloads and the latest editor state before changing one slot. */
export function applySuggestion(
  current: AdvisorContext,
  rawGroup: unknown,
  optionIndex: number,
): { status: "applied"; roster: Roster } | { status: SuggestionState | "invalid" } {
  const parsed = suggestionGroupSchema.safeParse(rawGroup);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const group = parsed.data;
  if (group.version !== 2) {
    return { status: "unavailable" };
  }
  const option = group.options[optionIndex];
  if (!option) {
    return { status: "unavailable" };
  }

  const evaluation = evaluateSuggestion(group, optionIndex, current);
  if (evaluation.state !== "ready") {
    return { status: evaluation.state };
  }

  const roster: Roster = [...current.roster];
  const liveSlot = roster[group.slot - 1] ?? null;
  const speciesEffect = option.effects.find((effect) => effect.field === "species") ?? null;
  const speciesPending =
    speciesEffect === null ||
    sameValue(liveSlot === null ? null : liveSlot.id, speciesEffect.before);

  let nextSlot: NonNullable<RosterSlot>;
  if (option.slotReset && speciesPending) {
    // The recorded species still occupies the slot: applying replaces the
    // whole slot, exactly like the editor's own species change.
    nextSlot = structuredClone(option.afterSlot);
  } else {
    // Apply the remaining effects onto the live slot, preserving unrelated edits.
    nextSlot = structuredClone(liveSlot!);
    for (const effect of option.effects) {
      if (effect.field === "species") {
        continue;
      }
      if (sameValue(readSlotFieldValue(nextSlot, effect.field), effect.after)) {
        continue;
      }
      writeSlotFieldValue(nextSlot, effect.field, effect.after);
    }
  }
  roster[group.slot - 1] = nextSlot;
  const validated = rosterSchema.safeParse(roster);
  return validated.success ? { status: "applied", roster: validated.data } : { status: "invalid" };
}

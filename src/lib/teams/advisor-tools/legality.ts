import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { checkRegulation, createResultMeta } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getSharedReferenceResolver,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  buildSlotReport,
  inspectRoster,
} from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";

export type CheckTeamLegalityOptions = {
  regulation?: string;
  resolver?: ReferenceResolver;
  resolutionTimeoutMs?: number;
  resolutionDeadlineMs?: number;
  maxConcurrentResolutions?: number;
  resolutionConcurrency?: number;
  resolutionNow?: () => number;
};

export async function checkTeamLegality(
  context: { roster: Roster; battleFormat: BattleFormat },
  options: CheckTeamLegalityOptions = {},
): Promise<{
  battleFormat: BattleFormat;
  teamStatus: "valid" | "valid_with_warnings" | "partial_valid" | "invalid" | "unknown" | "empty";
  complete: boolean;
  partial: boolean;
  populatedSlots: number[];
  slotCount: 6;
  regulationCheck: ReturnType<typeof checkRegulation>;
  currentRegulationValidity: "unknown";
  slotRegulations: {
    slot: number;
    species: ReturnType<typeof checkRegulation>;
    mega: ReturnType<typeof checkRegulation> | null;
    item: ReturnType<typeof checkRegulation> | null;
  }[];
  slots: ReturnType<typeof buildSlotReport>[];
  issues: ReturnType<typeof inspectRoster> extends Promise<infer I>
    ? I extends { issues: infer U }
      ? U
      : never
    : never;
  summary: { errors: number; unknowns: number; incompletes: number; warnings: number };
  meta: ReturnType<typeof createResultMeta>;
}> {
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
  const inspection = await inspectRoster(context.roster, resolver);
  const requestedRegulation = options.regulation;

  let teamStatus:
    | "valid"
    | "valid_with_warnings"
    | "partial_valid"
    | "invalid"
    | "unknown"
    | "empty";
  if (inspection.errors > 0) {
    teamStatus = "invalid";
  } else if (inspection.unknowns > 0) {
    teamStatus = "unknown";
  } else if (inspection.populatedSlots.length === 0) {
    teamStatus = "empty";
  } else if (inspection.populatedSlots.length < 6 || inspection.incompletes > 0) {
    teamStatus = "partial_valid";
  } else if (inspection.warnings > 0) {
    teamStatus = "valid_with_warnings";
  } else {
    teamStatus = "valid";
  }

  const slotRegulations = inspection.slots
    .filter((slot) => !slot.empty)
    .map((slot) => ({
      slot: slot.slot,
      species: checkRegulation(
        slot.species?.status === "ok" ? slot.species.entry.regulations : undefined,
        requestedRegulation,
      ),
      mega: slot.megaForm ? checkRegulation(slot.megaForm.regulations, requestedRegulation) : null,
      item: slot.item?.entry
        ? checkRegulation(slot.item.entry.regulations, requestedRegulation)
        : null,
    }));

  return {
    battleFormat: context.battleFormat,
    teamStatus,
    complete: inspection.populatedSlots.length === 6,
    partial: inspection.populatedSlots.length < 6,
    populatedSlots: inspection.populatedSlots,
    slotCount: 6,
    regulationCheck: checkRegulation(undefined, requestedRegulation),
    currentRegulationValidity: "unknown",
    slotRegulations,
    slots: inspection.slots.map(buildSlotReport),
    issues: inspection.issues,
    summary: {
      errors: inspection.errors,
      unknowns: inspection.unknowns,
      incompletes: inspection.incompletes,
      warnings: inspection.warnings,
    },
    meta: createResultMeta(
      [
        "Roster legality checks use the validated live roster snapshot bound by the server; model input cannot supply or replace the team.",
        "Partial sets are permitted; missing fields are reported as incomplete rather than illegal.",
      ],
      [
        "Package reference legality is separate from current regulation legality; package data records no historical regulation tags and regulation validity is always reported as unknown.",
        "PokeAPI URL references are resolved through an allowlisted fixed-origin lookup with bounded timeout and no arbitrary URL fetch.",
      ],
    ),
  };
}

import { type Roster } from "#vgclaw/lib/teams/roster.ts";
import {
  type AbilityEntry,
  type ItemEntry,
  type MegaEntry,
  type MoveEntry,
  type StatKey,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  type ReferenceResolver,
  type SpeciesResolution,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  collectCrossSlotIssues,
  inspectPopulatedSlot,
  type IssuePush,
  type PreResolvedSlot,
} from "#vgclaw/lib/teams/advisor-tools/roster-slot-inspection.ts";

export type IssueSeverity = "error" | "unknown" | "incomplete" | "warning";
export type LegalityIssue = {
  code: string;
  severity: IssueSeverity;
  field: string;
  message: string;
  slot: number | null;
};
export type InspectedMove = {
  index: number;
  raw: string | null;
  status:
    | "empty"
    | "resolved"
    | "not_in_reference_snapshot"
    | "unknown_reference"
    | "resolution_unavailable";
  canonicalName?: string;
  entry?: MoveEntry;
  editorId?: string;
  editorUrl?: string;
  issueCodes: string[];
};
export type InspectedResource<T> = {
  raw: string;
  status: "resolved" | "not_in_reference_snapshot" | "unknown_reference" | "resolution_unavailable";
  canonicalName?: string;
  entry?: T;
  editorId?: string;
  editorUrl?: string;
  issueCodes: string[];
};
export type InspectedSlot = {
  slot: number;
  empty: boolean;
  species: SpeciesResolution | null;
  speciesName: string | null;
  baseSpecies: string | null;
  ability: InspectedResource<AbilityEntry> | null;
  item: InspectedResource<ItemEntry> | null;
  moves: InspectedMove[];
  nature: { id: string; name: string; status: "resolved" | "unknown_reference" } | null;
  megaForm: MegaEntry | null;
  statPoints: Record<StatKey, number>;
  statTotal: number;
  issues: LegalityIssue[];
};
export type RosterInspection = {
  slots: InspectedSlot[];
  populatedSlots: number[];
  issues: LegalityIssue[];
  errors: number;
  unknowns: number;
  incompletes: number;
  warnings: number;
};

export async function inspectRoster(
  roster: Roster,
  providedResolver: ReferenceResolver,
  budgetOptions: ResolutionBudgetOptions = {},
): Promise<RosterInspection> {
  const resolver = ensureBoundedReferenceResolver(providedResolver, budgetOptions);
  // Start all async reference lookups up front so a bounded resolver can
  // schedule them concurrently while per-slot result ordering stays intact.
  const preResolved: (PreResolvedSlot | null)[] = roster.map((rawSlot) => {
    if (rawSlot === null) {
      return null;
    }
    return {
      ability: rawSlot.ability === null ? null : resolver.resolveAbility(rawSlot.ability.id),
      item: rawSlot.item === null ? null : resolver.resolveItem(rawSlot.item.id),
      moves: rawSlot.moves.map((moveSlot) =>
        moveSlot === null ? null : resolver.resolveMove(moveSlot.id),
      ),
    };
  });
  // Every resolver promise above is already created and scheduled; this only
  // consumes them, so index ordering and the bounded resolver's schedule hold.
  const slots: InspectedSlot[] = await Promise.all(
    roster.map((rawSlot, index): InspectedSlot | Promise<InspectedSlot> => {
      const slotNumber = index + 1;
      const slotResolutions = preResolved[index] ?? null;
      if (rawSlot === null) {
        return {
          slot: slotNumber,
          empty: true,
          species: null,
          speciesName: null,
          baseSpecies: null,
          ability: null,
          item: null,
          moves: [],
          nature: null,
          megaForm: null,
          statPoints: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
          statTotal: 0,
          issues: [],
        };
      }
      const slotIssues: LegalityIssue[] = [];
      const push: IssuePush = (code, severity, field, message) => {
        slotIssues.push({ code, severity, field, message, slot: slotNumber });
      };
      return inspectPopulatedSlot({
        slotNumber,
        rawSlot,
        slotResolutions: slotResolutions!,
        resolver,
        slotIssues,
        push,
      });
    }),
  );
  const allIssues: LegalityIssue[] = slots.flatMap((slot) => slot.issues);
  allIssues.push(...collectCrossSlotIssues(slots));
  const populatedSlots = slots.filter((slot) => !slot.empty).map((slot) => slot.slot);
  return {
    slots,
    populatedSlots,
    issues: allIssues,
    errors: allIssues.filter((issue) => issue.severity === "error").length,
    unknowns: allIssues.filter((issue) => issue.severity === "unknown").length,
    incompletes: allIssues.filter((issue) => issue.severity === "incomplete").length,
    warnings: allIssues.filter((issue) => issue.severity === "warning").length,
  };
}

function slotStatus(
  slot: InspectedSlot,
): "empty" | "invalid" | "unknown" | "incomplete" | "valid_with_warnings" | "valid" {
  if (slot.empty) {
    return "empty";
  }
  if (slot.issues.some((issue) => issue.severity === "error")) {
    return "invalid";
  }
  if (slot.issues.some((issue) => issue.severity === "unknown")) {
    return "unknown";
  }
  if (slot.issues.some((issue) => issue.severity === "incomplete")) {
    return "incomplete";
  }
  if (slot.issues.some((issue) => issue.severity === "warning")) {
    return "valid_with_warnings";
  }
  return "valid";
}

export function buildSlotReport(slot: InspectedSlot) {
  return {
    slot: slot.slot,
    status: slotStatus(slot),
    species: slot.empty
      ? null
      : {
          raw: (slot.species as { input?: string } | null)?.input ?? slot.speciesName ?? "",
          canonicalName: slot.speciesName,
          status: slot.species?.status ?? "unknown_reference",
        },
    ability: slot.ability
      ? {
          status: slot.ability.status,
          canonicalName: slot.ability.canonicalName ?? null,
          editorId: slot.ability.editorId ?? slot.ability.raw,
        }
      : null,
    item: slot.item
      ? {
          status: slot.item.status,
          canonicalName: slot.item.canonicalName ?? null,
          editorId: slot.item.editorId ?? slot.item.raw,
          category: slot.item.entry?.category ?? null,
        }
      : null,
    moves: slot.moves.map((move) => ({
      index: move.index,
      status: move.status,
      canonicalName: move.canonicalName ?? null,
      type: move.entry?.type ?? null,
      category: move.entry?.category ?? null,
      editorId: move.editorId ?? move.raw,
    })),
    nature: slot.nature,
    megaForm: slot.megaForm
      ? {
          name: slot.megaForm.name,
          item: slot.megaForm.item,
          ability: slot.megaForm.ability,
          types: slot.megaForm.types,
        }
      : null,
    statPointsTotal: slot.statTotal,
    issues: slot.issues,
  };
}

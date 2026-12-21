import { maxStatPoints, type Roster, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import {
  statKeys,
  type AbilityEntry,
  type ItemEntry,
  type MegaEntry,
  type MoveEntry,
  type StatKey,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  normalizedBaseSpeciesKey,
  type ReferenceResolver,
  type ResourceResolution,
  type SpeciesResolution,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";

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

function statusFromResolution<T>(
  resolution: ResourceResolution<T>,
): InspectedResource<T>["status"] {
  return resolution.status === "ok" ? "resolved" : resolution.status;
}
function failedMessage(
  kind: string,
  raw: string,
  resolution: Exclude<ResourceResolution<unknown>, { status: "ok" }>,
): { code: string; severity: IssueSeverity; message: string } {
  if (resolution.status === "not_in_reference_snapshot") {
    return {
      code: `${kind}_not_in_reference_snapshot`,
      severity: "unknown",
      message: `${kind} "${resolution.canonicalName ?? raw}" is not in the package reference dataset; absence from the package reference dataset is not a universal current-game illegality ruling.`,
    };
  }
  if (resolution.status === "resolution_unavailable") {
    return {
      code: `${kind}_resolution_unavailable`,
      severity: "unknown",
      message: `${kind} reference "${raw}" could not be resolved against the allowlisted PokeAPI lookup (${resolution.reason}); treat as unknown, not legal or illegal.`,
    };
  }
  return {
    code: `${kind}_unknown_reference`,
    severity: "unknown",
    message: `${kind} reference "${raw}" is unknown (${resolution.reason}).`,
  };
}

type PreResolvedSlot = {
  ability: Promise<ResourceResolution<AbilityEntry>> | null;
  item: Promise<ResourceResolution<ItemEntry>> | null;
  moves: (Promise<ResourceResolution<MoveEntry>> | null)[];
};

export async function inspectRoster(
  roster: Roster,
  providedResolver: ReferenceResolver,
  budgetOptions: ResolutionBudgetOptions = {},
): Promise<RosterInspection> {
  const resolver = ensureBoundedReferenceResolver(providedResolver, budgetOptions);
  const slots: InspectedSlot[] = [];
  const allIssues: LegalityIssue[] = [];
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
  for (let index = 0; index < roster.length; index += 1) {
    const slotNumber = index + 1;
    const rawSlot: RosterSlot = roster[index];
    const slotResolutions = preResolved[index] ?? null;
    if (rawSlot === null) {
      slots.push({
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
      });
      continue;
    }
    const slotIssues: LegalityIssue[] = [];
    const push = (code: string, severity: IssueSeverity, field: string, message: string) => {
      const issue = { code, severity, field, message, slot: slotNumber };
      slotIssues.push(issue);
      allIssues.push(issue);
    };

    const species = resolver.resolveSpecies(rawSlot.id);
    let speciesName: string | null = null;
    let baseSpecies: string | null = null;
    if (species.status === "ok") {
      speciesName = species.canonicalName;
      baseSpecies = normalizedBaseSpeciesKey(species.assetKey);
      if (species.isMegaForm) {
        push(
          "mega_form_as_species",
          "error",
          "species",
          `"${rawSlot.id}" resolves to Mega form "${species.megaName ?? species.canonicalName}"; roster slots use a base/regional species with a matching Mega Stone instead.`,
        );
      }
    } else if (species.status === "not_in_reference_snapshot") {
      push(
        "species_not_in_reference_snapshot",
        "unknown",
        "species",
        `Species "${rawSlot.id}" is known to Dex as ${species.canonicalName ?? rawSlot.id} but is not in the package reference dataset; absence from the package reference dataset is not a universal current-game illegality ruling.`,
      );
    } else {
      push(
        "species_unknown_reference",
        "unknown",
        "species",
        `Species reference "${rawSlot.id}" is unknown (${species.reason}).`,
      );
    }

    let ability: InspectedResource<AbilityEntry> | null = null;
    if (rawSlot.ability === null) {
      push(
        "ability_missing",
        "incomplete",
        "ability",
        "No ability is selected; the set is incomplete.",
      );
    } else {
      const resolution = await slotResolutions!.ability!;
      ability = {
        raw: rawSlot.ability.id,
        status: statusFromResolution(resolution),
        ...(resolution.status === "ok"
          ? {
              canonicalName: resolution.canonicalName,
              entry: resolution.entry,
              editorId: resolution.editorId,
              editorUrl: resolution.editorUrl,
            }
          : {}),
        issueCodes: [],
      };
      if (resolution.status === "ok") {
        if (resolution.packageAvailability === "not_in_reference_dataset") {
          ability.issueCodes.push("ability_package_availability_unknown");
          push(
            "ability_package_availability_unknown",
            "unknown",
            "ability",
            `Ability "${resolution.canonicalName}" resolved only from PokeAPI backup; its Pokémon Champions availability is unknown in the package reference dataset.`,
          );
        } else if (
          species.status === "ok" &&
          !species.entry.abilities.includes(resolution.canonicalName)
        ) {
          ability.issueCodes.push("ability_not_in_species_list");
          push(
            "ability_not_in_species_list",
            "error",
            "ability",
            `Ability "${resolution.canonicalName}" is not in ${species.canonicalName}'s reference ability list (${species.entry.abilities.join(", ")}).`,
          );
        }
      } else {
        const problem = failedMessage("ability", rawSlot.ability.id, resolution);
        ability.issueCodes.push(problem.code);
        push(problem.code, problem.severity, "ability", problem.message);
      }
    }

    let item: InspectedResource<ItemEntry> | null = null;
    let megaForm: MegaEntry | null = null;
    if (rawSlot.item === null) {
      push(
        "item_missing",
        "incomplete",
        "item",
        "No held item is selected; the set is incomplete.",
      );
    } else {
      const resolution = await slotResolutions!.item!;
      item = {
        raw: rawSlot.item.id,
        status: statusFromResolution(resolution),
        ...(resolution.status === "ok"
          ? {
              canonicalName: resolution.canonicalName,
              entry: resolution.entry,
              editorId: resolution.editorId,
              editorUrl: resolution.editorUrl,
            }
          : {}),
        issueCodes: [],
      };
      if (resolution.status === "ok") {
        if (resolution.packageAvailability === "not_in_reference_dataset") {
          item.issueCodes.push("item_package_availability_unknown");
          push(
            "item_package_availability_unknown",
            "unknown",
            "item",
            `Item "${resolution.canonicalName}" resolved only from PokeAPI backup; its Pokémon Champions availability is unknown in the package reference dataset.`,
          );
        } else if (resolution.entry.category === "Mega Stone" && species.status === "ok") {
          const matchingMega = species.entry.mega?.find(
            (mega) => mega.item === resolution.canonicalName,
          );
          if (matchingMega === undefined) {
            item.issueCodes.push("mega_stone_incompatible");
            push(
              "mega_stone_incompatible",
              "error",
              "item",
              `Held Mega Stone "${resolution.canonicalName}" does not match a Mega form for ${species.canonicalName} in the package reference dataset.`,
            );
          } else {
            megaForm = matchingMega;
            if (
              species.entry.abilities.length > 0 &&
              ability?.status === "resolved" &&
              ability.canonicalName !== matchingMega.ability &&
              !species.entry.abilities.includes(ability.canonicalName ?? "")
            ) {
              ability.issueCodes.push("mega_ability_mismatch");
              push(
                "mega_ability_mismatch",
                "warning",
                "ability",
                `Mega ${matchingMega.name} uses ${matchingMega.ability} in the package reference dataset; base-form ability ${ability.canonicalName} remains the pre-Mega ability and is checked against the base list.`,
              );
            }
          }
        }
      } else {
        const problem = failedMessage("item", rawSlot.item.id, resolution);
        item.issueCodes.push(problem.code);
        push(problem.code, problem.severity, "item", problem.message);
      }
    }

    const moves: InspectedMove[] = [];
    const seenMoves = new Map<string, number>();
    const missingMoveIndexes: number[] = [];
    for (let moveIndex = 0; moveIndex < rawSlot.moves.length; moveIndex += 1) {
      const moveSlot = rawSlot.moves[moveIndex];
      if (moveSlot === null) {
        missingMoveIndexes.push(moveIndex + 1);
        moves.push({ index: moveIndex + 1, raw: null, status: "empty", issueCodes: [] });
        continue;
      }
      const resolution = await slotResolutions!.moves[moveIndex]!;
      const inspected: InspectedMove = {
        index: moveIndex + 1,
        raw: moveSlot.id,
        status: statusFromResolution(resolution),
        issueCodes: [],
      };
      if (resolution.status === "ok") {
        inspected.canonicalName = resolution.canonicalName;
        inspected.entry = resolution.entry;
        inspected.editorId = resolution.editorId;
        inspected.editorUrl = resolution.editorUrl;
        const firstIndex = seenMoves.get(resolution.canonicalName);
        if (firstIndex === undefined) {
          seenMoves.set(resolution.canonicalName, moveIndex + 1);
        } else {
          inspected.issueCodes.push("duplicate_move_in_slot");
          push(
            "duplicate_move_in_slot",
            "error",
            `moves[${moveIndex + 1}]`,
            `Move "${resolution.canonicalName}" already appears in move slot ${firstIndex}; duplicate moves in one set are invalid.`,
          );
        }
        if (resolution.packageAvailability === "not_in_reference_dataset") {
          inspected.issueCodes.push("move_package_availability_unknown");
          push(
            "move_package_availability_unknown",
            "unknown",
            `moves[${moveIndex + 1}]`,
            `Move "${resolution.canonicalName}" resolved only from PokeAPI backup; its Pokémon Champions availability and learnset membership are unknown in the package reference dataset.`,
          );
        } else if (
          species.status === "ok" &&
          !species.entry.moves.includes(resolution.canonicalName)
        ) {
          inspected.issueCodes.push("move_not_in_learnset");
          push(
            "move_not_in_learnset",
            "error",
            `moves[${moveIndex + 1}]`,
            `Move "${resolution.canonicalName}" is in the reference moves list but not in ${species.canonicalName}'s reference learnset.`,
          );
        }
      } else {
        const problem = failedMessage("move", moveSlot.id, resolution);
        inspected.issueCodes.push(problem.code);
        push(problem.code, problem.severity, `moves[${moveIndex + 1}]`, problem.message);
      }
      moves.push(inspected);
    }
    if (missingMoveIndexes.length > 0) {
      push(
        "moves_incomplete",
        "incomplete",
        "moves",
        `Move slot${missingMoveIndexes.length === 1 ? "" : "s"} ${missingMoveIndexes.join(", ")} empty; partial sets are permitted and the set is incomplete.`,
      );
    }

    const natureResolution = resolver.resolveNature(rawSlot.nature);
    let nature: InspectedSlot["nature"] = null;
    if (natureResolution.status === "ok") {
      nature = { id: natureResolution.id, name: natureResolution.name, status: "resolved" };
    } else {
      nature = { id: rawSlot.nature, name: rawSlot.nature, status: "unknown_reference" };
      push(
        "nature_unknown_reference",
        "unknown",
        "nature",
        `Nature reference "${rawSlot.nature}" is not recognized by local Dex.`,
      );
    }

    let statTotal = 0;
    for (const key of statKeys as StatKey[]) {
      const value = rawSlot[key];
      statTotal += value;
      if (!Number.isInteger(value) || value < 0 || value > 32) {
        push(
          "stat_points_out_of_range",
          "error",
          key,
          `Stat ${key} has ${String(value)} points; each stat allows an integer from 0 to 32.`,
        );
      }
    }
    if (statTotal > maxStatPoints) {
      push(
        "stat_points_over_budget",
        "error",
        "points",
        `Stat points total ${statTotal} exceeds the ${maxStatPoints}-point budget.`,
      );
    }

    slots.push({
      slot: slotNumber,
      empty: false,
      species,
      speciesName,
      baseSpecies,
      ability,
      item,
      moves,
      nature,
      megaForm,
      statPoints: {
        hp: rawSlot.hp,
        atk: rawSlot.atk,
        def: rawSlot.def,
        spa: rawSlot.spa,
        spd: rawSlot.spd,
        spe: rawSlot.spe,
      },
      statTotal,
      issues: slotIssues,
    });
  }

  const speciesSlots = new Map<string, number[]>();
  const itemSlots = new Map<string, number[]>();
  for (const slot of slots) {
    if (slot.empty) {
      continue;
    }
    if (slot.baseSpecies) {
      const list = speciesSlots.get(slot.baseSpecies) ?? [];
      list.push(slot.slot);
      speciesSlots.set(slot.baseSpecies, list);
    }
    if (slot.item?.status === "resolved" && slot.item.canonicalName) {
      const list = itemSlots.get(slot.item.canonicalName) ?? [];
      list.push(slot.slot);
      itemSlots.set(slot.item.canonicalName, list);
    }
  }
  for (const [baseSpecies, slotNumbers] of speciesSlots) {
    if (slotNumbers.length <= 1) {
      continue;
    }
    for (const slotNumber of slotNumbers) {
      const issue: LegalityIssue = {
        code: "duplicate_base_species",
        severity: "error",
        field: "species",
        slot: slotNumber,
        message: `Base species ${baseSpecies} appears in slots ${slotNumbers.join(", ")}; Species Clause allows one member per base species.`,
      };
      allIssues.push(issue);
      slots[slotNumber - 1].issues.push(issue);
    }
  }
  for (const [itemName, slotNumbers] of itemSlots) {
    if (slotNumbers.length <= 1) {
      continue;
    }
    for (const slotNumber of slotNumbers) {
      const issue: LegalityIssue = {
        code: "duplicate_held_item",
        severity: "warning",
        field: "item",
        slot: slotNumber,
        message: `Held item ${itemName} appears in slots ${slotNumbers.join(", ")}; verify whether duplicate items are allowed in the current ruleset.`,
      };
      allIssues.push(issue);
      slots[slotNumber - 1].issues.push(issue);
    }
  }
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

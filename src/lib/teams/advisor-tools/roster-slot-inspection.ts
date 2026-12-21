import { maxStatPoints, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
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
import type {
  InspectedMove,
  InspectedResource,
  InspectedSlot,
  IssueSeverity,
  LegalityIssue,
} from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";

type PopulatedRosterSlot = Exclude<RosterSlot, null>;

export type PreResolvedSlot = {
  ability: Promise<ResourceResolution<AbilityEntry>> | null;
  item: Promise<ResourceResolution<ItemEntry>> | null;
  moves: (Promise<ResourceResolution<MoveEntry>> | null)[];
};

export type IssuePush = (
  code: string,
  severity: IssueSeverity,
  field: string,
  message: string,
) => void;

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

function inspectSpecies(
  rawSlot: PopulatedRosterSlot,
  resolver: ReferenceResolver,
  push: IssuePush,
): { species: SpeciesResolution; speciesName: string | null; baseSpecies: string | null } {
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
  return { species, speciesName, baseSpecies };
}

function applyAbilityAvailability(
  ability: InspectedResource<AbilityEntry>,
  resolution: Extract<ResourceResolution<AbilityEntry>, { status: "ok" }>,
  species: SpeciesResolution,
  push: IssuePush,
) {
  if (resolution.packageAvailability === "not_in_reference_dataset") {
    ability.issueCodes.push("ability_package_availability_unknown");
    push(
      "ability_package_availability_unknown",
      "unknown",
      "ability",
      `Ability "${resolution.canonicalName}" resolved only from PokeAPI backup; its Pokémon Champions availability is unknown in the package reference dataset.`,
    );
    return;
  }
  if (species.status === "ok" && !species.entry.abilities.includes(resolution.canonicalName)) {
    ability.issueCodes.push("ability_not_in_species_list");
    push(
      "ability_not_in_species_list",
      "error",
      "ability",
      `Ability "${resolution.canonicalName}" is not in ${species.canonicalName}'s reference ability list (${species.entry.abilities.join(", ")}).`,
    );
  }
}

function inspectAbility(
  rawSlot: PopulatedRosterSlot,
  abilityResolution: ResourceResolution<AbilityEntry> | null,
  species: SpeciesResolution,
  push: IssuePush,
): InspectedResource<AbilityEntry> | null {
  const abilityRef = rawSlot.ability;
  if (abilityRef === null) {
    push(
      "ability_missing",
      "incomplete",
      "ability",
      "No ability is selected; the set is incomplete.",
    );
    return null;
  }
  const resolution = abilityResolution!;
  const ability: InspectedResource<AbilityEntry> = {
    raw: abilityRef.id,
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
    applyAbilityAvailability(ability, resolution, species, push);
  } else {
    const problem = failedMessage("ability", abilityRef.id, resolution);
    ability.issueCodes.push(problem.code);
    push(problem.code, problem.severity, "ability", problem.message);
  }
  return ability;
}

function inspectMegaStone(
  item: InspectedResource<ItemEntry>,
  species: SpeciesResolution,
  ability: InspectedResource<AbilityEntry> | null,
  resolution: Extract<ResourceResolution<ItemEntry>, { status: "ok" }>,
  push: IssuePush,
): MegaEntry | null {
  if (species.status !== "ok") {
    return null;
  }
  const matchingMega = species.entry.mega?.find((mega) => mega.item === resolution.canonicalName);
  if (matchingMega === undefined) {
    item.issueCodes.push("mega_stone_incompatible");
    push(
      "mega_stone_incompatible",
      "error",
      "item",
      `Held Mega Stone "${resolution.canonicalName}" does not match a Mega form for ${species.canonicalName} in the package reference dataset.`,
    );
    return null;
  }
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
  return matchingMega;
}

function inspectItem(
  rawSlot: PopulatedRosterSlot,
  itemResolution: ResourceResolution<ItemEntry> | null,
  species: SpeciesResolution,
  ability: InspectedResource<AbilityEntry> | null,
  push: IssuePush,
): { item: InspectedResource<ItemEntry> | null; megaForm: MegaEntry | null } {
  const itemRef = rawSlot.item;
  if (itemRef === null) {
    push("item_missing", "incomplete", "item", "No held item is selected; the set is incomplete.");
    return { item: null, megaForm: null };
  }
  const resolution = itemResolution!;
  const item: InspectedResource<ItemEntry> = {
    raw: itemRef.id,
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
  let megaForm: MegaEntry | null = null;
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
      megaForm = inspectMegaStone(item, species, ability, resolution, push);
    }
  } else {
    const problem = failedMessage("item", itemRef.id, resolution);
    item.issueCodes.push(problem.code);
    push(problem.code, problem.severity, "item", problem.message);
  }
  return { item, megaForm };
}

type MoveInspectionState = {
  seenMoves: Map<string, number>;
  push: IssuePush;
};

function inspectResolvedMove(
  moveSlot: { id: string },
  resolution: ResourceResolution<MoveEntry>,
  species: SpeciesResolution,
  moveIndex: number,
  state: MoveInspectionState,
): InspectedMove {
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
    const firstIndex = state.seenMoves.get(resolution.canonicalName);
    if (firstIndex === undefined) {
      state.seenMoves.set(resolution.canonicalName, moveIndex + 1);
    } else {
      inspected.issueCodes.push("duplicate_move_in_slot");
      state.push(
        "duplicate_move_in_slot",
        "error",
        `moves[${moveIndex + 1}]`,
        `Move "${resolution.canonicalName}" already appears in move slot ${firstIndex}; duplicate moves in one set are invalid.`,
      );
    }
    if (resolution.packageAvailability === "not_in_reference_dataset") {
      inspected.issueCodes.push("move_package_availability_unknown");
      state.push(
        "move_package_availability_unknown",
        "unknown",
        `moves[${moveIndex + 1}]`,
        `Move "${resolution.canonicalName}" resolved only from PokeAPI backup; its Pokémon Champions availability and learnset membership are unknown in the package reference dataset.`,
      );
    } else if (species.status === "ok" && !species.entry.moves.includes(resolution.canonicalName)) {
      inspected.issueCodes.push("move_not_in_learnset");
      state.push(
        "move_not_in_learnset",
        "error",
        `moves[${moveIndex + 1}]`,
        `Move "${resolution.canonicalName}" is in the reference moves list but not in ${species.canonicalName}'s reference learnset.`,
      );
    }
  } else {
    const problem = failedMessage("move", moveSlot.id, resolution);
    inspected.issueCodes.push(problem.code);
    state.push(problem.code, problem.severity, `moves[${moveIndex + 1}]`, problem.message);
  }
  return inspected;
}

function inspectMoves(
  rawSlot: PopulatedRosterSlot,
  moveResolutions: (ResourceResolution<MoveEntry> | null)[],
  species: SpeciesResolution,
  push: IssuePush,
): InspectedMove[] {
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
    const resolution = moveResolutions[moveIndex]!;
    moves.push(inspectResolvedMove(moveSlot, resolution, species, moveIndex, { seenMoves, push }));
  }
  if (missingMoveIndexes.length > 0) {
    push(
      "moves_incomplete",
      "incomplete",
      "moves",
      `Move slot${missingMoveIndexes.length === 1 ? "" : "s"} ${missingMoveIndexes.join(", ")} empty; partial sets are permitted and the set is incomplete.`,
    );
  }
  return moves;
}

function inspectNature(
  rawSlot: PopulatedRosterSlot,
  resolver: ReferenceResolver,
  push: IssuePush,
): InspectedSlot["nature"] {
  const natureResolution = resolver.resolveNature(rawSlot.nature);
  if (natureResolution.status === "ok") {
    return { id: natureResolution.id, name: natureResolution.name, status: "resolved" };
  }
  push(
    "nature_unknown_reference",
    "unknown",
    "nature",
    `Nature reference "${rawSlot.nature}" is not recognized by local Dex.`,
  );
  return { id: rawSlot.nature, name: rawSlot.nature, status: "unknown_reference" };
}

function inspectStats(rawSlot: PopulatedRosterSlot, push: IssuePush): number {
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
  return statTotal;
}

export type PopulatedSlotContext = {
  slotNumber: number;
  rawSlot: PopulatedRosterSlot;
  slotResolutions: PreResolvedSlot;
  resolver: ReferenceResolver;
  slotIssues: LegalityIssue[];
  push: IssuePush;
};

export async function inspectPopulatedSlot(context: PopulatedSlotContext): Promise<InspectedSlot> {
  const { slotNumber, rawSlot, slotResolutions, resolver, slotIssues, push } = context;
  const { species, speciesName, baseSpecies } = inspectSpecies(rawSlot, resolver, push);
  // All reference promises were created up front by inspectRoster; awaiting them
  // together preserves index ordering without changing the bounded resolver's schedule.
  const [abilityResolution, itemResolution, moveResolutions] = await Promise.all([
    slotResolutions.ability,
    slotResolutions.item,
    Promise.all(slotResolutions.moves),
  ] as const);
  const ability = inspectAbility(rawSlot, abilityResolution, species, push);
  const { item, megaForm } = inspectItem(rawSlot, itemResolution, species, ability, push);
  const moves = inspectMoves(rawSlot, moveResolutions, species, push);
  const nature = inspectNature(rawSlot, resolver, push);
  const statTotal = inspectStats(rawSlot, push);
  return {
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
  };
}

export function collectCrossSlotIssues(slots: InspectedSlot[]): LegalityIssue[] {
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
  const issues: LegalityIssue[] = [];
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
      issues.push(issue);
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
      issues.push(issue);
      slots[slotNumber - 1].issues.push(issue);
    }
  }
  return issues;
}

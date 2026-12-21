import {
  type AbilityEntry,
  type BaseStats,
  type MegaEntry,
  type MoveEntry,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { dex } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  inferMemberRoles,
  weatherAbilityTypes,
  weatherMoveTypes,
  type MemberRole,
  type WeatherType,
} from "#vgclaw/lib/teams/advisor-tools/roles.ts";
import type {
  InspectedResource,
  InspectedSlot,
  RosterInspection,
} from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";

export type ResolvedMember = {
  slot: number;
  species: string | null;
  baseSpecies: string | null;
  types: string[];
  baseStats: BaseStats | null;
  abilityName: string | null;
  abilityStatus: string | null;
  itemName: string | null;
  itemCategory: string | null;
  moveNames: string[];
  damagingMoveNames: string[];
  damagingMoveTypes: string[];
  roles: MemberRole[];
  speed: {
    baseSpeed: number;
    spePoints: number;
    nature: string;
    natureModifier: number;
    computedSpeed: number;
    formulaNote: string;
  } | null;
  speedStatus: "computed" | "unknown_species" | "unknown_nature";
  weatherTypes: WeatherType[];
  conditionalMegaWeatherTypes: WeatherType[];
  megaForm: {
    name: string;
    item: string;
    ability: string;
    types: string[];
    baseStats: BaseStats;
    conditional: true;
    computedSpeed: number | null;
    weatherTypes: WeatherType[];
    speed: {
      baseSpeed: number;
      spePoints: number;
      nature: string;
      natureModifier: number;
      computedSpeed: number;
      conditional: true;
      formulaNote: string;
    } | null;
    note: string;
  } | null;
  unknownReferences: { field: string; reference: string; status: string }[];
  incompleteFields: string[];
};

type ResolvedMemberMove = { name: string; entry: MoveEntry };
type ResolvedSpecies = Extract<NonNullable<InspectedSlot["species"]>, { status: "ok" }>;

function speedNatureModifier(resolvedNature: ReturnType<typeof dex.natures.get> | null): number {
  if (resolvedNature?.exists && resolvedNature.plus === "spe") {
    return 1.1;
  }
  if (resolvedNature?.exists && resolvedNature.minus === "spe") {
    return 0.9;
  }
  return 1;
}

function collectSlotUnknowns(
  slot: InspectedSlot,
  unknownReferences: { field: string; reference: string; status: string }[],
  incompleteFields: string[],
) {
  if (slot.species?.status !== "ok") {
    unknownReferences.push({
      field: "species",
      reference: (slot.species as { input?: string } | null)?.input ?? "",
      status: slot.species?.status ?? "unknown_reference",
    });
    incompleteFields.push("species");
  }
  if (slot.ability === null) {
    incompleteFields.push("ability");
  } else if (slot.ability.status !== "resolved") {
    unknownReferences.push({
      field: "ability",
      reference: slot.ability.raw,
      status: slot.ability.status,
    });
  }
  if (slot.item === null) {
    incompleteFields.push("item");
  } else if (slot.item.status !== "resolved") {
    unknownReferences.push({ field: "item", reference: slot.item.raw, status: slot.item.status });
  }
  for (const move of slot.moves) {
    if (move.status === "empty") {
      incompleteFields.push(`moves[${move.index}]`);
    } else if (move.status !== "resolved" && move.raw) {
      unknownReferences.push({
        field: `moves[${move.index}]`,
        reference: move.raw,
        status: move.status,
      });
    }
  }
  if (slot.nature?.status !== "resolved") {
    incompleteFields.push("nature");
    if (slot.nature?.status === "unknown_reference") {
      unknownReferences.push({
        field: "nature",
        reference: slot.nature.id,
        status: slot.nature.status,
      });
    }
  }
}

function collectResolvedMoves(slot: InspectedSlot): ResolvedMemberMove[] {
  return slot.moves.flatMap((move) =>
    move.status === "resolved" && move.canonicalName && move.entry
      ? [{ name: move.canonicalName, entry: move.entry }]
      : [],
  );
}

function collectMemberWeather(
  resolvedMoves: ResolvedMemberMove[],
  abilityResolved: InspectedResource<AbilityEntry> | null,
  selectedMega: MegaEntry | null,
) {
  const weatherTypes = new Set<WeatherType>();
  for (const move of resolvedMoves) {
    const weather = weatherMoveTypes[move.name];
    if (weather !== undefined) {
      weatherTypes.add(weather);
    }
  }
  const abilityWeather = weatherAbilityTypes[abilityResolved?.canonicalName ?? ""];
  if (abilityWeather !== undefined) {
    weatherTypes.add(abilityWeather);
  }
  const conditionalMegaWeatherTypes = new Set<WeatherType>();
  if (selectedMega) {
    const megaWeather = weatherAbilityTypes[selectedMega.ability];
    if (megaWeather !== undefined) {
      conditionalMegaWeatherTypes.add(megaWeather);
    }
  }
  return { weatherTypes, conditionalMegaWeatherTypes };
}

function computeMemberSpeed(
  slot: InspectedSlot,
  speciesResolved: ResolvedSpecies | null,
  types: string[],
  resolvedNature: ReturnType<typeof dex.natures.get> | null,
  natureModifier: number,
) {
  let speed: ResolvedMember["speed"] = null;
  let speedStatus: ResolvedMember["speedStatus"] = "unknown_species";
  if (speciesResolved) {
    if (resolvedNature?.exists && slot.nature?.status === "resolved") {
      speedStatus = "computed";
      speed = {
        baseSpeed: types.length > 0 ? speciesResolved.entry.baseStats.spe : 0,
        spePoints: slot.statPoints.spe,
        nature: slot.nature.id,
        natureModifier,
        computedSpeed: Math.floor(
          (speciesResolved.entry.baseStats.spe + 20 + slot.statPoints.spe) * natureModifier,
        ),
        formulaNote:
          "Assumes level 50 and fixed 31 IVs; each native SP adds 1 to Speed. SP are not traditional EVs: floor((baseSpeed + 20 + Spe SP) * nature modifier).",
      };
    } else {
      speedStatus = "unknown_nature";
    }
  }
  return { speed, speedStatus };
}

function buildMemberMegaForm(
  slot: InspectedSlot,
  selectedMega: MegaEntry | null,
  resolvedNature: ReturnType<typeof dex.natures.get> | null,
  natureModifier: number,
  conditionalMegaWeatherTypes: Set<WeatherType>,
) {
  if (!selectedMega) {
    return null;
  }
  const megaComputedSpeed =
    resolvedNature?.exists && slot.nature?.status === "resolved"
      ? Math.floor((selectedMega.baseStats.spe + 20 + slot.statPoints.spe) * natureModifier)
      : null;
  return {
    name: selectedMega.name,
    item: selectedMega.item,
    ability: selectedMega.ability,
    types: selectedMega.types,
    baseStats: selectedMega.baseStats,
    conditional: true as const,
    computedSpeed: megaComputedSpeed,
    weatherTypes: [...conditionalMegaWeatherTypes],
    speed:
      megaComputedSpeed !== null && slot.nature?.status === "resolved"
        ? {
            baseSpeed: selectedMega.baseStats.spe,
            spePoints: slot.statPoints.spe,
            nature: slot.nature.id,
            natureModifier,
            computedSpeed: megaComputedSpeed,
            conditional: true as const,
            formulaNote:
              "Conditional on Mega Evolution only; uses Mega base Speed with the same nature and native Spe SP, separate from base-form speed.",
          }
        : null,
    note: "Conditional Mega profile only: types, ability, base stats, and speed apply after Mega Evolution with the matching held stone; the base member fields remain the pre-Mega profile.",
  };
}

function buildResolvedMember(
  slot: InspectedSlot,
  unknownReferences: { field: string; reference: string; status: string }[],
  incompleteFields: string[],
): ResolvedMember {
  const speciesResolved = slot.species?.status === "ok" ? slot.species : null;
  const selectedMega = slot.megaForm ?? null;
  const types = speciesResolved?.entry.types ?? [];
  const baseStats = speciesResolved?.entry.baseStats ?? null;
  const abilityResolved = slot.ability?.status === "resolved" ? slot.ability : null;
  const itemResolved = slot.item?.status === "resolved" ? slot.item : null;
  const resolvedMoves = collectResolvedMoves(slot);
  const damagingMoves = resolvedMoves.filter((move) => move.entry.category !== "Status");
  const damagingMoveNames = damagingMoves.map((move) => move.name);
  const damagingMoveTypes = [...new Set(damagingMoves.map((move) => move.entry.type))];
  const roles =
    speciesResolved && baseStats
      ? inferMemberRoles({
          species: speciesResolved.entry,
          ability: abilityResolved?.entry,
          abilityName: abilityResolved?.canonicalName,
          item: itemResolved?.entry,
          moves: resolvedMoves,
          megaForm: selectedMega,
        })
      : [];
  const { weatherTypes, conditionalMegaWeatherTypes } = collectMemberWeather(
    resolvedMoves,
    abilityResolved,
    selectedMega,
  );
  const resolvedNature =
    slot.nature?.status === "resolved" ? dex.natures.get(slot.nature.id) : null;
  const natureModifier = speedNatureModifier(resolvedNature);
  const { speed, speedStatus } = computeMemberSpeed(
    slot,
    speciesResolved,
    types,
    resolvedNature,
    natureModifier,
  );
  const megaForm = buildMemberMegaForm(
    slot,
    selectedMega,
    resolvedNature,
    natureModifier,
    conditionalMegaWeatherTypes,
  );
  return {
    slot: slot.slot,
    species: slot.speciesName,
    baseSpecies: slot.baseSpecies,
    types,
    baseStats,
    abilityName: abilityResolved?.canonicalName ?? null,
    abilityStatus: slot.ability?.status ?? null,
    itemName: itemResolved?.canonicalName ?? null,
    itemCategory: itemResolved?.entry?.category ?? null,
    moveNames: resolvedMoves.map((move) => move.name),
    damagingMoveNames,
    damagingMoveTypes,
    roles,
    speed,
    speedStatus,
    weatherTypes: [...weatherTypes],
    conditionalMegaWeatherTypes: [...conditionalMegaWeatherTypes],
    megaForm,
    unknownReferences,
    incompleteFields,
  };
}

export function buildMembers(inspection: RosterInspection): ResolvedMember[] {
  const members: ResolvedMember[] = [];
  for (const slot of inspection.slots) {
    if (slot.empty) {
      continue;
    }
    const unknownReferences: { field: string; reference: string; status: string }[] = [];
    const incompleteFields: string[] = [];
    collectSlotUnknowns(slot, unknownReferences, incompleteFields);
    members.push(buildResolvedMember(slot, unknownReferences, incompleteFields));
  }
  return members;
}

export function baseEvidence(member: ResolvedMember, role: string): string[] {
  return member.roles
    .filter((entry) => entry.role === role && entry.conditional !== true)
    .flatMap((entry) => entry.evidence);
}

export function hasBaseRole(member: ResolvedMember, role: string): boolean {
  return baseEvidence(member, role).length > 0;
}

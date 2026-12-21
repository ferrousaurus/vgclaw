import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import {
  createResultMeta,
  typeNames,
  type BaseStats,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  dex,
  getSharedReferenceResolver,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  ensureBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  inferMemberRoles,
  weatherAbilityTypes,
  weatherMoveTypes,
  type MemberRole,
  type WeatherType,
} from "#vgclaw/lib/teams/advisor-tools/roles.ts";
import {
  inspectRoster,
  type RosterInspection,
} from "#vgclaw/lib/teams/advisor-tools/roster-inspection.ts";
import {
  describeAbilityImmunity,
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupOffensive,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

type ResolvedMember = {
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

function speedNatureModifier(resolvedNature: ReturnType<typeof dex.natures.get> | null): number {
  if (resolvedNature?.exists && resolvedNature.plus === "spe") {
    return 1.1;
  }
  if (resolvedNature?.exists && resolvedNature.minus === "spe") {
    return 0.9;
  }
  return 1;
}

function buildMembers(inspection: RosterInspection): ResolvedMember[] {
  const members: ResolvedMember[] = [];
  for (const slot of inspection.slots) {
    if (slot.empty) {
      continue;
    }
    const unknownReferences: { field: string; reference: string; status: string }[] = [];
    const incompleteFields: string[] = [];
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

    const speciesResolved = slot.species?.status === "ok" ? slot.species : null;
    const selectedMega = slot.megaForm ?? null;
    const types = speciesResolved?.entry.types ?? [];
    const baseStats = speciesResolved?.entry.baseStats ?? null;
    const abilityResolved = slot.ability?.status === "resolved" ? slot.ability : null;
    const itemResolved = slot.item?.status === "resolved" ? slot.item : null;
    const resolvedMoves = slot.moves.flatMap((move) =>
      move.status === "resolved" && move.canonicalName && move.entry
        ? [{ name: move.canonicalName, entry: move.entry }]
        : [],
    );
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
    const resolvedNature =
      slot.nature?.status === "resolved" ? dex.natures.get(slot.nature.id) : null;
    const natureModifier = speedNatureModifier(resolvedNature);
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
    const megaComputedSpeed =
      selectedMega && resolvedNature?.exists && slot.nature?.status === "resolved"
        ? Math.floor((selectedMega.baseStats.spe + 20 + slot.statPoints.spe) * natureModifier)
        : null;
    members.push({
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
      megaForm: selectedMega
        ? {
            name: selectedMega.name,
            item: selectedMega.item,
            ability: selectedMega.ability,
            types: selectedMega.types,
            baseStats: selectedMega.baseStats,
            conditional: true,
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
                    conditional: true,
                    formulaNote:
                      "Conditional on Mega Evolution only; uses Mega base Speed with the same nature and native Spe SP, separate from base-form speed.",
                  }
                : null,
            note: "Conditional Mega profile only: types, ability, base stats, and speed apply after Mega Evolution with the matching held stone; the base member fields remain the pre-Mega profile.",
          }
        : null,
      unknownReferences,
      incompleteFields,
    });
  }
  return members;
}
function baseEvidence(member: ResolvedMember, role: string): string[] {
  return member.roles
    .filter((entry) => entry.role === role && entry.conditional !== true)
    .flatMap((entry) => entry.evidence);
}
function hasBaseRole(member: ResolvedMember, role: string): boolean {
  return baseEvidence(member, role).length > 0;
}
function buildTeamDefense(members: ResolvedMember[]) {
  const counts = new Map<string, number[]>();
  for (const type of typeNames) {
    counts.set(type, []);
  }
  for (const member of members) {
    if (member.types.length === 0) {
      continue;
    }
    const { byType } = getDefensiveMultipliers(member.types);
    for (const attacking of typeNames) {
      if ((byType[attacking] ?? 1) > 1) {
        counts.get(attacking)?.push(member.slot);
      }
    }
  }
  const weaknessCounts = [...counts.entries()]
    .filter(([, slots]) => slots.length > 0)
    .map(([type, slots]) => ({ type, count: slots.length, slots }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return {
    weaknessCounts,
    severeWeaknesses: weaknessCounts.filter((entry) => entry.count >= 3),
    clusteredWeaknesses: weaknessCounts.filter((entry) => entry.count >= 2),
  };
}
function buildTeamOffense(members: ResolvedMember[]) {
  const moveTypes = [...new Set(members.flatMap((member) => member.damagingMoveTypes))];
  if (moveTypes.length === 0) {
    return {
      resolvedMoveTypes: [],
      byType: {},
      superEffective: [],
      resisted: [],
      immune: [],
      neutral: [],
      coverageStatus: "unknown_no_resolved_damaging_moves",
      note: "No confirmed damaging move types; offensive coverage is unknown rather than neutral. Not a damage calculation.",
    };
  }
  const raw = getOffensiveMultipliers(moveTypes);
  return {
    resolvedMoveTypes: moveTypes,
    byType: raw.byType,
    ...groupOffensive(raw.byType),
    coverageStatus: "computed_from_actual_move_types",
    note: "Offensive coverage uses only the types of confirmed damaging moves; it is not a damage calculation.",
  };
}
function buildPairEvidence(members: ResolvedMember[]) {
  const pairs: Record<string, unknown>[] = [];
  for (let i = 0; i < members.length; i += 1) {
    for (let j = i + 1; j < members.length; j += 1) {
      const a = members[i];
      const b = members[j];
      const synergy: string[] = [];
      const anti: string[] = [];
      const kinds: string[] = [];
      if (a.types.length > 0 && b.types.length > 0) {
        const aDef = getDefensiveMultipliers(a.types).byType;
        const bDef = getDefensiveMultipliers(b.types).byType;
        const shared = typeNames.filter((type) => (aDef[type] ?? 1) > 1 && (bDef[type] ?? 1) > 1);
        if (shared.length > 0) {
          anti.push(`Shared weaknesses: ${shared.join(", ")}.`);
          kinds.push("shared_weakness");
        }
        const coveredByB = typeNames.filter(
          (type) => (aDef[type] ?? 1) > 1 && (bDef[type] ?? 1) < 1,
        );
        const coveredByA = typeNames.filter(
          (type) => (bDef[type] ?? 1) > 1 && (aDef[type] ?? 1) < 1,
        );
        if (coveredByB.length > 0) {
          synergy.push(
            `${b.species ?? `slot ${b.slot}`} resists or is immune to weaknesses of ${a.species ?? `slot ${a.slot}`}: ${coveredByB.join(", ")}.`,
          );
        }
        if (coveredByA.length > 0) {
          synergy.push(
            `${a.species ?? `slot ${a.slot}`} resists or is immune to weaknesses of ${b.species ?? `slot ${b.slot}`}: ${coveredByA.join(", ")}.`,
          );
        }
        if (coveredByA.length > 0 || coveredByB.length > 0) {
          kinds.push("type_synergy");
        }
      }
      for (const [member, partner] of [
        [a, b],
        [b, a],
      ] as const) {
        for (const role of ["speed_control", "redirection", "fake_out", "setup"]) {
          if (hasBaseRole(member, role)) {
            synergy.push(
              `Slot ${member.slot} brings base ${role} (${baseEvidence(member, role).join(", ")}) for slot ${partner.slot}.`,
            );
            kinds.push(`${role}_pair`);
          }
        }
      }
      const weatherA = a.weatherTypes;
      const weatherB = b.weatherTypes;
      if (weatherA.length > 0 && weatherB.length > 0) {
        const combinedWeather = [...new Set([...weatherA, ...weatherB])];
        if (combinedWeather.length > 1) {
          anti.push(
            `Weather conflict: slot ${a.slot} sets ${weatherA.join("/")} while slot ${b.slot} sets ${weatherB.join("/")}; these are different weather types and compete.`,
          );
          kinds.push("weather_conflict");
        } else {
          synergy.push(
            `Matching weather types: slots ${a.slot} and ${b.slot} both set ${weatherA.join("/")}; no weather-type conflict.`,
          );
          kinds.push("matching_weather");
        }
      }
      const conditionalMegaWeatherNotes: string[] = [];
      for (const [member, partner] of [
        [a, b],
        [b, a],
      ] as const) {
        if (member.conditionalMegaWeatherTypes.length > 0) {
          conditionalMegaWeatherNotes.push(
            `Slot ${member.slot} has conditional Mega weather type(s) ${member.conditionalMegaWeatherTypes.join("/")}; excluded from base weather evidence against slot ${partner.slot}.`,
          );
        }
      }
      if (synergy.length === 0 && anti.length === 0) {
        synergy.push(
          "No direct pair synergy or conflict flag from confirmed base types, moves, and abilities.",
        );
      }
      pairs.push({
        slots: [a.slot, b.slot],
        species: [a.species, b.species],
        kinds: [...new Set(kinds)],
        synergyEvidence: synergy,
        antiSynergyEvidence: anti,
        conditionalMegaWeatherNotes,
        hypothesis: true,
        note: "Pair evidence is a heuristic from confirmed base types/moves/abilities; conditional Mega weather/speed is tagged separately and is not treated as unconditional, not a battle simulation.",
      });
    }
  }
  return pairs;
}
function buildArchetypeHypotheses(members: ResolvedMember[]) {
  const hypotheses: {
    archetype: string;
    confidence: "hypothesis";
    evidence: string[];
    caveat: string;
  }[] = [];
  const withRole = (role: string) => members.filter((member) => hasBaseRole(member, role));
  const trickRoom = members.filter((member) =>
    baseEvidence(member, "speed_control").includes("Trick Room"),
  );
  if (trickRoom.length > 0) {
    const slow = members.filter((member) => (member.speed?.computedSpeed ?? 999) <= 80);
    hypotheses.push({
      archetype: "Trick Room mode",
      confidence: "hypothesis",
      evidence: [
        `Trick Room on slot${trickRoom.length === 1 ? "" : "s"} ${trickRoom.map((m) => m.slot).join(", ")}.`,
        ...(slow.length > 0
          ? [`Computed Speed <= 80 on slots ${slow.map((m) => m.slot).join(", ")}.`]
          : []),
      ],
      caveat:
        "Speed estimates assume level 50 and fixed 31 IVs; verify set direction and opponent speed tiers.",
    });
  }
  const tailwind = members.filter((member) =>
    baseEvidence(member, "speed_control").includes("Tailwind"),
  );
  if (tailwind.length > 0) {
    hypotheses.push({
      archetype: "Tailwind offense",
      confidence: "hypothesis",
      evidence: [
        `Tailwind on slot${tailwind.length === 1 ? "" : "s"} ${tailwind.map((m) => m.slot).join(", ")}.`,
      ],
      caveat: "Tailwind uptime and lead pairings are not simulated.",
    });
  }
  const weather = withRole("weather_setter");
  if (weather.length > 0) {
    hypotheses.push({
      archetype: "Weather mode",
      confidence: "hypothesis",
      evidence: weather.map(
        (member) => `Slot ${member.slot}: ${baseEvidence(member, "weather_setter").join(", ")}.`,
      ),
      caveat:
        "Weather interactions are inferred from confirmed ability/move names only; uptime and matchups are not simulated.",
    });
  }
  const setupCount = withRole("setup").length;
  const speedCount = withRole("speed_control").length;
  const offensiveCount = withRole("offensive_pressure").length;
  if (setupCount >= 1 && (speedCount >= 1 || offensiveCount >= 2)) {
    hypotheses.push({
      archetype: "Hyper offense",
      confidence: "hypothesis",
      evidence: [
        `Setup on ${setupCount} member(s); speed control on ${speedCount}; offensive pressure on ${offensiveCount}.`,
      ],
      caveat:
        "Archetype label is a hypothesis from confirmed roles, not a simulated matchup claim.",
    });
  }
  if (hypotheses.length === 0 && members.length > 0) {
    hypotheses.push({
      archetype: "Balance / Goodstuffs (tentative)",
      confidence: "hypothesis",
      evidence: [
        "No dominant weather, Trick Room, Tailwind, or setup signal was detected in confirmed moves and abilities.",
      ],
      caveat: "Hypothesis only; set directions may be incomplete.",
    });
  }
  return hypotheses;
}
function buildWinConditions(members: ResolvedMember[]) {
  const conditions: { name: string; hypothesis: true; evidence: string[]; caveat: string }[] = [];
  const damagingMembers = members.filter((member) => member.damagingMoveTypes.length > 0);
  if (damagingMembers.length === 0) {
    return conditions;
  }
  for (const member of members) {
    const setup = baseEvidence(member, "setup");
    if (setup.length > 0 && member.damagingMoveTypes.length > 0) {
      conditions.push({
        name: `Setup pressure from ${member.species ?? `slot ${member.slot}`}`,
        hypothesis: true,
        evidence: [
          ...setup.map((entry) => `Setup ${entry}`),
          ...member.damagingMoveNames.map((move) => `Confirmed damage option ${move}`),
        ],
        caveat:
          "Win-condition hypothesis requires confirmed damaging moves; status-only setup is not counted. Not a damage or sweep guarantee.",
      });
    }
  }
  const trickRoom = members.filter((member) =>
    baseEvidence(member, "speed_control").includes("Trick Room"),
  );
  if (trickRoom.length > 0) {
    conditions.push({
      name: "Trick Room turn-order control",
      hypothesis: true,
      evidence: [`Trick Room on slot ${trickRoom[0].slot}.`],
      caveat: "Hypothesis from confirmed move only; speed interactions are not simulated.",
    });
  }
  const tailwind = members.filter((member) =>
    baseEvidence(member, "speed_control").includes("Tailwind"),
  );
  if (tailwind.length > 0) {
    conditions.push({
      name: "Tailwind speed pressure",
      hypothesis: true,
      evidence: [`Tailwind on slot ${tailwind[0].slot}.`],
      caveat: "Hypothesis from confirmed move only; board states are not simulated.",
    });
  }
  const spread = members.filter((member) => baseEvidence(member, "spread_damage").length > 0);
  if (spread.length > 0) {
    conditions.push({
      name: "Spread-damage pressure",
      hypothesis: true,
      evidence: spread.flatMap((member) =>
        baseEvidence(member, "spread_damage").map((move) => `Slot ${member.slot}: ${move}`),
      ),
      caveat: "Hypothesis from confirmed spread-target moves; no damage is computed.",
    });
  }
  if (conditions.length === 0) {
    conditions.push({
      name: "Confirmed damaging-move pressure",
      hypothesis: true,
      evidence: damagingMembers.flatMap((member) =>
        member.damagingMoveNames.map((move) => `Slot ${member.slot}: ${move}`),
      ),
      caveat:
        "Win-condition hypothesis from confirmed damaging moves only; not a damage or sweep guarantee.",
    });
  }
  return conditions;
}
type BringFourSubset = {
  slots: number[];
  species: (string | null)[];
  score: number;
  breakdown: Record<string, unknown>;
  reasons: string[];
  caveats: string[];
};
function scoreBringFour(subset: ResolvedMember[]): BringFourSubset {
  const defenseCounts = new Map<string, number>();
  for (const member of subset) {
    if (member.types.length === 0) {
      continue;
    }
    const { byType } = getDefensiveMultipliers(member.types);
    for (const type of typeNames) {
      if ((byType[type] ?? 1) > 1) {
        defenseCounts.set(type, (defenseCounts.get(type) ?? 0) + 1);
      }
    }
  }
  let weaknessPenalty = 0;
  const clustered: string[] = [];
  for (const [type, count] of defenseCounts) {
    if (count >= 2) {
      weaknessPenalty += 2;
      clustered.push(type);
    }
    if (count >= 3) {
      weaknessPenalty += 4;
    }
  }
  const moveTypes = [...new Set(subset.flatMap((member) => member.damagingMoveTypes))];
  let uncoveredTypes: string[] = [];
  let uncoveredPenalty = 0;
  if (moveTypes.length > 0) {
    const { byType } = getOffensiveMultipliers(moveTypes);
    const groups = groupOffensive(byType);
    uncoveredTypes = [...groups.neutral, ...groups.resisted, ...groups.immune];
    uncoveredPenalty = uncoveredTypes.length;
  }
  const speedControlBonus = subset.some((member) => hasBaseRole(member, "speed_control")) ? 3 : 0;
  const fakeOutBonus = subset.some((member) => hasBaseRole(member, "fake_out")) ? 1 : 0;
  const redirectionBonus = subset.some((member) => hasBaseRole(member, "redirection")) ? 1 : 0;
  const setupBonus = subset.some((member) => hasBaseRole(member, "setup")) ? 1 : 0;
  const spreadDamageBonus = subset.some((member) => hasBaseRole(member, "spread_damage")) ? 1 : 0;
  const score =
    speedControlBonus +
    fakeOutBonus +
    redirectionBonus +
    setupBonus +
    spreadDamageBonus -
    weaknessPenalty -
    uncoveredPenalty;
  const reasons: string[] = [];
  if (speedControlBonus > 0) {
    reasons.push("Includes at least one confirmed speed-control member.");
  }
  if (fakeOutBonus > 0) {
    reasons.push("Includes Fake Out pressure.");
  }
  if (redirectionBonus > 0) {
    reasons.push("Includes redirection support.");
  }
  if (setupBonus > 0) {
    reasons.push("Includes setup pressure.");
  }
  if (spreadDamageBonus > 0) {
    reasons.push("Includes spread-damage pressure.");
  }
  const caveats: string[] = [];
  if (clustered.length > 0) {
    caveats.push(`Multiple members weak to: ${clustered.join(", ")}.`);
  }
  if (moveTypes.length === 0) {
    caveats.push(
      "No confirmed damaging move types; offensive coverage penalty was skipped as unknown.",
    );
  } else if (uncoveredTypes.length > 0) {
    caveats.push(
      `No confirmed damaging move type hits these types super-effectively: ${uncoveredTypes.join(", ")}.`,
    );
  }
  caveats.push(
    "Heuristic subset ranking only; no battle simulation or computed damage. Conditional Mega speed/weather abilities are excluded from base scoring; see member megaForm profiles and tagged conditional roles. One-Mega-per-battle limits are not modeled or asserted as source-verified.",
  );
  return {
    slots: subset.map((member) => member.slot),
    species: subset.map((member) => member.species),
    score,
    breakdown: {
      speedControlBonus,
      fakeOutBonus,
      redirectionBonus,
      setupBonus,
      spreadDamageBonus,
      weaknessPenalty,
      uncoveredTypesPenalty: uncoveredPenalty,
      uncoveredTypes,
    },
    reasons,
    caveats,
  };
}
function combinations<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  const current: T[] = [];
  const walk = (start: number) => {
    if (current.length === size) {
      result.push([...current]);
      return;
    }
    for (let index = start; index < items.length; index += 1) {
      current.push(items[index]);
      walk(index + 1);
      current.pop();
    }
  };
  walk(0);
  return result;
}
function buildDoublesBringFour(members: ResolvedMember[]) {
  const resolvedMembers = members.filter(
    (member) => member.species !== null && member.baseStats !== null,
  );
  if (resolvedMembers.length < 4) {
    return {
      status: "insufficient_members",
      populated: members.length,
      resolvedSpeciesCount: resolvedMembers.length,
      required: 4,
      topModes: [],
      message:
        "Doubles bring-four analysis requires at least 4 populated roster slots with resolved species in the package reference dataset; unresolved species are excluded from scored modes.",
    };
  }
  const subsets = combinations(resolvedMembers, 4)
    .map((subset) => scoreBringFour(subset))
    .sort((a, b) => b.score - a.score || a.slots.join(",").localeCompare(b.slots.join(",")));
  return {
    status: "available",
    populated: members.length,
    resolvedSpeciesCount: resolvedMembers.length,
    required: 4,
    totalCombinations: subsets.length,
    topModes: subsets.slice(0, 3),
    methodNote:
      "Guarded doubles bring-four heuristic over 4-member subsets from actual base types/moves/abilities; unresolved species are excluded and conditional Mega speed/weather abilities are not counted as base bonuses; output is limited to the top 3 subsets and is not a battle simulation or damage calculation. One-Mega-per-battle restrictions or other viability-skill rules are not asserted as source-verified.",
  };
}
function buildSinglesAnalysis(members: ResolvedMember[]) {
  const present = (role: string) =>
    members
      .filter((member) => hasBaseRole(member, role))
      .map((member) => ({
        slot: member.slot,
        species: member.species,
        evidence: baseEvidence(member, role),
      }));
  const hazards = present("hazard_setter");
  const pivots = present("pivot");
  const statusPressure = present("status_pressure");
  return {
    status: "available",
    methodNote:
      "Singles analysis lists confirmed hazard, pivot, and status tools from actual moves; it does not use doubles bring-four assumptions and does not compute damage.",
    hazards: {
      present: hazards,
      gapNote:
        hazards.length === 0
          ? "No confirmed entry-hazard move is present in populated slots."
          : "Confirmed hazard tools listed; hazard impact is not simulated.",
    },
    pivots: {
      present: pivots,
      gapNote:
        pivots.length === 0
          ? "No confirmed pivot move is present in populated slots."
          : "Confirmed pivot tools listed; switch dynamics are not simulated.",
    },
    statusPressure: {
      present: statusPressure,
      gapNote:
        statusPressure.length === 0
          ? "No confirmed status-pressure move is present in populated slots."
          : "Confirmed status tools listed; status interactions are not simulated.",
    },
  };
}

export async function analyzeTeamStructure(
  context: { roster: Roster; battleFormat: BattleFormat },
  options: {
    resolver?: ReferenceResolver;
    resolutionTimeoutMs?: number;
    resolutionDeadlineMs?: number;
    maxConcurrentResolutions?: number;
    resolutionConcurrency?: number;
    resolutionNow?: () => number;
  } = {},
) {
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
  const members = buildMembers(inspection);
  const meta = createResultMeta(
    [
      "Team analysis is derived only from the server-bound roster snapshot and installed package-backed @pkmn reference dataset.",
      "Roles, archetypes, pair evidence, win conditions, and bring-four subsets are transparent heuristics or hypotheses from confirmed data.",
      "Speed values use level 50, fixed 31 IVs, and native SP (0-32 per stat, 66 total): floor((baseSpeed + 20 + Spe SP) * nature modifier). Traditional EV math is not used. Unresolved natures yield unknown speed instead of assuming neutral.",
      "Conditional Mega-derived weather and speed abilities remain in conditional Mega profiles and tagged roles; they are excluded from base weather conflict evidence and base bring-four scoring.",
    ],
    [
      "No battle simulation or computed damage is performed; do not treat heuristic scores as damage or win-probability estimates.",
      "Missing or unresolved references are reported explicitly and make related conclusions unknown or incomplete.",
      "Doubles bring-four analysis is gated to at least 4 populated slots; singles reports hazards/pivots/status instead and never reuses doubles bring-four logic.",
    ],
  );
  return {
    status: "ok",
    battleFormat: context.battleFormat,
    populatedSlots: members.map((member) => member.slot),
    emptySlots: inspection.slots.filter((slot) => slot.empty).map((slot) => slot.slot),
    complete: members.length === 6,
    partial: members.length < 6,
    populationNote:
      members.length < 6
        ? `Roster is partial: ${members.length}/6 slots populated; analysis covers confirmed slots only.`
        : "Roster has 6 populated slots; incomplete or unresolved fields are still reported.",
    members,
    speedTiers: members
      .filter((member) => member.speed !== null)
      .sort((a, b) => (b.speed?.computedSpeed ?? 0) - (a.speed?.computedSpeed ?? 0))
      .map((member) => ({
        slot: member.slot,
        species: member.species,
        computedSpeed: member.speed?.computedSpeed ?? null,
        baseSpeed: member.speed?.baseSpeed ?? null,
        spePoints: member.speed?.spePoints ?? null,
        nature: member.speed?.nature ?? null,
        formulaNote: member.speed?.formulaNote ?? null,
      })),
    teamDefensiveProfile: buildTeamDefense(members),
    teamOffensiveCoverage: buildTeamOffense(members),
    roleSummary: members.map((member) => ({
      slot: member.slot,
      species: member.species,
      roles: member.roles,
      abilityImmunities: member.abilityName ? describeAbilityImmunity(member.abilityName) : null,
      megaForm: member.megaForm,
    })),
    megaCandidates: members
      .filter((member) => member.megaForm !== null)
      .map((member) => ({
        slot: member.slot,
        species: member.species,
        megaForm: member.megaForm,
        item: member.itemName,
      })),
    archetypeHypotheses: buildArchetypeHypotheses(members),
    pairEvidence: buildPairEvidence(members),
    winConditions: buildWinConditions(members),
    formatAnalysis:
      context.battleFormat === "doubles"
        ? { format: "doubles", bringFour: buildDoublesBringFour(members) }
        : {
            format: "singles",
            bringFour: {
              status: "not_applicable",
              reason: "Singles is 6v6; bring-four analysis applies to 4v4 doubles only.",
            },
            singlesAnalysis: buildSinglesAnalysis(members),
          },
    unknownReferences: members.flatMap((member) =>
      member.unknownReferences.map((reference) => ({ slot: member.slot, ...reference })),
    ),
    issues: inspection.issues,
    meta,
  };
}

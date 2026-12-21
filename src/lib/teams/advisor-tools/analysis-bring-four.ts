import { typeNames } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  getDefensiveMultipliers,
  getOffensiveMultipliers,
  groupOffensive,
} from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";
import {
  hasBaseRole,
  type ResolvedMember,
} from "#vgclaw/lib/teams/advisor-tools/analysis-members.ts";

type BringFourSubset = {
  slots: number[];
  species: (string | null)[];
  score: number;
  breakdown: Record<string, unknown>;
  reasons: string[];
  caveats: string[];
};

function computeSubsetDefensePenalty(subset: ResolvedMember[]) {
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
  return { weaknessPenalty, clustered };
}

function computeSubsetUncovered(subset: ResolvedMember[]) {
  const moveTypes = [...new Set(subset.flatMap((member) => member.damagingMoveTypes))];
  let uncoveredTypes: string[] = [];
  let uncoveredPenalty = 0;
  if (moveTypes.length > 0) {
    const { byType } = getOffensiveMultipliers(moveTypes);
    const groups = groupOffensive(byType);
    uncoveredTypes = [...groups.neutral, ...groups.resisted, ...groups.immune];
    uncoveredPenalty = uncoveredTypes.length;
  }
  return { moveTypes, uncoveredTypes, uncoveredPenalty };
}

function computeSubsetBonuses(subset: ResolvedMember[]) {
  return {
    speedControlBonus: subset.some((member) => hasBaseRole(member, "speed_control")) ? 3 : 0,
    fakeOutBonus: subset.some((member) => hasBaseRole(member, "fake_out")) ? 1 : 0,
    redirectionBonus: subset.some((member) => hasBaseRole(member, "redirection")) ? 1 : 0,
    setupBonus: subset.some((member) => hasBaseRole(member, "setup")) ? 1 : 0,
    spreadDamageBonus: subset.some((member) => hasBaseRole(member, "spread_damage")) ? 1 : 0,
  };
}

function buildSubsetReasons(bonuses: ReturnType<typeof computeSubsetBonuses>): string[] {
  const reasons: string[] = [];
  if (bonuses.speedControlBonus > 0) {
    reasons.push("Includes at least one confirmed speed-control member.");
  }
  if (bonuses.fakeOutBonus > 0) {
    reasons.push("Includes Fake Out pressure.");
  }
  if (bonuses.redirectionBonus > 0) {
    reasons.push("Includes redirection support.");
  }
  if (bonuses.setupBonus > 0) {
    reasons.push("Includes setup pressure.");
  }
  if (bonuses.spreadDamageBonus > 0) {
    reasons.push("Includes spread-damage pressure.");
  }
  return reasons;
}

function buildSubsetCaveats(
  clustered: string[],
  moveTypes: string[],
  uncoveredTypes: string[],
): string[] {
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
  return caveats;
}

function scoreBringFour(subset: ResolvedMember[]): BringFourSubset {
  const { weaknessPenalty, clustered } = computeSubsetDefensePenalty(subset);
  const { moveTypes, uncoveredTypes, uncoveredPenalty } = computeSubsetUncovered(subset);
  const bonuses = computeSubsetBonuses(subset);
  const score =
    bonuses.speedControlBonus +
    bonuses.fakeOutBonus +
    bonuses.redirectionBonus +
    bonuses.setupBonus +
    bonuses.spreadDamageBonus -
    weaknessPenalty -
    uncoveredPenalty;
  const reasons = buildSubsetReasons(bonuses);
  const caveats = buildSubsetCaveats(clustered, moveTypes, uncoveredTypes);
  return {
    slots: subset.map((member) => member.slot),
    species: subset.map((member) => member.species),
    score,
    breakdown: {
      speedControlBonus: bonuses.speedControlBonus,
      fakeOutBonus: bonuses.fakeOutBonus,
      redirectionBonus: bonuses.redirectionBonus,
      setupBonus: bonuses.setupBonus,
      spreadDamageBonus: bonuses.spreadDamageBonus,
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

export function buildDoublesBringFour(members: ResolvedMember[]) {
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

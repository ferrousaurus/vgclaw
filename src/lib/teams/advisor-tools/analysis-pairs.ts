import { typeNames } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { getDefensiveMultipliers } from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";
import {
  baseEvidence,
  hasBaseRole,
  type ResolvedMember,
} from "#vgclaw/lib/teams/advisor-tools/analysis-members.ts";

function collectTypePairEvidence(
  a: ResolvedMember,
  b: ResolvedMember,
  synergy: string[],
  anti: string[],
  kinds: string[],
) {
  if (a.types.length > 0 && b.types.length > 0) {
    const aDef = getDefensiveMultipliers(a.types).byType;
    const bDef = getDefensiveMultipliers(b.types).byType;
    const shared = typeNames.filter((type) => (aDef[type] ?? 1) > 1 && (bDef[type] ?? 1) > 1);
    if (shared.length > 0) {
      anti.push(`Shared weaknesses: ${shared.join(", ")}.`);
      kinds.push("shared_weakness");
    }
    const coveredByB = typeNames.filter((type) => (aDef[type] ?? 1) > 1 && (bDef[type] ?? 1) < 1);
    const coveredByA = typeNames.filter((type) => (bDef[type] ?? 1) > 1 && (aDef[type] ?? 1) < 1);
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
}

function collectRolePairEvidence(
  a: ResolvedMember,
  b: ResolvedMember,
  synergy: string[],
  kinds: string[],
) {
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
}

function collectWeatherPairEvidence(
  a: ResolvedMember,
  b: ResolvedMember,
  synergy: string[],
  anti: string[],
  kinds: string[],
) {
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
}

function collectConditionalMegaWeatherNotes(a: ResolvedMember, b: ResolvedMember): string[] {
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
  return conditionalMegaWeatherNotes;
}

function buildPairEvidenceForMembers(a: ResolvedMember, b: ResolvedMember) {
  const synergy: string[] = [];
  const anti: string[] = [];
  const kinds: string[] = [];
  collectTypePairEvidence(a, b, synergy, anti, kinds);
  collectRolePairEvidence(a, b, synergy, kinds);
  collectWeatherPairEvidence(a, b, synergy, anti, kinds);
  const conditionalMegaWeatherNotes = collectConditionalMegaWeatherNotes(a, b);
  if (synergy.length === 0 && anti.length === 0) {
    synergy.push(
      "No direct pair synergy or conflict flag from confirmed base types, moves, and abilities.",
    );
  }
  return {
    slots: [a.slot, b.slot],
    species: [a.species, b.species],
    kinds: [...new Set(kinds)],
    synergyEvidence: synergy,
    antiSynergyEvidence: anti,
    conditionalMegaWeatherNotes,
    hypothesis: true,
    note: "Pair evidence is a heuristic from confirmed base types/moves/abilities; conditional Mega weather/speed is tagged separately and is not treated as unconditional, not a battle simulation.",
  };
}

export function buildPairEvidence(members: ResolvedMember[]) {
  const pairs: Record<string, unknown>[] = [];
  for (let i = 0; i < members.length; i += 1) {
    for (let j = i + 1; j < members.length; j += 1) {
      const a = members[i];
      const b = members[j];
      pairs.push(buildPairEvidenceForMembers(a, b));
    }
  }
  return pairs;
}

export function buildArchetypeHypotheses(members: ResolvedMember[]) {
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
  const speedControlEvidence = new Map(
    members.map((member) => [member, new Set(baseEvidence(member, "speed_control"))] as const),
  );
  const tailwind = members.filter(
    (member) => speedControlEvidence.get(member)?.has("Tailwind") ?? false,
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

export function buildWinConditions(members: ResolvedMember[]) {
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
  const speedControlEvidence = new Map(
    members.map((member) => [member, new Set(baseEvidence(member, "speed_control"))] as const),
  );
  const tailwind = members.filter(
    (member) => speedControlEvidence.get(member)?.has("Tailwind") ?? false,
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

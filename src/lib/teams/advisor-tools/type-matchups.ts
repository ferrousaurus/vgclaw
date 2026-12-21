import {
  abilitiesByKey,
  typeChart,
  typeNames,
  type PokemonType,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";

export const abilityImmunityCaveats = [
  "Ability immunities come from a small local table of type-immunity abilities and are reported separately from type-chart multipliers.",
  "The table does not model condition-based immunities (for example sound-based or status-move immunity), item effects, move effects, weather, or abilities absent from the table.",
];
export const abilityTypeImmunities: Record<string, PokemonType[]> = {
  Levitate: ["Ground"],
  Eelevate: ["Ground"],
  "Earth Eater": ["Ground"],
  "Flash Fire": ["Fire"],
  "Well-Baked Body": ["Fire"],
  "Water Absorb": ["Water"],
  "Dry Skin": ["Water"],
  "Storm Drain": ["Water"],
  "Volt Absorb": ["Electric"],
  "Lightning Rod": ["Electric"],
  "Motor Drive": ["Electric"],
  "Sap Sipper": ["Grass"],
};
const knownTypes = new Set<string>(typeNames);

export function isKnownType(value: string): value is PokemonType {
  return knownTypes.has(value);
}

export function getTypeMultiplier(attackingType: string, defendingType: string): number | null {
  if (!isKnownType(attackingType) || !isKnownType(defendingType)) {
    return null;
  }
  return typeChart[attackingType]?.[defendingType] ?? 1;
}

export function getDefensiveMultipliers(defendingTypes: string[]): {
  byType: Record<string, number>;
  unknownTypes: string[];
} {
  const unknownTypes = defendingTypes.filter((type) => !isKnownType(type));
  const byType: Record<string, number> = {};
  for (const attacking of typeNames) {
    let multiplier = 1;
    let knownDefenders = 0;
    for (const defending of defendingTypes) {
      const value = getTypeMultiplier(attacking, defending);
      if (value === null) {
        continue;
      }
      knownDefenders += 1;
      multiplier *= value;
    }
    if (knownDefenders > 0) {
      byType[attacking] = multiplier;
    }
  }
  return { byType, unknownTypes };
}

export type OffensiveCoverageStatus = "computed" | "unknown_no_known_attack_types";

export function getOffensiveMultipliers(attackingTypes: string[]): {
  byType: Record<string, number>;
  unknownTypes: string[];
  coverageStatus: OffensiveCoverageStatus;
} {
  const unknownTypes = attackingTypes.filter((type) => !isKnownType(type));
  const knownAttackers = attackingTypes.filter((type): type is PokemonType => isKnownType(type));
  if (knownAttackers.length === 0) {
    return { byType: {}, unknownTypes, coverageStatus: "unknown_no_known_attack_types" };
  }
  const byType: Record<string, number> = {};
  for (const defending of typeNames) {
    let best = 0;
    for (const attacking of knownAttackers) {
      const value = getTypeMultiplier(attacking, defending) ?? 1;
      if (value > best) {
        best = value;
      }
    }
    byType[defending] = best;
  }
  return { byType, unknownTypes, coverageStatus: "computed" };
}

export function groupExtended(byType: Record<string, number>): {
  weaknesses: PokemonType[];
  resistances: PokemonType[];
  immunities: PokemonType[];
  neutral: PokemonType[];
} {
  const weaknesses: PokemonType[] = [];
  const resistances: PokemonType[] = [];
  const immunities: PokemonType[] = [];
  const neutral: PokemonType[] = [];
  for (const type of typeNames) {
    const value = byType[type];
    if (value === undefined) {
      continue;
    }
    if (value > 1) {
      weaknesses.push(type);
    } else if (value === 0) {
      immunities.push(type);
    } else if (value < 1) {
      resistances.push(type);
    } else {
      neutral.push(type);
    }
  }
  return { weaknesses, resistances, immunities, neutral };
}

export function groupOffensive(byType: Record<string, number>): {
  superEffective: PokemonType[];
  resisted: PokemonType[];
  immune: PokemonType[];
  neutral: PokemonType[];
} {
  const superEffective: PokemonType[] = [];
  const resisted: PokemonType[] = [];
  const immune: PokemonType[] = [];
  const neutral: PokemonType[] = [];
  for (const type of typeNames) {
    const value = byType[type];
    if (value === undefined) {
      continue;
    }
    if (value > 1) {
      superEffective.push(type);
    } else if (value === 0) {
      immune.push(type);
    } else if (value < 1) {
      resisted.push(type);
    } else {
      neutral.push(type);
    }
  }
  return { superEffective, resisted, immune, neutral };
}

export function formatMultiplier(value: number): string {
  if (value === 0) {
    return "0x";
  }
  if (value === 0.25) {
    return "1/4x";
  }
  if (value === 0.5) {
    return "1/2x";
  }
  if (value === 1) {
    return "1x";
  }
  if (value === 2) {
    return "2x";
  }
  if (value === 4) {
    return "4x";
  }
  return `${value}x`;
}

export function describeAbilityImmunity(abilityName: string): {
  ability: string;
  inReferenceSnapshot: boolean;
  recognized: boolean;
  immuneTypes: PokemonType[];
  knownEffect?: string;
  caveats: string[];
} {
  const entry = abilitiesByKey[abilityName];
  const immuneTypes = abilityTypeImmunities[abilityName] ?? [];
  return {
    ability: abilityName,
    inReferenceSnapshot: entry !== undefined,
    recognized: immuneTypes.length > 0,
    immuneTypes: [...immuneTypes],
    ...(entry ? { knownEffect: entry.effect } : {}),
    caveats: [...abilityImmunityCaveats],
  };
}

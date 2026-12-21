import {
  abilitiesByKey,
  movesByKey,
  type AbilityEntry,
  type BaseStats,
  type ItemEntry,
  type MegaEntry,
  type MoveEntry,
  type PokemonEntry,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import { normalizeName } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { buildRoleCandidateSets } from "#vgclaw/lib/teams/advisor-tools/role-request-sets.ts";
import {
  hazardControlMoves,
  hazardMoves,
  pivotMoves,
  protectMoves,
  redirectionMoves,
  roleKeywords,
  setupMoves,
  speedControlMoves,
  statusPressureMoves,
  terrainSetterAbilities,
  terrainSetterMoves,
  weatherAbilityTypes,
  weatherSetterAbilities,
  weatherSetterMoves,
} from "#vgclaw/lib/teams/advisor-tools/role-taxonomy.ts";

export {
  hazardControlMoves,
  hazardMoves,
  pivotMoves,
  protectMoves,
  redirectionMoves,
  setupMoves,
  speedControlMoves,
  statusPressureMoves,
  terrainSetterAbilities,
  terrainSetterMoves,
  weatherAbilityTypes,
  weatherMoveTypes,
  weatherSetterAbilities,
  weatherSetterMoves,
  type WeatherType,
} from "#vgclaw/lib/teams/advisor-tools/role-taxonomy.ts";

export function isSpreadDamagingMove(move: MoveEntry | undefined): boolean {
  if (move === undefined || move.category === "Status") {
    return false;
  }
  const compactTarget = (move.target ?? "").toLowerCase().replaceAll(/[^a-z]/g, "");
  return (
    compactTarget === "alladjacent" ||
    compactTarget === "alladjacentfoes" ||
    compactTarget === "alladjacentopponents" ||
    compactTarget === "allopponents" ||
    compactTarget === "allfoes" ||
    compactTarget === "allpokemon" ||
    compactTarget === "allothers" ||
    compactTarget === "all"
  );
}
function matchingMoves(moveNames: string[], set: Set<string>): string[] {
  return moveNames.filter((name) => set.has(name));
}

export function getCapabilities(entry: PokemonEntry) {
  const learnset = entry.moves;
  const megaForms = entry.mega ?? [];
  const conditionalMegaAbilities = megaForms.map((mega) => {
    const weather = weatherAbilityTypes[mega.ability];
    return {
      name: mega.ability,
      megaName: mega.name,
      item: mega.item,
      types: [...mega.types],
      conditional: true as const,
      ...(weather ? { weatherType: weather } : {}),
      evidence: `${mega.name} ability ${mega.ability}${weather ? ` (${weather} weather)` : ""} (conditional on holding ${mega.item} and Mega Evolution)`,
    };
  });
  return {
    speedControlMoves: matchingMoves(learnset, speedControlMoves),
    speedModifierAbilities: entry.abilities.filter(
      (name) => abilitiesByKey[name]?.speedModifier !== undefined,
    ),
    conditionalMegaSpeedModifierAbilities: conditionalMegaAbilities.filter(
      (mega) => abilitiesByKey[mega.name]?.speedModifier !== undefined,
    ),
    redirectionMoves: matchingMoves(learnset, redirectionMoves),
    setupMoves: matchingMoves(learnset, setupMoves),
    protectMoves: matchingMoves(learnset, protectMoves),
    pivotMoves: matchingMoves(learnset, pivotMoves),
    hazardMoves: matchingMoves(learnset, hazardMoves),
    hazardControlMoves: matchingMoves(learnset, hazardControlMoves),
    statusPressureMoves: matchingMoves(learnset, statusPressureMoves),
    weatherMoves: matchingMoves(learnset, weatherSetterMoves),
    terrainMoves: matchingMoves(learnset, terrainSetterMoves),
    spreadMoves: learnset.filter((name) => isSpreadDamagingMove(movesByKey[name])),
    fakeOut: learnset.includes("Fake Out"),
    intimidate: entry.abilities.includes("Intimidate"),
    weatherAbilities: entry.abilities.filter((name) => weatherSetterAbilities.has(name)),
    terrainAbilities: entry.abilities.filter((name) => terrainSetterAbilities.has(name)),
    megaAbilities: megaForms.map((mega) => mega.ability),
    conditionalMegaAbilities,
  };
}

export type Capabilities = ReturnType<typeof getCapabilities>;

type AddRole = (
  role: string,
  evidence: string[],
  hypothesis?: boolean,
  conditional?: boolean,
) => void;

function addMegaFormRoles(mega: MegaEntry, add: AddRole) {
  const megaAbilityName = mega.ability;
  const megaAbility = abilitiesByKey[megaAbilityName];
  if (megaAbility?.speedModifier !== undefined) {
    add(
      "speed_control",
      [
        `${mega.name} ability ${megaAbilityName} speedModifier ${megaAbility.speedModifier} (conditional on Mega Evolution)`,
      ],
      true,
      true,
    );
  }
  const megaWeatherType = weatherAbilityTypes[megaAbilityName];
  if (weatherSetterAbilities.has(megaAbilityName)) {
    add(
      "weather_setter",
      [
        `${mega.name} ability ${megaAbilityName} (${megaWeatherType ?? "weather"}) (conditional on Mega Evolution)`,
      ],
      true,
      true,
    );
  }
  if (terrainSetterAbilities.has(megaAbilityName)) {
    add(
      "terrain_setter",
      [`${mega.name} ability ${megaAbilityName} (conditional on Mega Evolution)`],
      true,
      true,
    );
  }
  if (megaAbilityName === "Intimidate") {
    add(
      "intimidate",
      [`${mega.name} ability Intimidate (conditional on Mega Evolution)`],
      false,
      true,
    );
  }
}

function addAttackerRoles(
  input: { species: PokemonEntry; moves: { name: string; entry: MoveEntry }[] },
  add: AddRole,
) {
  const damaging = input.moves.filter((move) => move.entry.category !== "Status");
  const physical = damaging.filter((move) => move.entry.category === "Physical");
  const special = damaging.filter((move) => move.entry.category === "Special");
  if (physical.length > 0 && physical.length >= special.length) {
    add(
      "physical_attacker",
      physical.map((move) => move.name),
    );
  }
  if (special.length > 0 && special.length > physical.length) {
    add(
      "special_attacker",
      special.map((move) => move.name),
    );
  }
  const stats = input.species.baseStats;
  if (stats.atk >= 100 || stats.spa >= 100) {
    add("offensive_pressure", [`base Atk ${stats.atk}`, `base SpA ${stats.spa}`]);
  }
  if (defensiveScore(stats) >= 270) {
    add("bulky", [`base HP+Def+SpD ${defensiveScore(stats)}`]);
  }
  const priority = damaging.filter((move) => (move.entry.priority ?? 0) > 0);
  if (priority.length > 0) {
    add(
      "priority",
      priority.map((move) => `${move.name} priority ${move.entry.priority ?? 0}`),
    );
  }
}

export type MemberRole = {
  role: string;
  evidence: string[];
  hypothesis: boolean;
  conditional?: true;
};

export function inferMemberRoles(input: {
  species: PokemonEntry;
  ability?: AbilityEntry;
  abilityName?: string;
  item?: ItemEntry;
  moves: { name: string; entry: MoveEntry }[];
  megaForm?: MegaEntry | null;
}): MemberRole[] {
  const roles: MemberRole[] = [];
  const moveNames = input.moves.map((move) => move.name);
  const add = (role: string, evidence: string[], hypothesis = true, conditional = false) => {
    if (evidence.length > 0) {
      roles.push({
        role,
        evidence,
        hypothesis,
        ...(conditional ? { conditional: true as const } : {}),
      });
    }
  };
  add("speed_control", matchingMoves(moveNames, speedControlMoves));
  if (input.ability?.speedModifier !== undefined && input.abilityName) {
    add("speed_control", [`${input.abilityName} speedModifier ${input.ability.speedModifier}`]);
  }
  if (input.item?.speedModifier !== undefined && input.item.category === "Hold Item") {
    add("speed_control", [`${input.item.category} speedModifier ${input.item.speedModifier}`]);
  }
  add("fake_out", moveNames.includes("Fake Out") ? ["Fake Out"] : []);
  add("redirection", matchingMoves(moveNames, redirectionMoves));
  add("setup", matchingMoves(moveNames, setupMoves));
  add(
    "spread_damage",
    moveNames.filter((name) => isSpreadDamagingMove(movesByKey[name])),
  );
  add("protect", matchingMoves(moveNames, protectMoves));
  add("pivot", matchingMoves(moveNames, pivotMoves));
  add("hazard_setter", matchingMoves(moveNames, hazardMoves));
  add("hazard_control", matchingMoves(moveNames, hazardControlMoves));
  add("status_pressure", matchingMoves(moveNames, statusPressureMoves));
  const actualAbilityName = input.abilityName ?? "";
  const actualWeatherType = weatherAbilityTypes[actualAbilityName];
  add("weather_setter", [
    ...matchingMoves(moveNames, weatherSetterMoves),
    ...(weatherSetterAbilities.has(actualAbilityName)
      ? [`${actualAbilityName}${actualWeatherType ? ` (${actualWeatherType} weather)` : ""}`]
      : []),
  ]);
  add("terrain_setter", [
    ...matchingMoves(moveNames, terrainSetterMoves),
    ...(terrainSetterAbilities.has(actualAbilityName) ? [actualAbilityName] : []),
  ]);
  add("intimidate", actualAbilityName === "Intimidate" ? ["Intimidate"] : [], false);

  if (input.megaForm) {
    addMegaFormRoles(input.megaForm, add);
  }

  if (input.item?.category === "Mega Stone") {
    add("mega_candidate", [`Held item is a Mega Stone: ${input.item.category}`], false);
  }
  addAttackerRoles(input, add);
  return roles;
}
export function defensiveScore(stats: BaseStats): number {
  return stats.hp + stats.def + stats.spd;
}

export type RoleRequestResult = {
  recognized: boolean;
  matched: boolean;
  evidence: string[];
  description: string;
};

export function isKnownRoleRequest(roleText: string): boolean {
  const text = roleText.trim().toLowerCase();
  if (text === "") {
    return false;
  }
  if (roleKeywords.some((entry) => entry.keys.includes(text))) {
    return true;
  }
  const normalizedText = normalizeName(roleText);
  for (const name of [...Object.keys(movesByKey), ...Object.keys(abilitiesByKey)]) {
    if (normalizeName(name) === normalizedText) {
      return true;
    }
  }
  return false;
}

export function matchRoleRequest(roleText: string, entry: PokemonEntry): RoleRequestResult {
  const text = roleText.trim().toLowerCase();
  if (text === "") {
    return { recognized: false, matched: false, evidence: [], description: "Empty role request." };
  }
  const cap = getCapabilities(entry);
  const sets = buildRoleCandidateSets(cap, entry);
  for (const candidate of sets) {
    if (!candidate.keys.includes(text)) {
      continue;
    }
    if (candidate.threshold) {
      const matched = candidate.threshold(entry.baseStats);
      return {
        recognized: true,
        matched,
        evidence: matched ? candidate.evidence : [],
        description: candidate.description,
      };
    }
    return {
      recognized: true,
      matched: candidate.evidence.length > 0,
      evidence: candidate.evidence,
      description: candidate.description,
    };
  }
  const normalizedText = normalizeName(roleText);
  for (const moveName of entry.moves) {
    if (normalizeName(moveName) === normalizedText) {
      return {
        recognized: true,
        matched: true,
        evidence: [moveName],
        description: `Can learn ${moveName} in the package reference dataset.`,
      };
    }
  }
  for (const abilityName of entry.abilities) {
    if (normalizeName(abilityName) === normalizedText) {
      return {
        recognized: true,
        matched: true,
        evidence: [abilityName],
        description: `Has ${abilityName} in its package base ability list.`,
      };
    }
  }
  for (const mega of entry.mega ?? []) {
    if (normalizeName(mega.ability) === normalizedText) {
      const weather = weatherAbilityTypes[mega.ability];
      return {
        recognized: true,
        matched: true,
        evidence: [
          `${mega.name} ability ${mega.ability}${weather ? ` (${weather} weather)` : ""} (conditional on holding ${mega.item} and Mega Evolution)`,
        ],
        description: `Has ${mega.ability} as a conditional Mega ability in the package reference dataset.`,
      };
    }
  }
  for (const moveName of Object.keys(movesByKey)) {
    if (normalizeName(moveName) === normalizedText) {
      return {
        recognized: true,
        matched: false,
        evidence: [],
        description: `${moveName} exists in the package reference dataset but is not in this species learnset.`,
      };
    }
  }
  for (const abilityName of Object.keys(abilitiesByKey)) {
    if (normalizeName(abilityName) === normalizedText) {
      return {
        recognized: true,
        matched: false,
        evidence: [],
        description: `${abilityName} exists in the package reference dataset but is not in this species base or Mega ability list.`,
      };
    }
  }
  return {
    recognized: false,
    matched: false,
    evidence: [],
    description:
      "Unrecognized role request. Use a supported role keyword (speed control, tailwind, trick room, redirection, fake out, intimidate, setup, spread damage, pivot, hazard, hazard control, status, weather, terrain, bulky, physical attacker, special attacker, attacker) or an exact reference move/ability name.",
  };
}

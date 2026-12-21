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

export type WeatherType = "Sun" | "Rain" | "Sand" | "Snow";

export const speedControlMoves = new Set([
  "Tailwind",
  "Trick Room",
  "Icy Wind",
  "Electroweb",
  "Thunder Wave",
  "Quash",
  "After You",
  "String Shot",
  "Scary Face",
]);
export const redirectionMoves = new Set(["Follow Me", "Rage Powder"]);
export const setupMoves = new Set([
  "Swords Dance",
  "Nasty Plot",
  "Dragon Dance",
  "Calm Mind",
  "Bulk Up",
  "Quiver Dance",
  "Shell Smash",
  "Belly Drum",
  "Iron Defense",
  "Agility",
  "Coil",
  "Work Up",
  "Curse",
  "Growth",
  "Shift Gear",
  "Clangorous Soul",
  "Tidy Up",
  "Trailblaze",
  "Flame Charge",
]);
export const protectMoves = new Set([
  "Protect",
  "Detect",
  "Spiky Shield",
  "Baneful Bunker",
  "King's Shield",
  "Obstruct",
  "Silk Trap",
  "Burning Bulwark",
]);
export const pivotMoves = new Set([
  "U-turn",
  "Flip Turn",
  "Volt Switch",
  "Parting Shot",
  "Teleport",
  "Baton Pass",
  "Chilly Reception",
  "Shed Tail",
]);
export const hazardMoves = new Set(["Stealth Rock", "Spikes", "Toxic Spikes", "Sticky Web"]);
export const hazardControlMoves = new Set([
  "Defog",
  "Rapid Spin",
  "Mortal Spin",
  "Court Change",
  "Tidy Up",
]);
export const statusPressureMoves = new Set([
  "Will-O-Wisp",
  "Toxic",
  "Thunder Wave",
  "Spore",
  "Sleep Powder",
  "Hypnosis",
  "Yawn",
  "Glare",
  "Stun Spore",
  "Nuzzle",
  "Taunt",
  "Encore",
  "Disable",
  "Haze",
  "Trick",
  "Switcheroo",
]);
export const weatherSetterMoves = new Set([
  "Sunny Day",
  "Rain Dance",
  "Sandstorm",
  "Snowscape",
  "Hail",
  "Chilly Reception",
]);
export const weatherMoveTypes: Record<string, WeatherType> = {
  "Sunny Day": "Sun",
  "Rain Dance": "Rain",
  Sandstorm: "Sand",
  Snowscape: "Snow",
  Hail: "Snow",
  "Chilly Reception": "Snow",
};
export const weatherSetterAbilities = new Set([
  "Drought",
  "Drizzle",
  "Sand Stream",
  "Snow Warning",
  "Orichalcum Pulse",
  "Primordial Sea",
  "Desolate Land",
]);
export const weatherAbilityTypes: Record<string, WeatherType> = {
  Drought: "Sun",
  "Orichalcum Pulse": "Sun",
  "Desolate Land": "Sun",
  Drizzle: "Rain",
  "Primordial Sea": "Rain",
  "Sand Stream": "Sand",
  "Snow Warning": "Snow",
};
export const terrainSetterMoves = new Set([
  "Electric Terrain",
  "Grassy Terrain",
  "Psychic Terrain",
  "Misty Terrain",
]);
export const terrainSetterAbilities = new Set([
  "Electric Surge",
  "Grassy Surge",
  "Psychic Surge",
  "Misty Surge",
  "Hadron Engine",
  "Orichalcum Pulse",
]);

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
    const mega = input.megaForm;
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

  if (input.item?.category === "Mega Stone") {
    add("mega_candidate", [`Held item is a Mega Stone: ${input.item.category}`], false);
  }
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

const roleKeywords: { keys: string[]; description: string }[] = [
  {
    keys: ["speed control", "speed-control", "speed"],
    description:
      "Has speed-control moves or speed-modifying abilities in the package reference dataset.",
  },
  { keys: ["tailwind"], description: "Can learn Tailwind in the package reference dataset." },
  {
    keys: ["trick room", "trick-room"],
    description: "Can learn Trick Room in the package reference dataset.",
  },
  {
    keys: ["redirection", "redirect"],
    description: "Can learn redirection moves in the package reference dataset.",
  },
  {
    keys: ["fake out", "fake-out"],
    description: "Can learn Fake Out in the package reference dataset.",
  },
  {
    keys: ["intimidate"],
    description:
      "Has Intimidate in its base or conditional Mega ability list in the package reference dataset.",
  },
  {
    keys: ["setup", "set up", "sweeper setup"],
    description: "Can learn setup moves in the package reference dataset.",
  },
  {
    keys: ["spread", "spread damage", "spread-damage", "spread attacker"],
    description: "Can learn damaging spread-target moves in the package reference dataset.",
  },
  {
    keys: ["pivot", "pivoting"],
    description: "Can learn pivot moves in the package reference dataset.",
  },
  {
    keys: ["hazard", "hazards", "hazard setter", "hazard-setter"],
    description: "Can learn entry-hazard moves in the package reference dataset.",
  },
  {
    keys: ["hazard control", "hazard-control", "defog", "rapid spin"],
    description: "Can learn hazard-control moves in the package reference dataset.",
  },
  {
    keys: ["status", "status pressure"],
    description: "Can learn status-pressure moves in the package reference dataset.",
  },
  {
    keys: ["weather", "weather setter"],
    description:
      "Has weather-setting moves, base abilities, or conditional Mega abilities in the package reference dataset.",
  },
  {
    keys: ["terrain", "terrain setter"],
    description:
      "Has terrain-setting moves, base abilities, or conditional Mega abilities in the package reference dataset.",
  },
  {
    keys: ["bulky", "tank", "defensive", "bulky offense"],
    description: "Heuristic: base HP + Def + SpD at least 270.",
  },
  {
    keys: ["physical attacker", "physical offense", "physical"],
    description: "Heuristic: base Atk at least 100.",
  },
  {
    keys: ["special attacker", "special offense", "special"],
    description: "Heuristic: base SpA at least 100.",
  },
  {
    keys: ["attacker", "offense", "offensive", "offensive pressure"],
    description: "Heuristic: base Atk or SpA at least 100.",
  },
];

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
  const conditionalIntimidate = cap.conditionalMegaAbilities.filter(
    (mega) => mega.name === "Intimidate",
  );
  const conditionalWeather = cap.conditionalMegaAbilities.filter((mega) =>
    weatherSetterAbilities.has(mega.name),
  );
  const conditionalTerrain = cap.conditionalMegaAbilities.filter((mega) =>
    terrainSetterAbilities.has(mega.name),
  );
  const sets: {
    keys: string[];
    evidence: string[];
    description: string;
    threshold?: (stats: BaseStats) => boolean;
  }[] = [
    {
      keys: ["speed control", "speed-control", "speed"],
      evidence: [
        ...cap.speedControlMoves,
        ...cap.speedModifierAbilities,
        ...cap.conditionalMegaSpeedModifierAbilities.map(
          (mega) =>
            `${mega.evidence} speedModifier ${abilitiesByKey[mega.name]?.speedModifier ?? ""}`,
        ),
      ],
      description:
        "Has speed-control moves or speed-modifying abilities in the package reference dataset.",
    },
    {
      keys: ["tailwind"],
      evidence: cap.speedControlMoves.filter((n) => n === "Tailwind"),
      description: "Can learn Tailwind in the package reference dataset.",
    },
    {
      keys: ["trick room", "trick-room"],
      evidence: cap.speedControlMoves.filter((n) => n === "Trick Room"),
      description: "Can learn Trick Room in the package reference dataset.",
    },
    {
      keys: ["redirection", "redirect"],
      evidence: cap.redirectionMoves,
      description: "Can learn redirection moves in the package reference dataset.",
    },
    {
      keys: ["fake out", "fake-out"],
      evidence: cap.fakeOut ? ["Fake Out"] : [],
      description: "Can learn Fake Out in the package reference dataset.",
    },
    {
      keys: ["intimidate"],
      evidence: [
        ...(cap.intimidate ? ["Intimidate"] : []),
        ...conditionalIntimidate.map((mega) => mega.evidence),
      ],
      description:
        "Has Intimidate in its base or conditional Mega ability list in the package reference dataset.",
    },
    {
      keys: ["setup", "set up", "sweeper setup"],
      evidence: cap.setupMoves,
      description: "Can learn setup moves in the package reference dataset.",
    },
    {
      keys: ["spread", "spread damage", "spread-damage", "spread attacker"],
      evidence: cap.spreadMoves,
      description: "Can learn damaging spread-target moves in the package reference dataset.",
    },
    {
      keys: ["pivot", "pivoting"],
      evidence: cap.pivotMoves,
      description: "Can learn pivot moves in the package reference dataset.",
    },
    {
      keys: ["hazard", "hazards", "hazard setter", "hazard-setter"],
      evidence: cap.hazardMoves,
      description: "Can learn entry-hazard moves in the package reference dataset.",
    },
    {
      keys: ["hazard control", "hazard-control", "defog", "rapid spin"],
      evidence: cap.hazardControlMoves,
      description: "Can learn hazard-control moves in the package reference dataset.",
    },
    {
      keys: ["status", "status pressure"],
      evidence: cap.statusPressureMoves,
      description: "Can learn status-pressure moves in the package reference dataset.",
    },
    {
      keys: ["weather", "weather setter"],
      evidence: [
        ...cap.weatherMoves,
        ...cap.weatherAbilities,
        ...conditionalWeather.map((mega) => mega.evidence),
      ],
      description:
        "Has weather-setting moves, base abilities, or conditional Mega abilities in the package reference dataset.",
    },
    {
      keys: ["terrain", "terrain setter"],
      evidence: [
        ...cap.terrainMoves,
        ...cap.terrainAbilities,
        ...conditionalTerrain.map((mega) => mega.evidence),
      ],
      description:
        "Has terrain-setting moves, base abilities, or conditional Mega abilities in the package reference dataset.",
    },
    {
      keys: ["bulky", "tank", "defensive", "bulky offense"],
      evidence: [
        `base HP ${entry.baseStats.hp}, Def ${entry.baseStats.def}, SpD ${entry.baseStats.spd}`,
        `defensiveScore ${defensiveScore(entry.baseStats)}`,
      ],
      description: "Heuristic: base HP + Def + SpD at least 270.",
      threshold: (s) => defensiveScore(s) >= 270,
    },
    {
      keys: ["physical attacker", "physical offense", "physical"],
      evidence: [`base Atk ${entry.baseStats.atk}`],
      description: "Heuristic: base Atk at least 100.",
      threshold: (s) => s.atk >= 100,
    },
    {
      keys: ["special attacker", "special offense", "special"],
      evidence: [`base SpA ${entry.baseStats.spa}`],
      description: "Heuristic: base SpA at least 100.",
      threshold: (s) => s.spa >= 100,
    },
    {
      keys: ["attacker", "offense", "offensive", "offensive pressure"],
      evidence: [`base Atk ${entry.baseStats.atk}`, `base SpA ${entry.baseStats.spa}`],
      description: "Heuristic: base Atk or SpA at least 100.",
      threshold: (s) => s.atk >= 100 || s.spa >= 100,
    },
  ];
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

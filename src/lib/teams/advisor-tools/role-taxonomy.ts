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

export const roleKeywords: { keys: string[]; description: string }[] = [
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

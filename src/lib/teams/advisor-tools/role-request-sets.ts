import {
  abilitiesByKey,
  type BaseStats,
  type PokemonEntry,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  terrainSetterAbilities,
  weatherSetterAbilities,
} from "#vgclaw/lib/teams/advisor-tools/role-taxonomy.ts";
import type { Capabilities } from "#vgclaw/lib/teams/advisor-tools/roles.ts";

export type RoleCandidateSet = {
  keys: string[];
  evidence: string[];
  description: string;
  threshold?: (stats: BaseStats) => boolean;
};

function defensiveTotal(stats: BaseStats): number {
  return stats.hp + stats.def + stats.spd;
}

export function buildRoleCandidateSets(cap: Capabilities, entry: PokemonEntry): RoleCandidateSet[] {
  const conditionalIntimidate = cap.conditionalMegaAbilities.filter(
    (mega) => mega.name === "Intimidate",
  );
  const conditionalWeather = cap.conditionalMegaAbilities.filter((mega) =>
    weatherSetterAbilities.has(mega.name),
  );
  const conditionalTerrain = cap.conditionalMegaAbilities.filter((mega) =>
    terrainSetterAbilities.has(mega.name),
  );
  return [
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
        `defensiveScore ${defensiveTotal(entry.baseStats)}`,
      ],
      description: "Heuristic: base HP + Def + SpD at least 270.",
      threshold: (s) => defensiveTotal(s) >= 270,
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
}

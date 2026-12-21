import {
  Dex,
  toID,
  type Ability,
  type ID,
  type Item,
  type LearnsetData,
  type ModData,
  type Species,
} from "@pkmn/dex";
import * as Champions from "@pkmn/mods/champions";

export type StatKey = "hp" | "atk" | "def" | "spa" | "spd" | "spe";
export type BaseStats = Record<StatKey, number>;
export type MegaEntry = {
  name: string;
  item: string;
  types: string[];
  ability: string;
  baseStats: BaseStats;
  regulations?: string[];
};
export type PokemonEntry = {
  types: string[];
  pokedexNumber?: number;
  baseStats: BaseStats;
  abilities: string[];
  moves: string[];
  mega?: MegaEntry[];
  regulations?: string[];
};
export type MoveCategory = "Physical" | "Special" | "Status";
export type MoveEntry = {
  type: string;
  category: MoveCategory;
  power: number | null;
  accuracy: number | null;
  pp?: number | null;
  priority?: number | null;
  target?: string;
  effect?: string;
};
export type AbilityEntry = {
  effect: string;
  stabModifier?: number;
  damageModifier?: number;
  damageCondition?: string;
  atkModifier?: number;
  spaModifier?: number;
  speedModifier?: number;
};
export type ItemEntry = {
  category: string;
  effect: string;
  regulations?: string[];
  damageModifier?: number;
  damageCondition?: string;
  speedModifier?: number;
  hpRestore?: number;
  screenExtend?: number;
  screenTurns?: number;
  weatherExtend?: number;
  weatherTurns?: number;
};
export type TypeChart = Record<string, Record<string, number>>;

export const statKeys: StatKey[] = ["hp", "atk", "def", "spa", "spd", "spe"];
export const typeNames = [
  "Normal",
  "Fire",
  "Water",
  "Electric",
  "Grass",
  "Ice",
  "Fighting",
  "Poison",
  "Ground",
  "Flying",
  "Psychic",
  "Bug",
  "Rock",
  "Ghost",
  "Dragon",
  "Dark",
  "Steel",
  "Fairy",
] as const;
export type PokemonType = (typeof typeNames)[number];

const championsDex = Dex.forGen(9).mod("champions" as ID, Champions as unknown as ModData);

const formatsData = Champions.FormatsData as Record<string, unknown>;
const learnsetData = Champions.Learnsets as Record<string, LearnsetData | undefined>;

function baseStatsOf(stats: {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}): BaseStats {
  return {
    hp: stats.hp,
    atk: stats.atk,
    def: stats.def,
    spa: stats.spa,
    spd: stats.spd,
    spe: stats.spe,
  };
}

function abilityNames(abilities: Species["abilities"]): string[] {
  return [
    ...new Set(
      Object.values(abilities as unknown as Record<string, unknown>).filter(
        (value): value is string => typeof value === "string" && value !== "",
      ),
    ),
  ];
}

function speciesFallbackNames(species: Species): string[] {
  const names: string[] = [];
  for (const value of [species.battleOnly, species.baseSpecies]) {
    if (typeof value === "string" && value !== "") {
      names.push(value);
    }
  }
  const changesFrom = species.changesFrom as unknown;
  if (typeof changesFrom === "string" && changesFrom !== "") {
    names.push(changesFrom);
  } else if (Array.isArray(changesFrom)) {
    for (const value of changesFrom) {
      if (typeof value === "string" && value !== "") {
        names.push(value);
      }
    }
  }
  return names;
}

function isMegaSpecies(species: Species): boolean {
  return Boolean(
    species.isMega || (species.requiredItem && /mega/i.test(species.forme) && species.battleOnly),
  );
}

function isReferenceSpecies(species: Species): boolean {
  return (
    species.isNonstandard === null &&
    !species.battleOnly &&
    !isMegaSpecies(species) &&
    formatsData[species.id] !== undefined
  );
}

function findLearnset(species: Species): LearnsetData | undefined {
  const direct = learnsetData[species.id];
  if (direct?.learnset && Object.keys(direct.learnset).length > 0) {
    return direct;
  }
  for (const fallback of speciesFallbackNames(species)) {
    const fallbackSpecies = championsDex.species.get(fallback);
    const id = fallbackSpecies.exists ? fallbackSpecies.id : toID(fallback);
    const inherited = learnsetData[id];
    if (inherited?.learnset && Object.keys(inherited.learnset).length > 0) {
      return inherited;
    }
  }
  return undefined;
}

function learnsetMoveNames(species: Species): string[] {
  const learnset = findLearnset(species);
  if (!learnset?.learnset) {
    return [];
  }
  const names = new Set<string>();
  for (const moveId of Object.keys(learnset.learnset)) {
    const move = championsDex.moves.get(moveId);
    if (move.exists && move.isNonstandard === null) {
      names.add(move.name);
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

function megaDisplayName(species: Species): string {
  const canonical = species.name;
  const match = /^(?<base>.*)-Mega(?:-(?<qualifier>.+))?$/.exec(canonical);
  if (!match) {
    return canonical;
  }
  const base = match.groups?.base?.replaceAll("-", " ").trim() ?? "";
  const qualifier = match.groups?.qualifier ? ` ${match.groups.qualifier}` : "";
  const display = `Mega ${base}${qualifier}`;
  const alias = championsDex.species.get(display);
  return alias.exists && alias.id === species.id ? display : canonical;
}

const megaFormsByBase = new Map<string, MegaEntry[]>();
const allChampionSpecies = championsDex.species
  .all()
  .filter((species) => species.isNonstandard === null);
const referenceSpeciesList = allChampionSpecies.filter((species) => {
  if (!isReferenceSpecies(species)) {
    return false;
  }
  return learnsetMoveNames(species).length > 0;
});
const referenceSpeciesByDexId = new Map(
  referenceSpeciesList.map((species) => [species.id, species]),
);

for (const species of allChampionSpecies) {
  if (!isMegaSpecies(species)) {
    continue;
  }
  const baseCandidateName = speciesFallbackNames(species)[0] ?? "";
  const baseCandidate = championsDex.species.get(baseCandidateName);
  const base = baseCandidate.exists ? referenceSpeciesByDexId.get(baseCandidate.id) : undefined;
  if (!base || !species.requiredItem) {
    continue;
  }
  const [ability] = abilityNames(species.abilities);
  if (!ability) {
    continue;
  }
  const mega: MegaEntry = {
    name: megaDisplayName(species),
    item: species.requiredItem,
    types: [...species.types],
    ability,
    baseStats: baseStatsOf(species.baseStats),
  };
  const forms = megaFormsByBase.get(base.id) ?? [];
  forms.push(mega);
  megaFormsByBase.set(base.id, forms);
}

export const pokemonByKey: Record<string, PokemonEntry> = Object.fromEntries(
  referenceSpeciesList
    .map((species): [string, PokemonEntry] => {
      const mega = megaFormsByBase.get(species.id);
      return [
        species.name,
        {
          types: [...species.types],
          pokedexNumber: species.num,
          baseStats: baseStatsOf(species.baseStats),
          abilities: abilityNames(species.abilities),
          moves: learnsetMoveNames(species),
          ...(mega && mega.length > 0 ? { mega } : {}),
        },
      ];
    })
    .sort(([a], [b]) => a.localeCompare(b)),
);

function parseNumberModifier(description: string, patterns: RegExp[]): number | undefined {
  for (const pattern of patterns) {
    const match = pattern.exec(description);
    if (match?.groups?.value) {
      const value = Number(match.groups.value);
      if (Number.isFinite(value)) {
        return value;
      }
    }
  }
  return undefined;
}

function abilitySpeedModifier(description: string): number | undefined {
  if (/\bSpeed is doubled\b/i.test(description)) {
    return 2;
  }
  const match = /\bSpeed is (?<value>\d+(?:\.\d+)?)×/.exec(description);
  if (match?.groups?.value) {
    const value = Number(match.groups.value);
    if (Number.isFinite(value) && value > 1) {
      return value;
    }
  }
  return undefined;
}

function abilityEntry(ability: Ability): AbilityEntry {
  const effect = ability.shortDesc || ability.desc || "";
  const speedModifier = abilitySpeedModifier(effect);
  const stabModifier = parseNumberModifier(effect, [
    /\bSTAB\) is (?<value>\d+(?:\.\d+)?)/i,
    /\bsame-type attack bonus.*?is (?<value>\d+(?:\.\d+)?)/i,
  ]);
  const damageModifier = parseNumberModifier(effect, [
    /\bpower multiplied by (?<value>\d+(?:\.\d+)?)/i,
  ]);
  return {
    effect,
    ...(stabModifier === undefined ? {} : { stabModifier }),
    ...(damageModifier === undefined ? {} : { damageModifier }),
    ...(speedModifier === undefined ? {} : { speedModifier }),
  };
}

export const movesByKey: Record<string, MoveEntry> = Object.fromEntries(
  championsDex.moves
    .all()
    .filter((move) => move.isNonstandard === null)
    .map((move): [string, MoveEntry] => [
      move.name,
      {
        type: move.type,
        category: move.category as MoveCategory,
        power: move.basePower === 0 ? null : move.basePower,
        accuracy: typeof move.accuracy === "number" ? move.accuracy : null,
        pp: move.pp ?? null,
        priority: move.priority ?? 0,
        target: move.target,
        effect: move.shortDesc || move.desc || "",
      },
    ])
    .sort(([a], [b]) => a.localeCompare(b)),
);

export const abilitiesByKey: Record<string, AbilityEntry> = Object.fromEntries(
  championsDex.abilities
    .all()
    .filter((ability) => ability.isNonstandard === null)
    .map((ability): [string, AbilityEntry] => [ability.name, abilityEntry(ability)])
    .sort(([a], [b]) => a.localeCompare(b)),
);

function itemCategory(item: Item): string {
  if (item.megaStone) {
    return "Mega Stone";
  }
  if (item.isBerry) {
    return "Berry";
  }
  return "Hold Item";
}

function itemSpeedModifier(description: string): number | undefined {
  const match = /Holder's Speed is (?<value>\d+(?:\.\d+)?)×/i.exec(description);
  if (!match?.groups?.value) {
    return undefined;
  }
  const value = Number(match.groups.value);
  return Number.isFinite(value) && value > 1 ? value : undefined;
}

function itemHpRestore(description: string): number | undefined {
  const match = /restores (?<restore>1\/\d+|[0-9.]+%)(?: of its)? (?:max )?HP/i.exec(description);
  if (!match?.groups?.restore) {
    return undefined;
  }
  const { restore } = match.groups;
  if (restore.endsWith("%")) {
    const percent = Number(restore.slice(0, -1));
    return Number.isFinite(percent) ? percent / 100 : undefined;
  }
  const [numerator, denominator] = restore.split("/").map(Number);
  if (!numerator || !denominator) {
    return undefined;
  }
  return numerator / denominator;
}

function itemEntry(item: Item): ItemEntry {
  const effect = item.shortDesc || item.desc || "";
  const speedModifier = itemSpeedModifier(effect);
  const hpRestore = itemHpRestore(effect);
  const damageModifier = parseNumberModifier(effect, [
    /\battacks do (?<value>\d+(?:\.\d+)?)× damage/i,
    /\bpower multiplied by (?<value>\d+(?:\.\d+)?)/i,
  ]);
  return {
    category: itemCategory(item),
    effect,
    ...(speedModifier === undefined ? {} : { speedModifier }),
    ...(hpRestore === undefined ? {} : { hpRestore }),
    ...(damageModifier === undefined ? {} : { damageModifier }),
  };
}

export const itemsByKey: Record<string, ItemEntry> = Object.fromEntries(
  championsDex.items
    .all()
    .filter((item) => item.isNonstandard === null)
    .map((item): [string, ItemEntry] => [item.name, itemEntry(item)])
    .sort(([a], [b]) => a.localeCompare(b)),
);

function typeChartMultiplier(code: number): number {
  if (code === 0) {
    return 1;
  }
  if (code === 1) {
    return 2;
  }
  if (code === 2) {
    return 0.5;
  }
  if (code === 3) {
    return 0;
  }
  return 1;
}

function buildTypeChart(): TypeChart {
  const chart: TypeChart = {};
  for (const attacking of typeNames) {
    chart[attacking] = {};
  }
  for (const defending of typeNames) {
    const type = championsDex.types.get(defending);
    if (!type.exists) {
      continue;
    }
    for (const attacking of typeNames) {
      const code = type.damageTaken[attacking];
      if (code === undefined) {
        continue;
      }
      const multiplier = typeChartMultiplier(code);
      chart[attacking]![defending] = multiplier;
    }
  }
  return chart;
}

export const typeChart: TypeChart = buildTypeChart();

export const provenance = {
  snapshotId: "pkmn-champions-package-reference",
  dataVersion: "@pkmn/dex + @pkmn/mods/champions installed packages",
  source: {
    repository: "@pkmn/dex",
    path: "@pkmn/mods/champions",
    commit: "unavailable",
    commitDate: "unavailable",
  },
  contentHash: "unavailable",
  files: {} as Record<string, { sha256: string; bytes: number }>,
  notes: [
    "Reference data is built from installed @pkmn/dex and @pkmn/mods/champions packages rather than vendored JSON snapshots.",
    "Installed packages do not expose a source commit, commit date, or content hash; those fields are explicitly unavailable.",
    "Package data does not record historical or current regulation membership tags.",
  ],
};

export const snapshotRegulations: string[] = [];

export const rulesetScope = {
  dataset: "Installed @pkmn/dex and @pkmn/mods/champions reference data",
  sourceRegulationsInSnapshot: snapshotRegulations,
  statement:
    "Package reference membership and absence of historical regulation tags do not establish legality or availability in the current game regulation.",
  absentEntryStatement:
    "An entry missing from the package reference dataset is reported as not in the reference dataset, not as proof it is illegal in the current game.",
};

export const referenceAssumptions = [
  "Reference data is built from installed @pkmn/dex and @pkmn/mods/champions packages; it is not fetched live from the game and does not record source commit or content-hash provenance.",
  "The package reference dataset does not record historical or current regulation tags; regulation membership and current regulation validity are unknown.",
  "Type multipliers come from the @pkmn/dex Champions type chart; missing defender entries default to 1x.",
  "Ability-derived immunities are reported separately from type-chart multipliers and cover only the named abilities in the local immunity table.",
  "Asynchronous move/ability/item lookups may use the bounded, validated PokeAPI identifier lookup as a backup for references absent from the package dataset; package entries remain authoritative and named package entries do not trigger network lookup.",
];
export const referenceLimitations = [
  "No battle simulation or computed damage is performed; roles, archetypes, pairs, and win conditions are transparent heuristics or hypotheses from confirmed data.",
  "Unknown or unresolved references are surfaced as incomplete/unknown instead of being silently omitted.",
  "Partial sets and partial rosters are allowed; missing fields are reported as incomplete rather than invented.",
  "PokeAPI backup details do not assert Pokémon Champions availability, learnsets, or full legality when the package dataset has no entry.",
];

export type ResultMeta = {
  source: string;
  dataVersion: string;
  snapshotId: string;
  contentHash: string;
  sourceCommit: string;
  sourceCommitDate: string;
  rulesetScope: typeof rulesetScope;
  assumptions: string[];
  limitations: string[];
  teamSnapshotId?: string;
};

export function createResultMeta(
  extraAssumptions: string[] = [],
  extraLimitations: string[] = [],
): ResultMeta {
  return {
    source: `${provenance.source.repository}:${provenance.source.path}`,
    dataVersion: provenance.dataVersion,
    snapshotId: provenance.snapshotId,
    contentHash: provenance.contentHash,
    sourceCommit: provenance.source.commit,
    sourceCommitDate: provenance.source.commitDate,
    rulesetScope,
    assumptions: [...referenceAssumptions, ...extraAssumptions],
    limitations: [...referenceLimitations, ...extraLimitations],
  };
}

export function normalizeRegulationTag(input: string): string {
  const trimmed = input.trim();
  if (/^(?:regulation\s+)?m-[a-z]$/i.test(trimmed)) {
    return `Regulation ${trimmed.replace(/^regulation\s+/i, "").toUpperCase()}`;
  }
  if (/^regulation\s+/i.test(trimmed)) {
    return `Regulation ${trimmed.replace(/^regulation\s+/i, "").trim()}`;
  }
  return trimmed;
}

export type RegulationCheck = {
  requested: string | null;
  requestedTagKnownInSnapshot: boolean | null;
  membershipInReferenceSnapshotTags:
    | "not_checked"
    | "listed"
    | "not_listed"
    | "not_recorded"
    | "unknown_tag";
  currentRegulationValidity: "unknown";
  snapshotTags: string[];
  caveat: string;
};

export function checkRegulation(
  tags: string[] | undefined,
  requestedInput?: string | null,
): RegulationCheck {
  const snapshotTags = tags ?? [];
  if (requestedInput === undefined || requestedInput === null || requestedInput.trim() === "") {
    return {
      requested: null,
      requestedTagKnownInSnapshot: null,
      membershipInReferenceSnapshotTags: "not_checked",
      currentRegulationValidity: "unknown",
      snapshotTags,
      caveat:
        "No regulation was requested. Package reference membership and absent historical tags do not establish current regulation legality.",
    };
  }
  const requested = normalizeRegulationTag(requestedInput);
  const known = snapshotRegulations.includes(requested);
  if (!known) {
    return {
      requested,
      requestedTagKnownInSnapshot: false,
      membershipInReferenceSnapshotTags: "unknown_tag",
      currentRegulationValidity: "unknown",
      snapshotTags,
      caveat: `Tag "${requested}" is not recorded in the package reference dataset${
        snapshotRegulations.length > 0 ? ` (${snapshotRegulations.join(", ")})` : ""
      }. Regulation membership and current regulation legality are unknown.`,
    };
  }
  if (tags === undefined) {
    return {
      requested,
      requestedTagKnownInSnapshot: true,
      membershipInReferenceSnapshotTags: "not_recorded",
      currentRegulationValidity: "unknown",
      snapshotTags: [],
      caveat: `This data category does not record regulation tags. Membership in "${requested}" is unknown, not valid.`,
    };
  }
  const listed = snapshotTags.includes(requested);
  return {
    requested,
    requestedTagKnownInSnapshot: true,
    membershipInReferenceSnapshotTags: listed ? "listed" : "not_listed",
    currentRegulationValidity: "unknown",
    snapshotTags,
    caveat: listed
      ? `Tag "${requested}" is listed for this entry in the reference dataset; this still does not establish legality in the current game regulation.`
      : `Tag "${requested}" is not listed for this entry in the reference dataset; this is reference absence, not a universal current-game legality ruling.`,
  };
}

export { championsDex as referenceDex };

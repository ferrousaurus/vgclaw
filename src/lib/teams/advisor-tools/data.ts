import provenenceJson from "#vgclaw/lib/teams/advisor-tools/data/provenance.json" with { type: "json" };
import pokemonJson from "#vgclaw/lib/teams/advisor-tools/data/pokemon.json" with { type: "json" };
import movesJson from "#vgclaw/lib/teams/advisor-tools/data/moves.json" with { type: "json" };
import abilitiesJson from "#vgclaw/lib/teams/advisor-tools/data/abilities.json" with { type: "json" };
import itemsJson from "#vgclaw/lib/teams/advisor-tools/data/items.json" with { type: "json" };
import typeChartJson from "#vgclaw/lib/teams/advisor-tools/data/type-chart.json" with { type: "json" };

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

export const provenance = provenenceJson as {
  snapshotId: string;
  dataVersion: string;
  source: { repository: string; path: string; commit: string; commitDate: string };
  contentHash: string;
  files: Record<string, { sha256: string; bytes: number }>;
  notes: string[];
};

export const pokemonByKey = pokemonJson as unknown as Record<string, PokemonEntry>;
export const movesByKey = movesJson as unknown as Record<string, MoveEntry>;
export const abilitiesByKey = abilitiesJson as unknown as Record<string, AbilityEntry>;
export const itemsByKey = itemsJson as unknown as Record<string, ItemEntry>;
export const typeChart = typeChartJson as unknown as TypeChart;

function collectRegulations(): string[] {
  const tags = new Set<string>();
  const add = (entry: { regulations?: string[] }) => {
    for (const tag of entry.regulations ?? []) tags.add(tag);
  };
  for (const entry of Object.values(pokemonByKey)) {
    add(entry);
    for (const mega of entry.mega ?? []) add(mega);
  }
  for (const entry of Object.values(itemsByKey)) add(entry);
  return [...tags].sort();
}
export const snapshotRegulations = collectRegulations();

export const rulesetScope = {
  dataset: "Vendored Pokémon Champions agent reference assets",
  sourceRegulationsInSnapshot: snapshotRegulations,
  statement:
    "Snapshot membership and historical regulation tags do not establish legality or availability in the current game regulation.",
  absentEntryStatement:
    "An entry missing from the reference snapshot is reported as not in the reference snapshot, not as proof it is illegal in the current game.",
};

export const referenceAssumptions = [
  "Reference data is the vendored snapshot identified by snapshotId; it is not fetched live from the game.",
  "Regulation tags in the snapshot are historical membership tags and do not establish current regulation legality.",
  "Type multipliers use the vendored type chart with missing defender entries defaulting to 1x.",
  "Ability-derived immunities are reported separately from type-chart multipliers and cover only the named abilities in the local immunity table.",
];
export const referenceLimitations = [
  "No battle simulation or computed damage is performed; roles, archetypes, pairs, and win conditions are transparent heuristics or hypotheses from confirmed data.",
  "Unknown or unresolved references are surfaced as incomplete/unknown instead of being silently omitted.",
  "Partial sets and partial rosters are allowed; missing fields are reported as incomplete rather than invented.",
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
        "No regulation was requested. Snapshot membership and historical tags do not establish current regulation legality.",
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
      caveat: `Tag "${requested}" is not known in this reference snapshot (${snapshotRegulations.join(", ")}). Regulation membership is unknown, not valid.`,
    };
  }
  if (tags === undefined) {
    return {
      requested,
      requestedTagKnownInSnapshot: true,
      membershipInReferenceSnapshotTags: "not_recorded",
      currentRegulationValidity: "unknown",
      snapshotTags: [],
      caveat: `This snapshot does not record regulation tags for this data category. Membership in "${requested}" is unknown, not valid.`,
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
      ? `Tag "${requested}" is listed for this entry in the historical reference snapshot; this still does not establish legality in the current game regulation.`
      : `Tag "${requested}" is not listed for this entry in the historical reference snapshot; this is snapshot-tag absence, not a universal current-game legality ruling.`,
  };
}

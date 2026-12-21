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

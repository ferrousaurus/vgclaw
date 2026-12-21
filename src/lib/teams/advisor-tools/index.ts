import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { toolDefinition } from "@tanstack/ai";
import { z } from "zod";
import { analyzeTeamStructure } from "#vgclaw/lib/teams/advisor-tools/analysis.ts";
import { findSlotCandidates } from "#vgclaw/lib/teams/advisor-tools/candidates.ts";
import { checkTeamLegality } from "#vgclaw/lib/teams/advisor-tools/legality.ts";
import { getTypeMatchups, lookupBattleData } from "#vgclaw/lib/teams/advisor-tools/lookup.ts";
import { getMetagameSnapshot } from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import {
  createReferenceResolver,
  getSharedReferenceResolver,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  previewTeamChange,
  previewTeamChangeInputSchema,
} from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import type { PokeApiResourceResolver } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import {
  createBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import { suggestToolName } from "#vgclaw/lib/teams/advisor-suggest.ts";
import {
  suggestOutputSchema,
  suggestTeamChange,
  suggestTeamChangeInputSchema,
} from "#vgclaw/lib/teams/advisor-tools/suggest.ts";

export type AdvisorToolContext = { roster: Roster; battleFormat: BattleFormat };
export type AdvisorToolDependencies = {
  resolver?: ReferenceResolver;
  pokeApiResolver?: PokeApiResourceResolver;
  metagameFetch?: typeof fetch;
  metagameTimeoutMs?: number;
  now?: () => Date;
  resolutionTimeoutMs?: number;
  resolutionDeadlineMs?: number;
  maxConcurrentResolutions?: number;
  resolutionConcurrency?: number;
  resolutionNow?: () => number;
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => canonicalize(entry));
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, canonicalize(record[key])]),
    );
  }
  return value;
}
function hashTeamSnapshot(snapshot: { roster: Roster; battleFormat: BattleFormat }): string {
  const text = JSON.stringify(canonicalize(snapshot));
  // Hash seeds: 0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35.
  // Multipliers: 0x01000193, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f.
  let h1 = 2_166_136_261;
  let h2 = 2_654_435_769;
  let h3 = 2_246_822_507;
  let h4 = 3_266_489_909;
  for (let index = 0; index < text.length; index += 1) {
    // The hash is defined over UTF-16 code units; codePointAt would change
    // teamSnapshotId for astral characters (for example emoji nicknames).
    // eslint-disable-next-line unicorn/prefer-code-point
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 16_777_619) >>> 0;
    h2 = Math.imul(h2 ^ code, 2_246_822_507) >>> 0;
    h3 = Math.imul(h3 ^ code, 3_266_489_909) >>> 0;
    h4 = Math.imul(h4 ^ code, 668_265_263) >>> 0;
  }
  const hex = [h1, h2, h3, h4].map((value) => value.toString(16).padStart(8, "0")).join("");
  return `team-${hex}-${text.length.toString(16)}`;
}

const metaSchema = z
  .looseObject({
    source: z.string(),
    dataVersion: z.string(),
    snapshotId: z.string(),
    teamSnapshotId: z.string(),
    contentHash: z.string(),
    sourceCommit: z.string(),
    sourceCommitDate: z.string(),
    rulesetScope: z
      .object({
        dataset: z.string(),
        sourceRegulationsInSnapshot: z.array(z.string()),
        statement: z.string(),
        absentEntryStatement: z.string(),
      })
      .loose(),
    assumptions: z.array(z.string()),
    limitations: z.array(z.string()),
  })
  .loose();

const regulationCheckSchema = z
  .object({
    requested: z.string().nullable(),
    requestedTagKnownInSnapshot: z.boolean().nullable(),
    membershipInReferenceSnapshotTags: z.enum([
      "not_checked",
      "listed",
      "not_listed",
      "not_recorded",
      "unknown_tag",
    ]),
    currentRegulationValidity: z.literal("unknown"),
    snapshotTags: z.array(z.string()),
    caveat: z.string(),
  })
  .loose();

function createToolDefinitions(context: AdvisorToolContext, deps: AdvisorToolDependencies) {
  const clonedRoster = structuredClone(context.roster) as Roster;
  const clonedSnapshot = structuredClone({
    roster: clonedRoster,
    battleFormat: context.battleFormat,
  }) as { roster: Roster; battleFormat: BattleFormat };
  const boundRoster = clonedSnapshot.roster;
  const boundContext: AdvisorToolContext = {
    roster: boundRoster,
    battleFormat: clonedSnapshot.battleFormat,
  };
  const teamSnapshotId = hashTeamSnapshot(clonedSnapshot);
  const resolver =
    deps.resolver ??
    (deps.pokeApiResolver
      ? createReferenceResolver(deps.pokeApiResolver)
      : getSharedReferenceResolver());
  const configuredTimeoutMs = deps.resolutionTimeoutMs ?? deps.resolutionDeadlineMs;
  const configuredMaxConcurrent = deps.maxConcurrentResolutions ?? deps.resolutionConcurrency;
  const resolutionBudget: ResolutionBudgetOptions = {
    ...(configuredTimeoutMs === undefined ? {} : { timeoutMs: configuredTimeoutMs }),
    ...(configuredMaxConcurrent === undefined ? {} : { maxConcurrent: configuredMaxConcurrent }),
    ...(deps.resolutionNow === undefined ? {} : { now: deps.resolutionNow }),
  };
  function withInvocationResolver<T>(
    run: (invocationResolver: ReferenceResolver) => Promise<T>,
  ): Promise<T> {
    const invocationResolver = createBoundedReferenceResolver(resolver, resolutionBudget);
    return run(invocationResolver);
  }

  function attachTeamSnapshotId(result: Record<string, unknown>): Record<string, unknown> {
    const { meta } = result;
    if (typeof meta !== "object" || meta === null) {
      return result;
    }
    return { ...result, meta: { ...(meta as Record<string, unknown>), teamSnapshotId } };
  }

  const lookupOutputSchema = z.looseObject({
    status: z.enum([
      "found",
      "ambiguous",
      "not_in_reference_snapshot",
      "unknown_reference",
      "resolution_unavailable",
      "search_results",
      "unknown_regulation",
      "invalid_input",
    ]),
    mode: z.enum(["lookup", "search"]).optional(),
    kind: z.union([z.enum(["species", "move", "ability", "item"]), z.literal("all")]).optional(),
    canonicalName: z.string().optional(),
    query: z.string().nullable().optional(),
    reason: z.string().optional(),
    message: z.string().optional(),
    matches: z.array(z.unknown()).optional(),
    regulationCheck: regulationCheckSchema.optional(),
    regulationFilter: z.unknown().optional(),
    filters: z.unknown().optional(),
    results: z.array(z.unknown()).optional(),
    resultCount: z.number().optional(),
    totalMatched: z.number().optional(),
    limit: z.number().optional(),
    truncated: z.boolean().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    meta: metaSchema,
  });
  const lookupBattleDataDef = toolDefinition({
    name: "lookup_battle_data",
    description:
      "Look up one Pokémon species, move, ability, or held item in the package-backed Pokémon Champions reference dataset (@pkmn/dex and @pkmn/mods/champions), or run a bounded search (max 20 results). " +
      "Exact lookups accept local names/Dex ids or strict PokeAPI resource URLs; unknown move/ability/item references may use bounded PokeAPI backup details, while species stay package-only. Unknown references are reported as unknown or not in the reference dataset. " +
      "Search mode accepts optional query plus kind, known type filter (species/move), move category, species learnsMove/ability filters, and optional regulation tag; unknown filters are reported and never guessed. " +
      "Package data records no historical regulation tags; membership and current regulation validity are always unknown. Read-only.",
    inputSchema: z
      .object({
        query: z.string().min(1).max(300).optional().meta({
          description: "Exact name/Dex id/PokeAPI URL, or optional search text in search mode",
        }),
        kind: z
          .enum(["species", "move", "ability", "item"])
          .optional()
          .meta({ description: "Resource kind; optional for exact ambiguity checks" }),
        regulation: z.string().max(80).optional().meta({
          description:
            "Optional regulation tag; package data records no tags, so tags yield unknown",
        }),
        types: z
          .array(z.string().max(30))
          .min(1)
          .max(2)
          .optional()
          .meta({ description: "Search filter: known type(s) for species (all) or moves (any)" }),
        category: z
          .enum(["Physical", "Special", "Status"])
          .optional()
          .meta({ description: "Search filter: move category (move kind only)" }),
        learnsMove: z
          .string()
          .max(120)
          .optional()
          .meta({ description: "Search filter: species that can learn this reference move" }),
        ability: z
          .string()
          .max(400)
          .optional()
          .meta({ description: "Search filter: species with this reference ability" }),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .meta({ description: "Search result limit (1-20, default 10)" }),
      })
      .strict(),
    outputSchema: lookupOutputSchema,
  });

  const legalityOutputSchema = z.looseObject({
    battleFormat: z.enum(["doubles", "singles"]),
    teamStatus: z.enum([
      "valid",
      "valid_with_warnings",
      "partial_valid",
      "invalid",
      "unknown",
      "empty",
    ]),
    complete: z.boolean(),
    partial: z.boolean(),
    populatedSlots: z.array(z.number()),
    slotCount: z.literal(6),
    regulationCheck: regulationCheckSchema,
    currentRegulationValidity: z.literal("unknown"),
    slotRegulations: z.array(z.unknown()),
    slots: z.array(z.unknown()),
    issues: z.array(z.unknown()),
    summary: z.object({
      errors: z.number(),
      unknowns: z.number(),
      incompletes: z.number(),
      warnings: z.number(),
    }),
    meta: metaSchema,
  });
  const checkTeamLegalityDef = toolDefinition({
    name: "check_team_legality",
    description:
      "Validate the server-bound current team roster against the package-backed reference dataset. " +
      "Checks species/move/ability/item references, learnsets, abilities, Mega Stone compatibility, duplicate base species/items/moves, and the 32-per-stat / 66-total stat-point budget. " +
      "Partial sets are allowed and reported as incomplete; unresolved references are reported as unknown. " +
      "Does not write changes and does not establish current regulation legality; package data records no historical regulation tags.",
    inputSchema: z
      .object({
        regulation: z.string().max(80).optional().meta({
          description:
            "Optional regulation tag; package data records no tags, so tags yield unknown membership",
        }),
      })
      .strict(),
    outputSchema: legalityOutputSchema,
  });

  const typeMatchupsOutputSchema = z.looseObject({
    status: z.enum([
      "ok",
      "invalid_input",
      "unknown_reference",
      "not_in_reference_snapshot",
      "resolution_unavailable",
    ]),
    mode: z.enum(["specific", "team_roster"]).optional(),
    subject: z.unknown().optional(),
    defensive: z.unknown().optional(),
    stabOffense: z.unknown().optional(),
    moves: z.array(z.unknown()).optional(),
    combinedMoveCoverage: z.unknown().optional(),
    members: z.array(z.unknown()).optional(),
    teamDefensiveWeaknessCounts: z.array(z.unknown()).optional(),
    confirmedMoveCoverage: z.unknown().optional(),
    abilityImmunities: z.array(z.unknown()).optional(),
    abilityImmunityCaveats: z.array(z.string()).optional(),
    unknownReferences: z.array(z.unknown()).optional(),
    meta: metaSchema,
  });
  const getTypeMatchupsDef = toolDefinition({
    name: "get_type_matchups",
    description:
      "Compute deterministic Pokémon Champions type-chart matchups. With no arguments, analyze the server-bound current roster: per-member defensive profiles, ability immunities, confirmed damaging move coverage, and unknowns. " +
      "With species or 1-2 types (and optional up to 8 moves/ability), compute that specific matchup profile. Missing chart entries default to neutral 1x; no attacks/unknown types are reported as unknown coverage rather than neutral. " +
      "Type-chart and ability immunities are listed separately with caveats. Read-only.",
    inputSchema: z
      .object({
        species: z.string().max(200).optional(),
        types: z.array(z.string().max(30)).min(1).max(2).optional(),
        moves: z
          .array(z.string().max(400))
          .max(8)
          .optional()
          .meta({ description: "Optional move names/URLs for per-move offensive profiles" }),
        ability: z.string().max(400).optional(),
      })
      .strict(),
    outputSchema: typeMatchupsOutputSchema,
  });

  const metagameEntrySchema = z.object({
    rank: z.number().nullable(),
    speciesName: z.string(),
    usagePercent: z.number(),
    winPercent: z.number().nullable(),
    broughtPercent: z.number().nullable(),
    leadsPercent: z.number().nullable(),
    tier: z.string().nullable(),
    types: z.array(z.string()),
  });
  const metagameOutputSchema = z.looseObject({
    status: z.enum(["ok", "unavailable"]),
    reason: z.string().optional(),
    format: z.enum(["doubles", "singles"]),
    sourceUrl: z.string(),
    sourceFormat: z.string().optional(),
    regulationLabel: z.string().nullable().optional(),
    updatedLabel: z.string().nullable().optional(),
    gamesCount: z.number().nullable().optional(),
    retrievedAt: z.string().optional(),
    limit: z.number().optional(),
    entryCount: z.number().optional(),
    entries: z.array(metagameEntrySchema),
    message: z.string().optional(),
    caveat: z.string().optional(),
    meta: metaSchema,
  });
  const getMetagameSnapshotDef = toolDefinition({
    name: "get_metagame_snapshot",
    description:
      "Fetch a bounded, parsed Pokémon Champions VGC doubles usage snapshot from the fixed allowlisted Pikalytics URL https://www.pikalytics.com/champions. " +
      "Returns structured unavailable when the source cannot be fetched or parsed; never fabricates a static proxy. " +
      "Singles returns unavailable instead of reusing doubles usage. Read-only. " +
      "This tool returns top-species usage rows only; it does not provide common sets, items, moves, teammates, or threat matchup calculations.",
    inputSchema: z
      .object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .meta({ description: "Maximum usage rows (default 10, max 20)" }),
      })
      .strict(),
    outputSchema: metagameOutputSchema,
  });

  const analysisOutputSchema = z.looseObject({
    status: z.literal("ok"),
    battleFormat: z.enum(["doubles", "singles"]),
    populatedSlots: z.array(z.number()),
    emptySlots: z.array(z.number()),
    complete: z.boolean(),
    partial: z.boolean(),
    populationNote: z.string().optional(),
    members: z.array(z.unknown()),
    speedTiers: z.array(z.unknown()),
    teamDefensiveProfile: z.unknown(),
    teamOffensiveCoverage: z.unknown(),
    roleSummary: z.array(z.unknown()),
    megaCandidates: z.array(z.unknown()).optional(),
    archetypeHypotheses: z.array(z.unknown()),
    pairEvidence: z.array(z.unknown()),
    winConditions: z.array(z.unknown()),
    formatAnalysis: z.unknown(),
    unknownReferences: z.array(z.unknown()),
    issues: z.array(z.unknown()),
    meta: metaSchema,
  });
  const analyzeTeamStructureDef = toolDefinition({
    name: "analyze_team_structure",
    description:
      "Analyze the server-bound current team from actual confirmed moves, abilities, items, types, and SP/natures. " +
      "Returns role hypotheses, speed tiers, archetype hypotheses, pair evidence, win-condition hypotheses, and gaps. " +
      "Doubles runs guarded bring-four analysis only when at least 4 slots are populated; singles reports hazards/pivots/status instead. " +
      "No battle simulation or computed damage; unknown/partial references are reported explicitly. Read-only.",
    inputSchema: z.object({}).strict(),
    outputSchema: analysisOutputSchema,
  });

  const candidatesOutputSchema = z.looseObject({
    status: z.enum(["ok", "invalid_input", "unknown_reference", "unknown_regulation"]),
    slot: z.number().optional(),
    replaces: z.string().nullable().optional(),
    criteria: z.unknown().optional(),
    regulationFilter: z.unknown().optional(),
    currentGaps: z.unknown().optional(),
    candidates: z.array(z.unknown()).optional(),
    shortlistCount: z.number().optional(),
    message: z.string().optional(),
    guideline: z.string().optional(),
    meta: metaSchema,
  });
  const findSlotCandidatesDef = toolDefinition({
    name: "find_slot_candidates",
    description:
      "Return a shortlist of at most 3 species-only candidates from the package reference dataset matching a requested role, type, or gap for one roster slot. " +
      "Scoring is transparent and includes trade-offs; excludes duplicate base species and does not invent historical regulation membership (package data records no regulation tags). " +
      "Does not generate a full moveset, item, ability, or SP spread; the model explains the choices. Unknown regulation tags yield unknown, not valid. Read-only.",
    inputSchema: z
      .object({
        slot: z
          .number()
          .int()
          .min(1)
          .max(6)
          .meta({ description: "Roster slot 1-6 being filled or replaced" }),
        role: z
          .string()
          .max(120)
          .optional()
          .meta({ description: "Role keyword or exact reference move/ability name" }),
        types: z.array(z.string().max(30)).min(1).max(2).optional(),
        gap: z
          .string()
          .max(200)
          .optional()
          .meta({ description: "Free-text gap such as Ground weakness; type names are parsed" }),
        regulation: z.string().max(80).optional(),
        limit: z.number().int().min(1).max(3).optional(),
      })
      .strict(),
    outputSchema: candidatesOutputSchema,
  });

  const previewOutputSchema = z.looseObject({
    status: z.enum(["preview", "rejected"]),
    reason: z.string().optional(),
    message: z.string().optional(),
    slot: z.number(),
    readOnly: z.literal(true),
    persisted: z.literal(false),
    speciesName: z.string().optional(),
    slotReset: z.boolean().optional(),
    before: z.unknown(),
    after: z.unknown(),
    slotBefore: z.unknown().optional(),
    slotAfter: z.unknown().optional(),
    diff: z.array(z.unknown()),
    proposedChangeCount: z.number().optional(),
    legality: z.unknown().optional(),
    coverageImpact: z.unknown().optional(),
    note: z.string().optional(),
    meta: metaSchema,
  });
  const previewTeamChangeDef = toolDefinition({
    name: "preview_team_change",
    description:
      "Preview one focused patch to a single slot 1-6 (species, one move index 1-4, atomic four-move replacement, item, ability, nature, or stat points) on the server-bound roster. " +
      "Changing to a different species resets the slot like the editor before applying explicit patch fields. " +
      "Resolves editor identifiers, validates the proposed roster with rosterSchema and checkTeamLegality, rejects invalid point budgets and unknown input, " +
      "and returns immutable read-only before/after snapshots, diff, and coverage impact. Never persists or applies changes.",
    inputSchema: previewTeamChangeInputSchema,
    outputSchema: previewOutputSchema,
  });

  const suggestTeamChangeDef = toolDefinition({
    name: suggestToolName,
    description:
      "Offer one to three verified alternative changes for the same single slot 1-6 as applyable suggestion buttons on the server-bound roster: replace one move or the full four-move set, swap the species (which resets the slot like the editor before applying explicit patch fields), or set the ability, held item, nature, or stat points. " +
      "Each option uses the same original snapshot and fully resolves references with canonical roster IDs; patch.moves replaces all four moves atomically (mutually exclusive with patch.move). " +
      "Rejects any option with invalid references, an empty or no-op change, or a newly introduced known legality error; incomplete baseline teams are accepted. " +
      "Returns a versioned ready group with the original base snapshot, per-change effect records, normalized resulting slots, concise change summaries, and warnings, or a structured rejected result with no partial options. " +
      "Never writes or applies changes; reference checks do not establish current regulation legality.",
    inputSchema: suggestTeamChangeInputSchema,
    outputSchema: suggestOutputSchema,
  });

  const lookupBattleDataTool = lookupBattleDataDef.server(async (input) =>
    lookupOutputSchema.parse(
      attachTeamSnapshotId(
        await withInvocationResolver((invocationResolver) =>
          lookupBattleData(input, invocationResolver),
        ),
      ),
    ),
  );
  const checkTeamLegalityTool = checkTeamLegalityDef.server(async (input) =>
    legalityOutputSchema.parse(
      attachTeamSnapshotId(
        await withInvocationResolver((invocationResolver) =>
          checkTeamLegality(boundContext, {
            regulation: input.regulation,
            resolver: invocationResolver,
          }),
        ),
      ),
    ),
  );
  const getTypeMatchupsTool = getTypeMatchupsDef.server(async (input) =>
    typeMatchupsOutputSchema.parse(
      attachTeamSnapshotId(
        await withInvocationResolver((invocationResolver) =>
          getTypeMatchups(input, invocationResolver, boundContext.roster),
        ),
      ),
    ),
  );
  const getMetagameSnapshotTool = getMetagameSnapshotDef.server(async (input) =>
    metagameOutputSchema.parse(
      attachTeamSnapshotId(
        await getMetagameSnapshot({ battleFormat: boundContext.battleFormat }, input, {
          ...(deps.metagameFetch ? { fetchImpl: deps.metagameFetch } : {}),
          ...(deps.metagameTimeoutMs === undefined ? {} : { timeoutMs: deps.metagameTimeoutMs }),
          ...(deps.now ? { now: deps.now } : {}),
        }),
      ),
    ),
  );
  const analyzeTeamStructureTool = analyzeTeamStructureDef.server(async () =>
    analysisOutputSchema.parse(
      attachTeamSnapshotId(
        await withInvocationResolver((invocationResolver) =>
          analyzeTeamStructure(boundContext, { resolver: invocationResolver }),
        ),
      ),
    ),
  );
  const findSlotCandidatesTool = findSlotCandidatesDef.server(async (input) =>
    candidatesOutputSchema.parse(
      attachTeamSnapshotId(
        await withInvocationResolver((invocationResolver) =>
          findSlotCandidates(boundContext, input, { resolver: invocationResolver }),
        ),
      ),
    ),
  );
  const previewTeamChangeTool = previewTeamChangeDef.server(async (input) =>
    previewOutputSchema.parse(
      attachTeamSnapshotId(
        await withInvocationResolver((invocationResolver) =>
          previewTeamChange(boundContext, input, { resolver: invocationResolver }),
        ),
      ),
    ),
  );
  const suggestTeamChangeTool = suggestTeamChangeDef.server(async (input) =>
    suggestOutputSchema.parse(
      await withInvocationResolver((invocationResolver) =>
        suggestTeamChange(boundContext, input, { resolver: invocationResolver }),
      ),
    ),
  );
  return [
    lookupBattleDataTool,
    checkTeamLegalityTool,
    getTypeMatchupsTool,
    getMetagameSnapshotTool,
    analyzeTeamStructureTool,
    findSlotCandidatesTool,
    previewTeamChangeTool,
    suggestTeamChangeTool,
  ] as const;
}

export function createAdvisorServerTools(
  context: AdvisorToolContext,
  deps: AdvisorToolDependencies = {},
) {
  return createToolDefinitions(context, deps);
}

export { checkTeamLegality } from "#vgclaw/lib/teams/advisor-tools/legality.ts";
export { getTypeMatchups, lookupBattleData } from "#vgclaw/lib/teams/advisor-tools/lookup.ts";
export {
  getMetagameSnapshot,
  metagameUsageLimitation,
  parsePikalyticsChampionsHtml,
} from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
export { analyzeTeamStructure } from "#vgclaw/lib/teams/advisor-tools/analysis.ts";
export { findSlotCandidates } from "#vgclaw/lib/teams/advisor-tools/candidates.ts";
export {
  previewTeamChange,
  previewTeamChangeInputSchema,
} from "#vgclaw/lib/teams/advisor-tools/preview.ts";
export {
  suggestTeamChange,
  suggestTeamChangeInputSchema,
  suggestOutputSchema,
  suggestRejectedSchema,
} from "#vgclaw/lib/teams/advisor-tools/suggest.ts";
export {
  createReferenceResolver,
  getSharedReferenceResolver,
  resolveSpecies,
  resolveNature,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
export {
  createDefaultPokeApiResolver,
  parsePokeApiResourceUrl,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
export {
  createResultMeta,
  provenance,
  snapshotRegulations,
} from "#vgclaw/lib/teams/advisor-tools/data.ts";
export {
  createBoundedReferenceResolver,
  DEFAULT_MAX_CONCURRENT_RESOLUTIONS,
  DEFAULT_RESOLUTION_TIMEOUT_MS,
  ensureBoundedReferenceResolver,
  isBoundedReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";

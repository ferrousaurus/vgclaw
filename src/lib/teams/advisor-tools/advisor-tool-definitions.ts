import { toolDefinition } from "@tanstack/ai";
import { z } from "zod";
import { previewTeamChangeInputSchema } from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import { suggestToolName } from "#vgclaw/lib/teams/advisor-suggest.ts";
import {
  suggestOutputSchema,
  suggestTeamChangeInputSchema,
} from "#vgclaw/lib/teams/advisor-tools/suggest.ts";

export function createMetaSchema() {
  return z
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
}

export function createRegulationCheckSchema() {
  return z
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
}

type MetaSchema = ReturnType<typeof createMetaSchema>;
type RegulationCheckSchema = ReturnType<typeof createRegulationCheckSchema>;

export function createLookupToolDefinition(
  metaSchema: MetaSchema,
  regulationCheckSchema: RegulationCheckSchema,
) {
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
  const definition = toolDefinition({
    name: "lookup_battle_data",
    description:
      "Look up one Pokémon species, move, ability, or held item in the package-backed Pokémon Champions reference dataset (@pkmn/dex and @pkmn/mods/champions), or run a bounded search (max 20 results). " +
      "Exact lookups accept local names/Dex ids or strict PokeAPI resource URLs; unknown move/ability/item references may use bounded PokeAPI backup details, while species stay package-only. Unknown references are reported as unknown or not in the reference dataset. " +
      "An exact lookup stays exact whenever query is present: search filters (types, category, learnsMove, ability, limit) sent with a query are rejected as invalid_input (filters_with_exact_query), not treated as a search. Search filters require a call with no query. " +
      "Search mode accepts optional query plus kind, known type filter (species/move), move category, species learnsMove/ability filters, and optional regulation tag; unknown filters are reported and never guessed. " +
      "Package data records no historical regulation tags; membership and current regulation validity are always unknown. Read-only.",
    inputSchema: z.strictObject({
      query: z.string().min(1).max(300).optional().meta({
        description:
          "Exact name/Dex id/PokeAPI URL; or search text only when no search filter fields are present",
      }),
      kind: z
        .enum(["species", "move", "ability", "item"])
        .optional()
        .meta({ description: "Resource kind; optional for exact ambiguity checks" }),
      regulation: z.string().max(80).optional().meta({
        description: "Optional regulation tag; package data records no tags, so tags yield unknown",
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
    }),
    outputSchema: lookupOutputSchema,
  });
  return { definition, outputSchema: lookupOutputSchema };
}

export function createLegalityToolDefinition(
  metaSchema: MetaSchema,
  regulationCheckSchema: RegulationCheckSchema,
) {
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
  const definition = toolDefinition({
    name: "check_team_legality",
    description:
      "Validate the server-bound current team roster against the package-backed reference dataset. " +
      "Checks species/move/ability/item references, learnsets, abilities, Mega Stone compatibility, duplicate base species/items/moves, and the 32-per-stat / 66-total stat-point budget. " +
      "Partial sets are allowed and reported as incomplete; unresolved references are reported as unknown. " +
      "Does not write changes and does not establish current regulation legality; package data records no historical regulation tags.",
    inputSchema: z.strictObject({
      regulation: z.string().max(80).optional().meta({
        description:
          "Optional regulation tag; package data records no tags, so tags yield unknown membership",
      }),
    }),
    outputSchema: legalityOutputSchema,
  });
  return { definition, outputSchema: legalityOutputSchema };
}

export function createTypeMatchupsToolDefinition(metaSchema: MetaSchema) {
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
  const definition = toolDefinition({
    name: "get_type_matchups",
    description:
      "Compute deterministic Pokémon Champions type-chart matchups. With no arguments, analyze the server-bound current roster: per-member defensive profiles, ability immunities, confirmed damaging move coverage, and unknowns. " +
      "With species or 1-2 types (and optional up to 8 moves/ability), compute that specific matchup profile. Missing chart entries default to neutral 1x; no attacks/unknown types are reported as unknown coverage rather than neutral. " +
      "Type-chart and ability immunities are listed separately with caveats. Read-only.",
    inputSchema: z.strictObject({
      species: z.string().max(200).optional(),
      types: z.array(z.string().max(30)).min(1).max(2).optional(),
      moves: z
        .array(z.string().max(400))
        .max(8)
        .optional()
        .meta({ description: "Optional move names/URLs for per-move offensive profiles" }),
      ability: z.string().max(400).optional(),
    }),
    outputSchema: typeMatchupsOutputSchema,
  });
  return { definition, outputSchema: typeMatchupsOutputSchema };
}

export function createMetagameToolDefinition(metaSchema: MetaSchema) {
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
  const definition = toolDefinition({
    name: "get_metagame_snapshot",
    description:
      "Fetch a bounded, parsed Pokémon Champions VGC doubles usage snapshot from the fixed allowlisted Pikalytics URL https://www.pikalytics.com/champions. " +
      "Returns structured unavailable when the source cannot be fetched or parsed; never fabricates a static proxy. " +
      "Singles returns unavailable instead of reusing doubles usage. Read-only. " +
      "This tool returns top-species usage rows only; it does not provide common sets, items, moves, teammates, or threat matchup calculations.",
    inputSchema: z.strictObject({
      limit: z
        .number()
        .int()
        .min(1)
        .max(20)
        .optional()
        .meta({ description: "Maximum usage rows (default 10, max 20)" }),
    }),
    outputSchema: metagameOutputSchema,
  });
  return { definition, outputSchema: metagameOutputSchema };
}

export function createAnalysisToolDefinition(metaSchema: MetaSchema) {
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
  const definition = toolDefinition({
    name: "analyze_team_structure",
    description:
      "Analyze the server-bound current team from actual confirmed moves, abilities, items, types, and SP/natures. " +
      "Takes no arguments: call it with an empty argument object; the validated team snapshot is already bound on the server. " +
      "Returns role hypotheses, speed tiers, archetype hypotheses, pair evidence, win-condition hypotheses, and gaps. " +
      "Doubles runs guarded bring-four analysis only when at least 4 slots are populated; singles reports hazards/pivots/status instead. " +
      "No battle simulation or computed damage; unknown/partial references are reported explicitly. Read-only.",
    // Non-strict on purpose: some models cannot emit an empty argument object
    // and invent keys instead. Stripping them lets the call succeed against
    // the server-bound snapshot rather than looping on validation errors.
    inputSchema: z.object({}),
    outputSchema: analysisOutputSchema,
  });
  return { definition, outputSchema: analysisOutputSchema };
}

export function createCandidatesToolDefinition(metaSchema: MetaSchema) {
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
  const definition = toolDefinition({
    name: "find_slot_candidates",
    description:
      "Return a shortlist of at most 3 species-only candidates from the package reference dataset matching a requested role, type, or gap for one roster slot. " +
      "Scoring is transparent and includes trade-offs; excludes duplicate base species and does not invent historical regulation membership (package data records no regulation tags). " +
      "Does not generate a full moveset, item, ability, or SP spread; the model explains the choices. Unknown regulation tags yield unknown, not valid. Read-only.",
    inputSchema: z.strictObject({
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
    }),
    outputSchema: candidatesOutputSchema,
  });
  return { definition, outputSchema: candidatesOutputSchema };
}

export function createPreviewToolDefinition(metaSchema: MetaSchema) {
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
  const definition = toolDefinition({
    name: "preview_team_change",
    description:
      "Preview one focused patch to a single slot 1-6 (species, one move index 1-4, atomic four-move replacement, item, ability, nature, or stat points) on the server-bound roster. " +
      "Changing to a different species resets the slot like the editor before applying explicit patch fields. " +
      "Resolves editor identifiers, validates the proposed roster with rosterSchema and checkTeamLegality, rejects invalid point budgets and unknown input, " +
      "and returns immutable read-only before/after snapshots, diff, and coverage impact. Never persists or applies changes.",
    inputSchema: previewTeamChangeInputSchema,
    outputSchema: previewOutputSchema,
  });
  return { definition, outputSchema: previewOutputSchema };
}

export function createSuggestToolDefinition() {
  const definition = toolDefinition({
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
  return { definition, outputSchema: suggestOutputSchema };
}

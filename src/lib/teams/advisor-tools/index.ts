import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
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
import { previewTeamChange } from "#vgclaw/lib/teams/advisor-tools/preview.ts";
import type { PokeApiResourceResolver } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import {
  createBoundedReferenceResolver,
  type ResolutionBudgetOptions,
} from "#vgclaw/lib/teams/advisor-tools/resolution-bounds.ts";
import {
  createAnalysisToolDefinition,
  createCandidatesToolDefinition,
  createLegalityToolDefinition,
  createLookupToolDefinition,
  createMetaSchema,
  createMetagameToolDefinition,
  createPreviewToolDefinition,
  createRegulationCheckSchema,
  createSuggestToolDefinition,
  createTypeMatchupsToolDefinition,
} from "#vgclaw/lib/teams/advisor-tools/advisor-tool-definitions.ts";
import { suggestTeamChange } from "#vgclaw/lib/teams/advisor-tools/suggest.ts";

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

  const metaSchema = createMetaSchema();
  const regulationCheckSchema = createRegulationCheckSchema();
  const { definition: lookupBattleDataDef, outputSchema: lookupOutputSchema } =
    createLookupToolDefinition(metaSchema, regulationCheckSchema);
  const { definition: checkTeamLegalityDef, outputSchema: legalityOutputSchema } =
    createLegalityToolDefinition(metaSchema, regulationCheckSchema);
  const { definition: getTypeMatchupsDef, outputSchema: typeMatchupsOutputSchema } =
    createTypeMatchupsToolDefinition(metaSchema);
  const { definition: getMetagameSnapshotDef, outputSchema: metagameOutputSchema } =
    createMetagameToolDefinition(metaSchema);
  const { definition: analyzeTeamStructureDef, outputSchema: analysisOutputSchema } =
    createAnalysisToolDefinition(metaSchema);
  const { definition: findSlotCandidatesDef, outputSchema: candidatesOutputSchema } =
    createCandidatesToolDefinition(metaSchema);
  const { definition: previewTeamChangeDef, outputSchema: previewOutputSchema } =
    createPreviewToolDefinition(metaSchema);
  const { definition: suggestTeamChangeDef, outputSchema: suggestOutputSchema } =
    createSuggestToolDefinition();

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

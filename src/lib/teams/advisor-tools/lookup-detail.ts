import { checkRegulation } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import type { LookupKind } from "#vgclaw/lib/teams/advisor-tools/lookup-types.ts";
import type {
  ReferenceResolver,
  SpeciesResolution,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { describeAbilityImmunity } from "#vgclaw/lib/teams/advisor-tools/type-matchups.ts";

export function lookupRegulationCheck(
  match: { kind: LookupKind; resolution: unknown },
  regulation: string | undefined,
) {
  if (match.kind === "species") {
    return checkRegulation(
      (match.resolution as Extract<SpeciesResolution, { status: "ok" }>).entry.regulations,
      regulation,
    );
  }
  if (match.kind === "item") {
    return checkRegulation(
      (
        match.resolution as Extract<
          Awaited<ReturnType<ReferenceResolver["resolveItem"]>>,
          { status: "ok" }
        >
      ).entry.regulations,
      regulation,
    );
  }
  return checkRegulation(undefined, regulation);
}

export function regulationFilterStatus(
  requestedTag: string | null,
  kind: LookupKind | undefined,
): "not_requested" | "not_recorded_for_kind" | "applied_snapshot_tags_filter" {
  if (requestedTag === null) {
    return "not_requested";
  }
  if (kind === "move" || kind === "ability") {
    return "not_recorded_for_kind";
  }
  return "applied_snapshot_tags_filter";
}

export function buildLookupDetail(
  kind: LookupKind,
  resolution: unknown,
  regulation: string | undefined,
): Record<string, unknown> {
  if (kind === "species") {
    const resolved = resolution as Extract<SpeciesResolution, { status: "ok" }>;
    const selectedMega = resolved.isMegaForm && resolved.mega ? resolved.mega : undefined;
    return {
      kind: "species",
      assetKey: resolved.assetKey,
      canonicalName: resolved.canonicalName,
      dexId: resolved.dexId,
      isMegaForm: resolved.isMegaForm,
      referenceSource: "package",
      packageAvailability: "in_reference_dataset",
      ...(selectedMega
        ? {
            mega: {
              ...selectedMega,
              regulationCheck: checkRegulation(selectedMega.regulations, regulation),
            },
          }
        : {}),
      types: selectedMega?.types ?? resolved.entry.types,
      baseStats: selectedMega?.baseStats ?? resolved.entry.baseStats,
      abilities: resolved.entry.abilities,
      moves: resolved.entry.moves,
      baseProfile: {
        types: resolved.entry.types,
        baseStats: resolved.entry.baseStats,
        abilities: resolved.entry.abilities,
      },
      megaForms: (resolved.entry.mega ?? []).map((mega) => ({
        ...mega,
        conditional: true,
        note: "Conditional on holding the matching Mega Stone and Mega Evolving; Mega types/stats/ability are separate from the base profile.",
        regulationCheck: checkRegulation(mega.regulations, regulation),
      })),
      regulationCheck: checkRegulation(resolved.entry.regulations, regulation),
    };
  }
  if (kind === "move") {
    const resolved = resolution as Extract<
      Awaited<ReturnType<ReferenceResolver["resolveMove"]>>,
      { status: "ok" }
    >;
    return {
      kind: "move",
      canonicalName: resolved.canonicalName,
      editorId: resolved.editorId,
      editorUrl: resolved.editorUrl,
      type: resolved.entry.type,
      category: resolved.entry.category,
      power: resolved.entry.power,
      accuracy: resolved.entry.accuracy,
      accuracyNote:
        resolved.entry.accuracy === 101
          ? "101 is the always-hits sentinel, not 101 percent."
          : null,
      pp: resolved.entry.pp ?? null,
      priority: resolved.entry.priority ?? 0,
      target: resolved.entry.target ?? null,
      effect: resolved.entry.effect ?? "",
      ...(resolved.referenceSource
        ? {
            referenceSource: resolved.referenceSource,
            packageAvailability: resolved.packageAvailability ?? null,
          }
        : {}),
    };
  }
  if (kind === "ability") {
    const resolved = resolution as Extract<
      Awaited<ReturnType<ReferenceResolver["resolveAbility"]>>,
      { status: "ok" }
    >;
    return {
      kind: "ability",
      canonicalName: resolved.canonicalName,
      editorId: resolved.editorId,
      editorUrl: resolved.editorUrl,
      effect: resolved.entry.effect,
      stabModifier: resolved.entry.stabModifier ?? null,
      damageModifier: resolved.entry.damageModifier ?? null,
      damageCondition: resolved.entry.damageCondition ?? null,
      atkModifier: resolved.entry.atkModifier ?? null,
      spaModifier: resolved.entry.spaModifier ?? null,
      speedModifier: resolved.entry.speedModifier ?? null,
      abilityImmunity: describeAbilityImmunity(resolved.canonicalName),
      ...(resolved.referenceSource
        ? {
            referenceSource: resolved.referenceSource,
            packageAvailability: resolved.packageAvailability ?? null,
          }
        : {}),
    };
  }
  const resolved = resolution as Extract<
    Awaited<ReturnType<ReferenceResolver["resolveItem"]>>,
    { status: "ok" }
  >;
  return {
    kind: "item",
    canonicalName: resolved.canonicalName,
    editorId: resolved.editorId,
    editorUrl: resolved.editorUrl,
    category: resolved.entry.category,
    effect: resolved.entry.effect,
    damageModifier: resolved.entry.damageModifier ?? null,
    damageCondition: resolved.entry.damageCondition ?? null,
    speedModifier: resolved.entry.speedModifier ?? null,
    hpRestore: resolved.entry.hpRestore ?? null,
    ...(resolved.referenceSource
      ? {
          referenceSource: resolved.referenceSource,
          packageAvailability: resolved.packageAvailability ?? null,
        }
      : {}),
  };
}

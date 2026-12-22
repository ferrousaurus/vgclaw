import {
  getAbility,
  getItem,
  getMove,
  getNature,
  getSpecies,
  type NamedReference,
} from "#vgclaw/lib/teams/dex-reference.ts";

export type RosterReferenceKind = "species" | "nature" | "ability" | "item" | "move";

const references: Record<RosterReferenceKind, (value: string) => NamedReference> = {
  species: getSpecies,
  nature: getNature,
  ability: getAbility,
  item: getItem,
  move: getMove,
};

/** Resolves external names to VGClaw's named identifiers, never resource URLs. */
export function getRosterReference(
  kind: RosterReferenceKind,
  value: string,
): { id: string; name: string } | null {
  const entry = references[kind](value);
  return entry.exists ? { id: entry.id, name: entry.name } : null;
}

/** Roster identifiers are lowercase alphanumeric names, not provider URLs or numbers. */
export function isRosterId(value: string): boolean {
  return /^(?=.*[a-z])[a-z0-9]+$/.test(value);
}

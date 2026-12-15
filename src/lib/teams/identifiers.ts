import { Dex } from "@pkmn/dex";

export type RosterReferenceKind = "species" | "nature" | "ability" | "item" | "move";

/** Resolves external names to VGClaw's named identifiers, never resource URLs. */
export function getRosterReference(
  kind: RosterReferenceKind,
  value: string,
): { id: string; name: string } | null {
  const entries = {
    species: dex.species,
    nature: dex.natures,
    ability: dex.abilities,
    item: dex.items,
    move: dex.moves,
  };
  const entry = entries[kind].get(value);
  return entry.exists ? { id: entry.id, name: entry.name } : null;
}

/** Roster identifiers are lowercase alphanumeric names, not provider URLs or numbers. */
export function isRosterId(value: string): boolean {
  return /^(?=.*[a-z])[a-z0-9]+$/.test(value);
}

const dex = Dex.forGen(9);

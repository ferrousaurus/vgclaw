import type { RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { z } from "zod";

export const statLabels = {
  hp: "HP",
  atk: "Attack",
  def: "Defense",
  spa: "Sp. Atk",
  spd: "Sp. Def",
  spe: "Speed",
} as const;

export type StatKey = keyof typeof statLabels;

/** Canonical named identifiers render capitalized (for example "sableye" → "Sableye"). */
export function formatReferenceId(id: string): string {
  return id.length === 0 ? id : `${id.charAt(0).toUpperCase()}${id.slice(1)}`;
}

export function moveNumberFromField(field: string): number {
  // parseInt, not Number(): the slice keeps the trailing "]" (for example
  // "moves[2]" -> "2]"), which Number() cannot parse.
  // eslint-disable-next-line unicorn/prefer-number-coercion
  return Number.parseInt(field.slice("moves[".length), 10);
}

// --- Machine-checkable change records ----------------------------------------

const effectReferenceSchema = z.object({ id: z.string().min(1).max(256) }).strict();

const speciesEffectSchema = z
  .object({
    field: z.literal("species"),
    before: z.string().min(1).max(256).nullable(),
    after: z.string().min(1).max(256),
  })
  .strict();

const referenceEffectSchema = z
  .object({
    field: z.enum(["ability", "item", "moves[1]", "moves[2]", "moves[3]", "moves[4]"]),
    before: effectReferenceSchema.nullable(),
    after: effectReferenceSchema.nullable(),
  })
  .strict();

const natureEffectSchema = z
  .object({
    field: z.literal("nature"),
    before: z.string().min(1).max(32),
    after: z.string().min(1).max(32),
  })
  .strict();

const pointsEffectSchema = z
  .object({
    field: z.enum([
      "points.hp",
      "points.atk",
      "points.def",
      "points.spa",
      "points.spd",
      "points.spe",
    ]),
    before: z.number().int().min(0).max(32),
    after: z.number().int().min(0).max(32),
  })
  .strict();

export const suggestionEffectSchema = z.union([
  speciesEffectSchema,
  referenceEffectSchema,
  natureEffectSchema,
  pointsEffectSchema,
]);
export type SuggestionEffect = z.infer<typeof suggestionEffectSchema>;
export type SuggestionEffectField = SuggestionEffect["field"];

// --- Slot field access shared by the server emitter and the browser ----------

/** Reads the live value at one effect field; unknown fields read as null. */
export function readSlotFieldValue(slot: RosterSlot, field: string): unknown {
  if (slot === null) {
    return null;
  }
  if (field === "species") {
    return slot.id;
  }
  if (field === "ability") {
    return slot.ability;
  }
  if (field === "item") {
    return slot.item;
  }
  if (field === "nature") {
    return slot.nature;
  }
  if (field.startsWith("moves[")) {
    const moveNumber = moveNumberFromField(field);
    if (!Number.isInteger(moveNumber) || moveNumber < 1 || moveNumber > 4) {
      return null;
    }
    return slot.moves[moveNumber - 1] ?? null;
  }
  if (field.startsWith("points.")) {
    const stat = field.slice("points.".length);
    return stat in statLabels ? slot[stat as StatKey] : null;
  }
  return null;
}

/** Writes one effect value onto a slot clone; unknown fields are ignored. */
export function writeSlotFieldValue(
  slot: NonNullable<RosterSlot>,
  field: string,
  value: unknown,
): void {
  if (field === "species") {
    slot.id = value as string;
    return;
  }
  if (field === "ability") {
    slot.ability = value as { id: string } | null;
    return;
  }
  if (field === "item") {
    slot.item = value as { id: string } | null;
    return;
  }
  if (field === "nature") {
    slot.nature = value as string;
    return;
  }
  if (field.startsWith("moves[")) {
    const moveNumber = moveNumberFromField(field);
    if (!Number.isInteger(moveNumber) || moveNumber < 1 || moveNumber > 4) {
      return;
    }
    const moves = [
      slot.moves[0],
      slot.moves[1],
      slot.moves[2],
      slot.moves[3],
    ] as NonNullable<RosterSlot>["moves"];
    moves[moveNumber - 1] = value as { id: string } | null;
    slot.moves = moves;
    return;
  }
  if (field.startsWith("points.")) {
    const stat = field.slice("points.".length);
    if (stat in statLabels) {
      slot[stat as StatKey] = value as number;
    }
  }
}

/** Value a freshly reset slot holds before explicit patch fields are applied. */
export function resetSlotFieldValue(field: string): unknown {
  if (field === "nature") {
    return "hardy";
  }
  if (field.startsWith("points.")) {
    return 0;
  }
  return null;
}

/** Deep value equality for plain JSON roster data: no object identity, no key order. */
export function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length && left.every((value, index) => sameValue(value, right[index]))
    );
  }
  if (left && right && typeof left === "object" && typeof right === "object") {
    const a = left as Record<string, unknown>;
    const b = right as Record<string, unknown>;
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
    );
  }
  return false;
}

import { z } from "zod";
import { isRosterId } from "#vgclaw/lib/teams/identifiers.ts";
import { notesSchema } from "#vgclaw/lib/teams/notes.ts";

type MoveSlot = { id: string } | null;

/** IDs are VGClaw named identifiers (for example, "leftovers"); stats are native SPs. */
export type RosterSlot = {
  id: string;
  ability: { id: string } | null;
  moves: [MoveSlot, MoveSlot, MoveSlot, MoveSlot];
  item: { id: string } | null;
  nature: string;
  nickname: string;
  notes?: string;
  gender: "M" | "F" | "N" | null;
  shiny: boolean;
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
} | null;

export type Roster = [RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot];

export const maxStatPoints = 66;
const statKeys = ["hp", "atk", "def", "spa", "spd", "spe"] as const;
type StatKey = (typeof statKeys)[number];

const moveSlotSchema = z.object({ id: z.string() }).nullable();

const populatedSlotSchema = z.object({
  id: z.string(),
  ability: z.object({ id: z.string() }).nullable(),
  moves: z.tuple([moveSlotSchema, moveSlotSchema, moveSlotSchema, moveSlotSchema]),
  item: z.object({ id: z.string() }).nullable(),
  nature: z.string(),
  nickname: z.string().max(12),
  notes: notesSchema.optional(),
  gender: z.enum(["M", "F", "N"]).nullable(),
  shiny: z.boolean(),
  hp: z.number().int().min(0).max(32),
  atk: z.number().int().min(0).max(32),
  def: z.number().int().min(0).max(32),
  spa: z.number().int().min(0).max(32),
  spd: z.number().int().min(0).max(32),
  spe: z.number().int().min(0).max(32),
});

const slotStatTotal = (slot: Record<StatKey, number>) =>
  statKeys.reduce((total, key) => total + slot[key], 0);

export const rosterSlotSchema = populatedSlotSchema.refine(
  (slot) => slotStatTotal(slot) <= maxStatPoints,
  { message: `Stat points total must not exceed ${maxStatPoints}` },
);

const emptySlotSchema = z.null();

/** Read-boundary shape only: legacy saved teams can still contain provider URLs. */
export const storedRosterSchema: z.ZodType<Roster> = z.tuple([
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
]);

/** All new state and writes must use named IDs; reference availability is checked separately. */
export const rosterSchema: z.ZodType<Roster> = storedRosterSchema.superRefine((roster, context) => {
  roster.forEach((slot, index) => {
    if (slot === null) {
      return;
    }
    const references = [
      { value: slot.id, path: [index, "id"] },
      { value: slot.nature, path: [index, "nature"] },
      ...(slot.ability ? [{ value: slot.ability.id, path: [index, "ability", "id"] }] : []),
      ...(slot.item ? [{ value: slot.item.id, path: [index, "item", "id"] }] : []),
      ...slot.moves.flatMap((move, moveIndex) =>
        move ? [{ value: move.id, path: [index, "moves", moveIndex, "id"] }] : [],
      ),
    ];
    for (const reference of references) {
      if (!isRosterId(reference.value)) {
        context.addIssue({
          code: "custom",
          path: reference.path,
          message: "Use a canonical named roster ID, not a resource URL or display name.",
        });
      }
    }
  });
});

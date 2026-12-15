import { z } from "zod";

type MoveSlot = { id: string } | null;

export type RosterSlot = {
  id: string;
  ability: { id: string } | null;
  moves: [MoveSlot, MoveSlot, MoveSlot, MoveSlot];
  item: { id: string } | null;
  nature: string;
  nickname: string;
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

const rosterSlotSchema = populatedSlotSchema.refine(
  (slot) => slotStatTotal(slot) <= maxStatPoints,
  { message: `Stat points total must not exceed ${maxStatPoints}` },
);

const emptySlotSchema = z.null();

export const rosterSchema: z.ZodType<Roster> = z.tuple([
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
  z.union([rosterSlotSchema, emptySlotSchema]),
]);

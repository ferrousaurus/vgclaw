import { battleFormatSchema } from "#vgclaw/lib/teams/format.ts";
import { rosterSchema } from "#vgclaw/lib/teams/roster.ts";
import { notesSchema } from "#vgclaw/lib/teams/notes.ts";
import { z } from "zod";

export const advisorContextSchema = z.object({
  battleFormat: battleFormatSchema,
  description: notesSchema.optional(),
  roster: rosterSchema.refine(
    (roster) =>
      roster.every(
        (slot) =>
          slot === null ||
          (slot.id.length <= 256 &&
            slot.nature.length <= 32 &&
            (slot.ability?.id.length ?? 0) <= 256 &&
            (slot.item?.id.length ?? 0) <= 256 &&
            slot.moves.every((move) => (move?.id.length ?? 0) <= 256)),
      ),
    { message: "Advisor identifiers must be at most 256 characters; nature must be at most 32." },
  ),
});

export type AdvisorContext = z.infer<typeof advisorContextSchema>;

/** A malformed editor snapshot must not silently become an ungrounded general chat. */
export function parseAdvisorContext(forwardedProps: unknown) {
  if (
    forwardedProps === undefined ||
    forwardedProps === null ||
    (typeof forwardedProps === "object" &&
      !("battleFormat" in forwardedProps) &&
      !("description" in forwardedProps) &&
      !("roster" in forwardedProps))
  ) {
    return { status: "general" } as const;
  }

  const parsed = advisorContextSchema.safeParse(forwardedProps);
  return parsed.success
    ? ({ status: "advisor", context: parsed.data } as const)
    : ({ status: "invalid" } as const);
}

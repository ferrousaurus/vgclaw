import { z } from "zod";

export const maxNotesLength = 10_000;
export const notesSchema = z.string().max(maxNotesLength);

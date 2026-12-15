import { z } from "zod";

export const battleFormats = ["doubles", "singles"] as const;
export const battleFormatSchema = z.enum(battleFormats);
export type BattleFormat = z.infer<typeof battleFormatSchema>;

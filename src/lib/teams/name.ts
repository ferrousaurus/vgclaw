import { z } from "zod";

export const maxTeamNameLength = 100;

export const teamNameSchema = z
  .string()
  .max(maxTeamNameLength, "Team names must be 100 characters or fewer.");

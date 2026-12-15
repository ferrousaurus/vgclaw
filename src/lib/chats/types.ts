import type { UIMessage } from "@tanstack/ai";

export type TeamChatSummary = {
  id: string;
  title: string;
  updatedAt: Date;
};

/** Shape returned to the browser. Revision stays internal to save conflicts. */
export type TeamChat = {
  id: string;
  title: string;
  updatedAt: Date;
  messages: UIMessage[];
};

/** Internal storage record including the optimistic-concurrency revision. */
export type TeamChatRecord = TeamChat & {
  revision: number;
};

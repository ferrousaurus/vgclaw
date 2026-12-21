import type { UIMessage } from "@tanstack/ai";

/** Keep stored history authoritative; accept only new input and pending client-tool results. */
export function reconcileChatHistory(
  stored: UIMessage[],
  incoming: UIMessage[],
  clientToolName: string,
): UIMessage[] | null {
  const history = stored.filter((message) => hasContent(message));
  const submitted = incoming.filter((message) => hasContent(message));
  if (!history.every((message, index) => submitted[index]?.id === message.id)) {
    return null;
  }

  const additions = submitted.slice(history.length);
  if (additions.some((message) => message.role !== "user")) {
    return null;
  }

  const merged = history.map((message, index) => {
    const updates = submitted[index];
    const results: UIMessage["parts"] = [];
    const parts = message.parts.map((part) => {
      if (
        part.type !== "tool-call" ||
        part.name !== clientToolName ||
        part.output !== undefined ||
        message.parts.some(
          (result) => result.type === "tool-result" && result.toolCallId === part.id,
        )
      ) {
        return part;
      }

      const update = updates.parts.find(
        (candidate) => candidate.type === "tool-call" && candidate.id === part.id,
      );
      if (
        update?.type !== "tool-call" ||
        update.name !== part.name ||
        update.arguments !== part.arguments ||
        update.output === undefined
      ) {
        return part;
      }

      results.push(
        ...updates.parts.filter(
          (result) => result.type === "tool-result" && result.toolCallId === part.id,
        ),
      );
      return { ...part, output: update.output, state: update.state };
    });
    return { ...message, parts: [...parts, ...results] };
  });
  return [...merged, ...additions];
}

function hasContent(message: UIMessage): boolean {
  // SDK error events before the first token create independent random IDs in
  // each processor. Empty assistant placeholders are not conversation history.
  return (
    message.role !== "assistant" ||
    message.parts.some((part) => part.type !== "text" || part.content.trim().length > 0)
  );
}

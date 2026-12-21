import type { UIMessage } from "@tanstack/ai";

/** The metadata key holding the OpenRouter identifier that produced a message. */
export const CHAT_MODEL_METADATA_KEY = "model";

/** Read the model attribution from a message, if it carries one. */
export function chatModelOf(message: UIMessage): string | undefined {
  const value = message.metadata?.[CHAT_MODEL_METADATA_KEY];
  return typeof value === "string" ? value : undefined;
}

/**
 * Stamp the run's resolved OpenRouter identifier onto the assistant messages
 * this run created. Messages already present when the run started (priorIds),
 * user messages, and already-stamped messages are returned untouched, so a
 * historical message is never restamped with the current run's model.
 * Existing metadata keys survive.
 */
export function stampChatModelMessages(
  messages: readonly UIMessage[],
  priorIds: ReadonlySet<string>,
  model: string,
): UIMessage[] {
  return messages.map((message) => {
    if (
      message.role !== "assistant" ||
      priorIds.has(message.id) ||
      message.metadata?.[CHAT_MODEL_METADATA_KEY] !== undefined
    ) {
      return message;
    }
    return {
      ...message,
      metadata: { ...message.metadata, [CHAT_MODEL_METADATA_KEY]: model },
    };
  });
}

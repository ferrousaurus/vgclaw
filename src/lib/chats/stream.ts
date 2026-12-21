import { EventType, StreamProcessor, type StreamChunk, type UIMessage } from "@tanstack/ai";

/** The minimum time between transcript writes during one stream, in milliseconds. */
const SAVE_WINDOW_MS = 500;

/** Chunks that end a message part or tool interaction, offering a flush point. */
const BOUNDARY_CHUNKS = new Set<StreamChunk["type"]>([
  EventType.TEXT_MESSAGE_END,
  EventType.REASONING_MESSAGE_END,
  EventType.TOOL_CALL_END,
  EventType.TOOL_CALL_RESULT,
  EventType.STEP_FINISHED,
]);

/** Save changed transcripts at most once per 500ms window, plus a final flush. */
export async function* persistChatStream(
  stream: AsyncIterable<StreamChunk>,
  initialMessages: UIMessage[],
  save: (messages: UIMessage[]) => Promise<void>,
  now: () => number = () => Date.now(),
): AsyncGenerator<StreamChunk> {
  const processor = new StreamProcessor({ initialMessages });
  let savedTranscript = JSON.stringify(initialMessages);
  let lastWriteAt: number | null = null;
  let pending: { messages: UIMessage[]; transcript: string } | null = null;

  const windowElapsed = () => lastWriteAt === null || now() - lastWriteAt >= SAVE_WINDOW_MS;

  const write = async (messages: UIMessage[], transcript: string) => {
    pending = null;
    await save(messages);
    savedTranscript = transcript;
    lastWriteAt = now();
  };

  const flushPending = async () => {
    if (pending === null) {
      return;
    }
    const { messages, transcript } = pending;
    await write(messages, transcript);
  };

  try {
    for await (const chunk of stream) {
      processor.processChunk(chunk);
      const messages = processor.getMessages();
      const transcript = JSON.stringify(messages);
      if (transcript !== savedTranscript) {
        if (windowElapsed()) {
          await write(messages, transcript);
        } else {
          pending = { messages, transcript };
        }
      } else if (pending !== null && BOUNDARY_CHUNKS.has(chunk.type) && windowElapsed()) {
        await flushPending();
      }

      // In particular, RUN_FINISHED must not reach the browser before storage:
      // it can immediately trigger a client-tool continuation or Back navigation.
      if (chunk.type === EventType.RUN_FINISHED) {
        await flushPending();
      }

      yield chunk;
    }
  } finally {
    await flushPending();
  }
}

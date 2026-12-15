import { StreamProcessor, type StreamChunk, type UIMessage } from "@tanstack/ai";

/** Save each changed transcript before delivering it, including tool and partial replies. */
export async function* persistChatStream(
  stream: AsyncIterable<StreamChunk>,
  initialMessages: UIMessage[],
  save: (messages: UIMessage[]) => Promise<void>,
): AsyncGenerator<StreamChunk> {
  const processor = new StreamProcessor({ initialMessages });
  let savedTranscript = JSON.stringify(initialMessages);

  for await (const chunk of stream) {
    processor.processChunk(chunk);
    const messages = processor.getMessages();
    const transcript = JSON.stringify(messages);
    if (transcript !== savedTranscript) {
      // In particular, RUN_FINISHED must not reach the browser before storage:
      // it can immediately trigger a client-tool continuation or Back navigation.
      await save(messages);
      savedTranscript = transcript;
    }
    yield chunk;
  }
}

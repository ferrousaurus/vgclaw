export const maxMetagameResponseBytes = 2_000_000;
export const maxPokeApiResponseBytes = 262_144;

export type BoundedTextResult =
  | { status: "ok"; text: string; bytes: number }
  | { status: "too_large"; limitBytes: number }
  | { status: "read_failed" };

export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
): Promise<BoundedTextResult> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { status: "too_large", limitBytes: maxBytes };
    }
  }

  const reader = response.body?.getReader();
  if (reader === undefined) {
    try {
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > maxBytes) {
        return { status: "too_large", limitBytes: maxBytes };
      }
      return {
        status: "ok",
        text: new TextDecoder().decode(buffer),
        bytes: buffer.byteLength,
      };
    } catch {
      return { status: "read_failed" };
    }
  }

  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value === undefined) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { status: "too_large", limitBytes: maxBytes };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { status: "ok", text, bytes: totalBytes };
  } catch {
    await reader.cancel().catch(() => {});
    return { status: "read_failed" };
  } finally {
    reader.releaseLock();
  }
}

import { ApiError } from "./responses";

export async function boundedJson(message: Request | Response, maxBytes: number): Promise<unknown> {
  const reader = message.body?.getReader();
  if (!reader) throw new ApiError("Expected JSON");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "",
    bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new ApiError("JSON body too large", 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

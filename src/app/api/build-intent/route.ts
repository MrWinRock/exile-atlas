import { interpretOllama } from "@/server/ollama";
import { requestSchema } from "@/lib/build-intent";
import { getConfig } from "@/server/config";
import { assertSameOrigin, ApiError, errorResponse } from "@/server/responses";
import { interpretPrompt, reserveCall } from "@/server/build-intent";

async function readPrompt(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    throw new ApiError("Expected JSON", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError("Prompt missing");
  const decoder = new TextDecoder();
  let text = "",
    bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 4096) {
      await reader.cancel();
      throw new ApiError("Prompt too large", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return requestSchema.parse(JSON.parse(text + decoder.decode())).prompt;
  } catch {
    throw new ApiError("Enter a build request of up to 500 characters.");
  }
}

export async function POST(request: Request) {
  let prompt: string;
  try {
    assertSameOrigin(request, getConfig().appUrl);
    prompt = await readPrompt(request);
  } catch (error) {
    return errorResponse(error);
  }
  const provider = process.env.BUILD_AI_PROVIDER || "openai";
  const key = process.env.BUILD_OPENAI_API_KEY;
  const limit = Number(process.env.BUILD_AI_DAILY_LIMIT);
  const local = (reason: string) =>
    Response.json({ reason }, { headers: { "Cache-Control": "no-store" } });
  if (!Number.isSafeInteger(limit) || limit <= 0) return local("disabled");
  if (provider !== "ollama" && (provider !== "openai" || !key)) return local("disabled");
  try {
    if (!(await reserveCall(request, limit))) return local("budget");
    const intent =
      provider === "ollama"
        ? (await interpretOllama(prompt, request.signal)).intent
        : await interpretPrompt(prompt, key!, request.signal);
    return Response.json({ intent, provider }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return local("unavailable");
  }
}

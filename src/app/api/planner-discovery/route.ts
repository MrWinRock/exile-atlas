import { boundedJson } from "@/server/bounded-json";
import { getConfig } from "@/server/config";
import { assertSameOrigin, ApiError, errorResponse } from "@/server/responses";
import { discover, discoveryPolicy, discoveryQuery } from "@/server/game-data/planner-discovery";
import { loadKnowledge } from "@/server/game-data/planner-knowledge";

const headers = { "Cache-Control": "no-store" };
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, getConfig().appUrl);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new ApiError("Expected JSON", 415);
    const data = await boundedJson(request, 16384).catch((error) => {
      if (error instanceof ApiError) throw error;
      throw new ApiError("Invalid JSON");
    });
    // CLI numbers arrive as strings. Do not coerce booleans, null or arrays
    // from a JSON client into valid levels, ranks or socket counts.
    if (data && typeof data === "object") {
      for (const [key, value] of Object.entries(data)) {
        if (["level", "rank", "utilitySockets"].includes(key) && typeof value !== "number")
          throw new ApiError("Expected a numeric " + key);
      }
    }
    const parsed = discoveryQuery.safeParse(data);
    if (!parsed.success) throw new ApiError("Invalid planner discovery request");
    const search = await loadKnowledge().catch(() => {
      throw new ApiError("Verified planner evidence unavailable", 503);
    });
    const result = await discover(search, parsed.data, discoveryPolicy(request));
    return Response.json(result, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

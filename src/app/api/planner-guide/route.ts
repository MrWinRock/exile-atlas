import { buildGuideSchema } from "@/lib/build-guide";
import { boundedJson } from "@/server/bounded-json";
import { getConfig } from "@/server/config";
import { ApiError, assertSameOrigin, errorResponse } from "@/server/responses";
import { generateBuildGuide, guideRequestSchema } from "@/server/game-data/planner-guide";
import { loadKnowledge } from "@/server/game-data/planner-knowledge";

const headers = { "Cache-Control": "no-store" };

const routeSchema = guideRequestSchema.extend({
  existingGuide: buildGuideSchema.optional(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request, getConfig().appUrl);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      throw new ApiError("Expected JSON", 415);
    }
    const data = await boundedJson(request, 262144).catch((error) => {
      if (error instanceof ApiError) throw error;
      throw new ApiError("Invalid JSON");
    });
    const parsed = routeSchema.safeParse(data);
    if (!parsed.success) {
      throw new ApiError("Invalid build guide request");
    }
    const search = await loadKnowledge().catch(() => {
      throw new ApiError("Verified planner evidence unavailable", 503);
    });
    const { existingGuide, ...guideInput } = parsed.data;
    const guide = await generateBuildGuide(search, guideInput, { existingGuide });
    return Response.json(guide, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

import { z } from "zod";
import { boundedJson } from "@/server/bounded-json";
import { getConfig } from "@/server/config";
import { assertSameOrigin, ApiError, errorResponse } from "@/server/responses";
import { discover, discoveryPolicy, discoveryQuery } from "@/server/game-data/planner-discovery";
import { loadKnowledge } from "@/server/game-data/planner-knowledge";

const headers = { "Cache-Control": "no-store" };
export async function GET() {
  try {
    const search = await loadKnowledge();
    const ascendancies = search.tree.ascendancies.map((a) => ({
      base: a.base,
      name: a.name,
      id: a.id,
    }));
    const families = new Set<string>(),
      skills = new Set<string>();
    for (const kind of ["weapon", "gem"] as const) {
      for (let offset = 0; ; offset += 20) {
        const page = search({
          kind,
          role: kind === "gem" ? "skill" : undefined,
          limit: 20,
          offset,
        });
        for (const hit of page.results) {
          if (kind === "weapon")
            families.add(
              hit.facts.subType === "Warstaff" ? "Quarterstaff" : String(hit.facts.type),
            );
          else skills.add(hit.name);
        }
        if (offset + 20 >= page.total) break;
      }
    }
    return Response.json(
      { ascendancies, weapons: [...families].sort(), skills: [...skills].sort() },
      { headers },
    );
  } catch {
    return errorResponse(new ApiError("Verified planner evidence unavailable", 503));
  }
}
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
    const parsed = discoveryQuery.extend({ useAI: z.boolean().default(true) }).safeParse(data);
    if (!parsed.success) throw new ApiError("Invalid planner discovery request");
    const search = await loadKnowledge().catch(() => {
      throw new ApiError("Verified planner evidence unavailable", 503);
    });
    const { useAI, ...input } = parsed.data;
    const policy = discoveryPolicy(request);
    if (!useAI) policy.reserve = async () => "disabled";
    const result = await discover(search, input, policy);
    return Response.json(result, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

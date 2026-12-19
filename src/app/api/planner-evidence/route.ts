import { buildEvidence, evidenceQuery } from "@/server/game-data/planner-evidence";
import { loadKnowledge } from "@/server/game-data/planner-knowledge";

const headers = { "Cache-Control": "no-store" };
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const support = params.getAll("support");
  params.delete("support");
  const parsed = evidenceQuery.safeParse({ ...Object.fromEntries(params), support });
  if (!parsed.success || new Set(params.keys()).size !== params.size)
    return Response.json(
      { error: "Expected a class, weapon, skill and up to three supports." },
      { status: 400, headers },
    );
  try {
    const search = await loadKnowledge();
    return Response.json(buildEvidence(search, parsed.data), { headers });
  } catch {
    return Response.json(
      { error: "Verified planner evidence unavailable." },
      { status: 503, headers },
    );
  }
}

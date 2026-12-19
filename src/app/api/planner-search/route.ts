import { loadKnowledge } from "@/server/game-data/planner-knowledge";
import { searchQuery } from "@/server/game-data/planner-search";

const headers = { "Cache-Control": "no-store" };
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const parsed = searchQuery.safeParse(Object.fromEntries(params));
  if (!parsed.success || new Set(params.keys()).size !== params.size)
    return Response.json(
      { error: "Invalid mechanics search parameters." },
      { status: 400, headers },
    );
  try {
    const search = await loadKnowledge();
    return Response.json(search(parsed.data), { headers });
  } catch {
    return Response.json({ error: "Verified planner data unavailable." }, { status: 503, headers });
  }
}

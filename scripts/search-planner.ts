import { parseArgs } from "node:util";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import { searchQuery } from "../src/server/game-data/planner-search";

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    name: { type: "string" },
    role: { type: "string" },
    id: { type: "string" },
    kind: { type: "string" },
    class: { type: "string" },
    ascendancy: { type: "string" },
    tag: { type: "string" },
    limit: { type: "string" },
    offset: { type: "string" },
  },
});
const query = searchQuery.parse({ ...values, q: positionals.join(" ") });
try {
  const search = await loadKnowledge();
  console.log(JSON.stringify(search(query), null, 2));
} catch (error) {
  console.error("Run bun run planner:ingest to restore verified data.", error);
  process.exitCode = 1;
}

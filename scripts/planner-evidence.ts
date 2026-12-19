import { parseArgs } from "node:util";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import { buildEvidence, evidenceQuery } from "../src/server/game-data/planner-evidence";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    class: { type: "string" },
    ascendancy: { type: "string" },
    focus: { type: "string" },
    weapon: { type: "string" },
    skill: { type: "string" },
    support: { type: "string", multiple: true },
    rank: { type: "string" },
  },
});
const parsed = evidenceQuery.safeParse(values);
if (!parsed.success) {
  console.error(
    'Usage: bun run planner:evidence --class Monk --weapon "Wrapped Quarterstaff" --skill "Glacial Cascade" [--ascendancy Invoker] [--support "Life Leech I"] [--focus Cold] [--rank 1]',
  );
  process.exitCode = 1;
} else {
  const search = await loadKnowledge();
  console.log(JSON.stringify(buildEvidence(search, parsed.data)));
}

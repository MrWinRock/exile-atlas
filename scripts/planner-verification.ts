// Candidate selection is confined to command-line regression scripts.
import { readFile } from "node:fs/promises";
import reviewed from "./planner-sources.lock.json";
import { hash } from "./ingest-planner";
import { indexMechanics } from "../src/server/game-data/planner-search";
const candidate = process.argv[2];
if (candidate !== undefined && !/^[a-f0-9]{64}$/.test(candidate))
  throw Error("Expected candidate SHA-256");
const folder = candidate ? "data/planner/staging/" + candidate : "data/planner/" + reviewed.patch;
export const lock: typeof reviewed = candidate
  ? JSON.parse(await readFile(folder + "/candidate.lock.json", "utf8"))
  : reviewed;
export const content = await readFile(folder + "/snapshot.json", "utf8");
if (
  hash(content) !== (candidate ?? reviewed.snapshotSha256) ||
  lock.snapshotSha256 !== hash(content)
)
  throw Error("Snapshot mismatch");
export function loadKnowledge() {
  return indexMechanics(JSON.parse(content), lock);
}

import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import lock from "../../../scripts/planner-sources.lock.json";
import { indexMechanics, type MechanicsData } from "./planner-search";

export function verifiedIndex(content: Buffer) {
  if (createHash("sha256").update(content).digest("hex") !== lock.snapshotSha256)
    throw new Error("Planner snapshot differs from the reviewed lock");
  return indexMechanics(JSON.parse(content.toString("utf8")) as MechanicsData);
}

// The importer atomically replaces the file. Share one build per file version,
// and never fall back to the previous index after a replacement fails validation.
export function createKnowledgeLoader(path: string, build = verifiedIndex) {
  let cache: { version: string; pending: Promise<ReturnType<typeof indexMechanics>> } | undefined;
  return async function load() {
    const info = await stat(path, { bigint: true });
    const version = [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(":");
    if (cache?.version === version) return cache.pending;
    const pending = readFile(path).then(build);
    cache = { version, pending };
    try {
      return await pending;
    } catch (error) {
      if (cache?.pending === pending) cache = undefined;
      throw error;
    }
  };
}
export const loadKnowledge = createKnowledgeLoader("data/planner/" + lock.patch + "/snapshot.json");

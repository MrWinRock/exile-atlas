import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import lock from "../../../scripts/planner-sources.lock.json";
import { normalizeTree } from "../../lib/tree";

export function verifiedPlannerTree(bytes: Buffer) {
  const expected = lock.sources.find(s => s.file === "tree.json")?.sha256;
  if (createHash("sha256").update(bytes).digest("hex") !== expected)
    throw new Error("Planner tree differs from the reviewed lock");
  return {
    ...normalizeTree(JSON.parse(bytes.toString("utf8"))),
    source: "GGG passive tree · bundled " + lock.patch,
    revision: lock.treeCommit,
  };
}

export async function loadPlannerTree(patch = lock.patch) {
  if (patch !== lock.patch) throw new Error("Planner tree patch mismatch");
  return verifiedPlannerTree(await readFile("data/planner/" + lock.patch + "/raw/tree.json"));
}

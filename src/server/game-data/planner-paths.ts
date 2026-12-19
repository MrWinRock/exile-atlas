import type { MechanicsData } from "./planner-search";
import type { Check } from "./planner-budgets";

type Allocation = {
  class: string;
  ascendancy?: string;
  passive: string[];
  points?: number;
  ascendancyPoints?: number;
};

// Tree edges use export hashes. Keep unnamed starts in the graph even when
// they aren't searchable. Never fill a gap with an unallocated connector.
export function checkPaths(
  tree: Pick<MechanicsData, "nodes" | "classes" | "ascendancies">,
  request: Allocation,
  check: Check,
) {
  const { passive, points, ascendancyPoints } = request;
  if (!passive.length && points === undefined && ascendancyPoints === undefined) return;
  const index = tree.classes.findIndex((c) => c.name.toLowerCase() === request.class.toLowerCase());
  const branch = tree.ascendancies.find(
    (a) =>
      a.classIndex === index &&
      [a.name, a.id].some((name) => name?.toLowerCase() === request.ascendancy?.toLowerCase()),
  );
  const byHash = new Map(tree.nodes.map((n) => [n.hash, n]));
  const start = tree.nodes.find(
    (n) => n.classStartIndex !== undefined && [n.classStartIndex].flat().includes(index),
  );
  const ascStart =
    branch && tree.nodes.find((n) => n.isAscendancyStart && n.ascendancyId === branch.id);
  const counts = { points: 0, ascendancyPoints: 0 };
  const selected = new Set(passive);
  if (selected.size !== passive.length) check("path", false, "Duplicate passive hash");
  const allowed = new Set<string>();
  let missing = false;
  for (const hash of selected) {
    const node = byHash.get(hash);
    if (!node || !node.id) {
      check("path", null, "Unknown passive hash or missing ID", hash);
      missing = true;
      continue;
    }
    if (node.isAscendancyStart || node.classStartIndex !== undefined) {
      check("path", false, "Starts are implicit and cannot be allocated", hash);
      continue;
    }
    if (node.ascendancyId && !branch) {
      check("path", null, "Select the matching ascendancy", hash);
      continue;
    }
    if (node.ascendancyId && node.ascendancyId !== branch?.id) {
      check("path", false, "Passive belongs to a different ascendancy", hash);
      continue;
    }
    allowed.add(hash);
    if (!node.isFree) counts[node.ascendancyId ? "ascendancyPoints" : "points"]++;
  }
  const reachable = new Set<string>();
  for (const [pool, root, budget] of [
    ["points", start, points],
    ["ascendancyPoints", ascStart, ascendancyPoints],
  ] as const) {
    const group = [...allowed].filter(
      (h) => !!byHash.get(h)?.ascendancyId === (pool === "ascendancyPoints"),
    );
    if (!group.length) continue;
    const paid = counts[pool];
    check(
      pool,
      paid === 0 ? true : budget === undefined ? null : paid <= budget,
      `${paid} paid nodes, ${budget ?? "unknown"} points available`,
    );
    if (!root) {
      check("path", null, "Missing start for " + pool);
      continue;
    }
    const edges = new Map([root.hash, ...group].map((h) => [h, new Set<string>()]));
    for (const [hash, links] of edges) {
      for (const target of byHash.get(hash)?.out ?? []) {
        if (!edges.has(target)) continue;
        links.add(target);
        edges.get(target)!.add(hash);
      }
    }
    const visited = new Set([root.hash]);
    for (const hash of visited) for (const next of edges.get(hash)!) visited.add(next);
    const detached = group.filter((h) => !visited.has(h));
    for (const hash of group) if (visited.has(hash)) reachable.add(hash);
    check(
      "path",
      detached.length ? (missing ? null : false) : true,
      detached.length
        ? "Disconnected from start " + root.hash + " at " + detached.join(", ")
        : "Connected to start " + root.hash,
    );
  }
  return { ...counts, reachable: [...reachable] };
}

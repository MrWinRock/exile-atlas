import type { MechanicsData } from "./planner-search";
type Node = MechanicsData["nodes"][number];
type Tree = Pick<MechanicsData, "nodes" | "classes" | "ascendancies">;
type Allocation = {
  class: string;
  ascendancy: string;
  passive: string[];
  points?: number;
  ascendancyPoints?: number;
};

// Discover short connected paths from each start. Existing allocations are
// preserved, and the independent compatibility checker validates the union.
export function routePlanner(tree: Tree, input: Allocation) {
  const index = tree.classes.findIndex((c) => c.name.toLowerCase() === input.class.toLowerCase());
  const branch = tree.ascendancies.find(
    (a) =>
      a.classIndex === index &&
      [a.id, a.name].some((s) => s?.toLowerCase() === input.ascendancy.toLowerCase()),
  );
  const byHash = new Map(tree.nodes.map((n) => [n.hash, n]));
  function paths(asc: boolean, budget?: number) {
    if (budget === undefined || budget === 0) return [];
    const root = tree.nodes.find((n) =>
      asc
        ? branch && n.ascendancyId === branch.id && n.isAscendancyStart
        : n.classStartIndex !== undefined && [n.classStartIndex].flat().includes(index),
    );
    if (!root) return [];
    const existing = new Set(input.passive);
    const paid = input.passive.filter((h) => {
      const n = byHash.get(h);
      return n && !n.isFree && !!n.ascendancyId === asc;
    }).length;
    const edges = new Map<string, Set<string>>();
    for (const n of tree.nodes) {
      if (
        n === root ||
        (n.id &&
          n.name &&
          !n.isAscendancyStart &&
          n.classStartIndex === undefined &&
          (asc ? n.ascendancyId === branch?.id : !n.ascendancyId))
      )
        edges.set(n.hash, new Set());
    }
    for (const [id, neighbors] of edges) {
      for (const next of byHash.get(id)?.out ?? []) {
        if (!edges.has(next)) continue;
        neighbors.add(next);
        edges.get(next)!.add(id);
      }
    }
    const queue = [{ node: root, add: [] as string[], cost: 0 }];
    const visited = new Set([root.hash]);
    for (const row of queue) {
      for (const hash of edges.get(row.node.hash)!) {
        if (visited.has(hash)) continue;
        const node = byHash.get(hash)!;
        // Avoid routing through keystones with build-changing tradeoffs.
        if (node.isKeystone && !existing.has(hash)) continue;
        const cost = row.cost + Number(!node.isFree && !existing.has(hash));
        if (cost + paid > budget) continue;
        visited.add(hash);
        queue.push({ node, cost, add: existing.has(hash) ? row.add : [...row.add, hash] });
      }
    }
    return queue.filter((p) => p.add.length && !existing.has(p.node.hash));
  }
  const groups = [paths(false, input.points), paths(true, input.ascendancyPoints)];
  return (terms: string[], types: string[] = [], skillId?: string) => {
    const selected = [...input.passive];
    const selectedSet = new Set(selected);
    const targets: Node[] = [];
    const isSpell = types.includes("Spell");
    const isAttack = types.includes("Attack");
    const isBonestorm = skillId === "Metadata/Items/Gem/SkillGemBonestorm";

    for (const [groupIndex, group] of groups.entries()) {
      const isAsc = groupIndex === 1;
      const budget = isAsc ? (input.ascendancyPoints ?? 0) : (input.points ?? 0);
      let spent = input.passive.filter((h) => {
        const n = byHash.get(h);
        return n && !n.isFree && !!n.ascendancyId === isAsc;
      }).length;
      const maxTargets = isAsc && budget >= 4 ? 2 : 1;

      for (let pick = 0; pick < maxTargets; pick++) {
        let best = 0;
        let choice: (typeof group)[number] | undefined;
        for (const p of group) {
          if (selectedSet.has(p.node.hash)) continue;
          const delta = p.add.filter((h) => !selectedSet.has(h));
          if (!delta.length) continue;
          const deltaCost = delta.filter((h) => !byHash.get(h)?.isFree).length;
          if (spent + deltaCost > budget || selected.length + delta.length > 256) continue;

          const text = [p.node.name, ...(p.node.stats ?? [])].join(" ").toLowerCase();
          // Skip wasted ascendancy notables for the selected skill
          if (p.node.id === "AscendancyWitch2Notable2_" && (isAttack || isBonestorm)) continue;
          if (
            (p.node.id === "AscendancyWitch2Notable6" ||
              p.node.id === "AscendancyWitch2Notable1") &&
            isAttack
          )
            continue;
          if (p.node.id === "AscendancyWitch2Notable5" && !terms.includes("curse")) continue;
          // Do not reward an unrelated damage source just because a stat
          // also mentions the player's goal (e.g. spell leech on an attack).
          if (
            ["Spell", "Attack", "Minion", "Totem"].some(
              (type) =>
                !types.includes(type) &&
                text.includes(type.toLowerCase()) &&
                !types.some((t) => ["Spell", "Attack"].includes(t) && text.includes(t.toLowerCase())),
            )
          )
            continue;
          const matches = terms.filter((t) => text.includes(t)).length;
          const synergyBoost =
            isAsc && p.node.isNotable
              ? (isSpell &&
                  ((p.node.id === "AscendancyWitch2Notable2_" && !isBonestorm) ||
                    p.node.id === "AscendancyWitch2Notable6")
                  ? 3
                  : 0) +
                (terms.includes("poison") &&
                  (p.node.id === "AscendancyShadow1Notable3" ||
                    p.node.id === "AscendancyShadow1Notable1" ||
                    p.node.id === "AscendancyShadow1Notable2")
                  ? 2
                  : 0)
              : 0;
          if (!matches && !synergyBoost) continue;
          const score =
            (matches + synergyBoost + (p.node.isNotable ? 1 : 0)) / (1 + deltaCost * 0.08);
          if (score > best) {
            best = score;
            choice = p;
          }
        }
        if (!choice) break;
        const delta = choice.add.filter((h) => !selectedSet.has(h));
        for (const h of delta) {
          selected.push(h);
          selectedSet.add(h);
          if (!byHash.get(h)?.isFree) spent++;
        }
        targets.push(choice.node);
      }
    }
    return {
      passive: selected,
      targets: targets.map((n) => ({ id: n.id, hash: n.hash, name: n.name, stats: n.stats })),
    };
  };
}

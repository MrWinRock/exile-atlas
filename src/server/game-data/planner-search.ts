import { z } from "zod";
import reviewed from "../../../scripts/planner-sources.lock.json";
import type { parsePlannerTree, parsePlannerWeapons } from "./planner-import";
import type { joinEffects } from "./planner-effects";

type Joined = ReturnType<typeof joinEffects>;
type Effect = Joined["effects"][number] & {
  description?: string;
  hidden?: boolean;
  legacy?: boolean;
  fromItem?: boolean;
  fromTree?: boolean;
  isTrigger?: boolean;
  isLineage?: boolean;
  castTime?: number;
  cannotBeSupported?: boolean;
  ignoreMinionTypes?: boolean;
};
export type MechanicsData = ReturnType<typeof parsePlannerTree> &
  Pick<Joined, "gems"> & { effects: Effect[] } & Pick<
    ReturnType<typeof parsePlannerWeapons>,
    "weapons"
  >;
const kind = z.enum(["ascendancy", "passive", "weapon", "gem", "effect"]);
const term = z.string().trim().min(1).max(160);
export const searchQuery = z.strictObject({
  q: z.string().trim().max(160).optional(),
  id: term.optional(),
  name: term.optional(),
  role: z.enum(["skill", "support"]).optional(),
  kind: kind.optional(),
  class: term.optional(),
  ascendancy: term.optional(),
  tag: term.optional(),
  limit: z.coerce.number().int().min(1).max(20).default(8),
  offset: z.coerce.number().int().min(0).max(20000).default(0),
});
type Query = z.input<typeof searchQuery>;
type Entry = {
  kind: z.infer<typeof kind>;
  id: string;
  name: string;
  file: string;
  tags: string[];
  base?: string;
  ascendancy?: string;
  ascendancyId?: string;
  gaps: string[];
  facts: Record<string, unknown>;
};
const normalize = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const words = (s: string) =>
  normalize(s.replace(/([a-z])([A-Z])/g, "$1 $2"))
    .split(" ")
    .filter(Boolean);
function enabled(tags: Record<string, boolean> = {}) {
  return Object.keys(tags).filter((k) => tags[k]);
}
function sourceLookup(lock: typeof reviewed) {
  const sources = new Map(
    lock.sources.map((src) => [
      src.file,
      { ...src, revision: src.file === "tree.json" ? lock.treeCommit : lock.pobCommit },
    ]),
  );
  function source(file: string) {
    const info = sources.get(file);
    if (!info) throw new Error("Unpinned planner source " + file);
    return info;
  }
  return source;
}
function statEvidence(set: {
  index: number;
  label?: unknown;
  stats?: Record<string, unknown>;
  constantStats?: Record<string, unknown>;
}) {
  return { index: set.index, label: set.label, stats: set.stats, constantStats: set.constantStats };
}
function evidence(e: Effect, source: ReturnType<typeof sourceLookup>) {
  return {
    id: e.id,
    name: e.name,
    source: source(e.file),
    description: e.description,
    hidden: e.hidden,
    legacy: e.legacy,
    fromItem: e.fromItem,
    fromTree: e.fromTree,
    isTrigger: e.isTrigger,
    isLineage: e.isLineage,
    castTime: e.castTime,
    support: e.support,
    weaponTypes: e.weaponTypes,
    skillTypes: e.skillTypes,
    minionSkillTypes: e.minionSkillTypes,
    requireSkillTypes: e.requireSkillTypes,
    excludeSkillTypes: e.excludeSkillTypes,
    addSkillTypes: e.addSkillTypes,
    cannotBeSupported: e.cannotBeSupported,
    ignoreMinionTypes: e.ignoreMinionTypes,
    statSets: e.statSets.map(statEvidence),
  };
}
export type EffectEvidence = ReturnType<typeof evidence>;

function effectText(e: Effect) {
  const stats = e.statSets
    .map(statEvidence)
    .flatMap((s) => [
      s.label,
      ...Object.values(s.stats ?? {}),
      ...Object.values(s.constantStats ?? {}).map((pair) =>
        Array.isArray(pair)
          ? pair[0]
          : pair && typeof pair === "object"
            ? Object.values(pair)[0]
            : null,
      ),
    ]);
  return [
    e.name,
    e.description,
    ...(e.weaponTypes ?? []),
    ...(e.skillTypes ?? []),
    ...(e.requireSkillTypes ?? []),
    ...stats,
  ].join(" ");
}

// Index search evidence separately from compatibility decisions. No class defaults
// on gems or weapons: the user's class must not hide cross-class candidates.
export function indexMechanics(data: MechanicsData, lock = reviewed) {
  const source = sourceLookup(lock);
  const entries: Entry[] = [];
  const postings = new Map<string, Set<number>>();
  function add(entry: Entry, text = "", aliases: string[] = []) {
    const i = entries.push(entry) - 1;
    function post(key: string) {
      let set = postings.get(key);
      if (!set) {
        set = new Set();
        postings.set(key, set);
      }
      set.add(i);
    }
    post("kind:" + entry.kind);
    post("name:" + normalize(entry.name));
    if (entry.kind === "gem") post("role:" + entry.facts.role);
    for (const id of [entry.id, ...aliases]) post("id:" + id);
    if (entry.base) post("class:" + normalize(entry.base));
    if (entry.ascendancy) post("asc:" + normalize(entry.ascendancy));
    if (entry.ascendancyId) post("asc:" + normalize(entry.ascendancyId));
    for (const tag of entry.tags) post("tag:" + normalize(tag));
    const full = [entry.name, entry.base, entry.ascendancy, ...entry.tags, text].join(" ");
    for (const token of new Set([...words(full), ...normalize(full).split(" ").filter(Boolean)]))
      post("word:" + token);
  }
  const branches = new Map(data.ascendancies.map((a) => [a.id, a]));
  for (const a of data.ascendancies) {
    add({
      kind: "ascendancy",
      id: a.id,
      name: a.name!,
      file: "tree.json",
      base: a.base,
      ascendancy: a.name!,
      ascendancyId: a.id,
      tags: [],
      gaps: a.directNodes ? [] : ["No direct nodes in this export"],
      facts: { directNodes: a.directNodes, classIndex: a.classIndex },
    });
  }
  for (const n of data.nodes) {
    const a = n.ascendancyId ? branches.get(n.ascendancyId) : undefined;
    if (!n.id || !n.name) continue;
    const tags = [
      n.isNotable && "notable",
      n.isFree && "free",
      n.isKeystone && "keystone",
      n.isAscendancyStart && "start",
    ].filter((v): v is string => typeof v === "string");
    const text = [n, ...(n.variantEffects ?? [])]
      .flatMap((v) => [...(v.stats ?? []), v.grantedSkill?.typeLine, v.grantedSkill?.secDescrText])
      .join(" ");
    add(
      {
        kind: "passive",
        id: n.id,
        name: n.name,
        file: "tree.json",
        base: a?.base,
        ascendancy: a?.name ?? undefined,
        ascendancyId: n.ascendancyId,
        tags,
        gaps: n.ascendancyId && !a ? ["Unknown ascendancy"] : [],
        facts: n,
      },
      text,
      [n.hash],
    );
  }
  for (const w of data.weapons) {
    if (w.hidden) continue;
    const tags = [...new Set([...enabled(w.tags), w.type, ...(w.subType ? [w.subType] : [])])];
    add(
      { kind: "weapon", id: w.id, name: w.name, file: w.file, tags, gaps: [], facts: w },
      w.implicit,
    );
  }
  const effects = new Map<string, Effect>();
  for (const e of data.effects) {
    effects.set(e.id, e);
    if (e.hidden || e.legacy) continue;
    add(
      {
        kind: "effect",
        id: e.id,
        name: e.name ?? e.id,
        file: e.file,
        tags: [...(e.skillTypes ?? []), ...(e.support ? ["support"] : [])],
        gaps: e.name ? [] : ["Unnamed effect"],
        facts: evidence(e, source),
      },
      effectText(e),
    );
  }
  for (const gem of data.gems) {
    const primary = gem.grantedEffectId && effects.get(gem.grantedEffectId);
    if (!primary) throw new Error("Missing primary effect " + gem.gameId);
    if (primary.hidden || primary.legacy) continue;
    const linked = [primary],
      gaps: string[] = [];
    for (const id of gem.additionalEffects) {
      const extra = effects.get(id);
      if (!extra || extra.legacy) gaps.push("Unavailable secondary effect " + id);
      else linked.push(extra);
    }
    add(
      {
        kind: "gem",
        id: gem.gameId,
        name: gem.name,
        file: "Gems.lua",
        tags: enabled(gem.tags),
        gaps,
        facts: {
          primary: primary.id,
          role: primary.support ? "support" : "skill",
          tier: gem.Tier,
          naturalMaxLevel: gem.naturalMaxLevel,
          reqWeights: { str: gem.reqStr, dex: gem.reqDex, int: gem.reqInt },
          unresolved: gem.unresolved,
          additionalEffects: gem.additionalEffects,
          additionalStatSets: gem.additionalStatSets,
          family: gem.gemFamily,
          attribute:
            primary.support && [gem.reqStr, gem.reqDex, gem.reqInt].filter(Boolean).length === 1
              ? gem.reqStr
                ? "str"
                : gem.reqDex
                  ? "dex"
                  : "int"
              : undefined,
          effects: linked.map((e) => evidence(e, source)),
          ranks: gem.ranks.map((r) => {
            const { cost, spiritReservationFlat, reservationMultiplier, manaMultiplier, cooldown } =
              primary.levels[r.effectRank] ?? {};
            return {
              ...r,
              cost,
              spiritReservationFlat,
              reservationMultiplier,
              manaMultiplier,
              cooldown,
            };
          }),
        },
      },
      linked.map(effectText).join(" "),
    );
  }
  function search(input: Query) {
    const {
      q,
      id,
      name,
      role,
      kind,
      tag,
      class: base,
      ascendancy,
      offset,
      limit,
    } = searchQuery.parse(input);
    const keys: string[] = [];
    if (name) keys.push("name:" + normalize(name));
    if (role) keys.push("role:" + role);
    if (id) keys.push("id:" + id);
    if (kind) keys.push("kind:" + kind);
    if (tag) keys.push("tag:" + normalize(tag));
    if (base) keys.push("class:" + normalize(base));
    if (ascendancy) keys.push("asc:" + normalize(ascendancy));
    if (q) {
      if (postings.has("id:" + q)) keys.push("id:" + q);
      else {
        const tokens = words(q);
        if (!tokens.length) keys.push("invalid");
        keys.push(...tokens.map((w) => "word:" + w));
      }
    }
    const sets = keys.map((k) => postings.get(k)).sort((a, b) => (a?.size ?? 0) - (b?.size ?? 0));
    const found = [...(sets[0] ?? [])]
      .filter((i) => sets.every((set) => set?.has(i)))
      .map((i) => entries[i]);
    const phrase = normalize(q ?? "");
    // Stable ranking preserves ties in pinned source order.
    const groups: Entry[][] = [[], [], []];
    for (const entry of found) {
      const name = normalize(entry.name);
      groups[name === phrase ? 0 : name.startsWith(phrase) ? 1 : 2].push(entry);
    }
    return {
      patch: lock.patch,
      snapshotSha256: lock.snapshotSha256,
      total: found.length,
      results: groups
        .flat()
        .slice(offset, offset + limit)
        .map(({ file, ...e }) => ({ ...e, source: source(file) })),
    };
  }
  return Object.assign(search, {
    tree: { nodes: data.nodes, classes: data.classes, ascendancies: data.ascendancies },
  });
}

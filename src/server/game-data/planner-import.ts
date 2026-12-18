import { z } from "zod";
import { parseLuaLiterals } from "./lua-literals";
import { baseRecords } from "./pob-adapter";

const text = z.string().min(1);
const grant = z.object({ typeLine: z.string().optional(), secDescrText: z.string().optional() });
const effect = z.object({ stats: z.array(z.string()).optional(), grantedSkill: grant.nullish() });
const treeSchema = z.object({
  classes: z
    .array(
      z.object({
        name: text,
        ascendancies: z.array(z.object({ id: text, name: z.string().nullish() })).optional(),
      }),
    )
    .min(1),
  nodes: z.record(
    text,
    effect.extend({
      id: text.nullish(),
      name: z.string().nullish(),
      ascendancyId: text.optional(),
      classStartIndex: z.union([z.number(), z.array(z.number())]).optional(),
      isAscendancyStart: z.boolean().optional(),
      isFree: z.boolean().optional(),
      isNotable: z.boolean().optional(),
      isKeystone: z.boolean().optional(),
      out: z.array(text).optional(),
      variantEffects: z.array(effect.extend({ effect: z.number().optional() })).optional(),
    }),
  ),
});
export function parsePlannerTree(source: string) {
  const data = treeSchema.parse(JSON.parse(source));
  const ascendancies = data.classes.flatMap((base, classIndex) =>
    (base.ascendancies ?? [])
      .filter((row) => row.name)
      .map((row) => ({ ...row, classIndex, base: base.name })),
  );
  const named = new Set(ascendancies.map((a) => a.id));
  if (!named.size || named.size !== ascendancies.length)
    throw new Error("Missing or duplicate named ascendancy");
  const nodes = Object.entries(data.nodes).map(([hash, n]) => ({ hash, ...n }));
  if (!nodes.some((n) => n.ascendancyId && named.has(n.ascendancyId)))
    throw new Error("Missing ascendancy nodes");
  const counts = new Map<string, number>();
  for (const node of nodes)
    if (node.ascendancyId && named.has(node.ascendancyId))
      counts.set(node.ascendancyId, (counts.get(node.ascendancyId) ?? 0) + 1);
  return {
    classes: data.classes,
    ascendancies: ascendancies.map((row) => ({ ...row, directNodes: counts.get(row.id) ?? 0 })),
    nodes,
  };
}

const gemSchema = z.object({
  gameId: text,
  name: text,
  variantId: text.optional(),
  grantedEffectId: text.optional(),
  grantedEffectDisplayOrder: z.record(text, z.number()).optional(),
  gemFamily: text.optional(),
  gemType: text.optional(),
  tags: z.record(text, z.boolean()),
  reqStr: z.number().optional(),
  reqDex: z.number().optional(),
  reqInt: z.number().optional(),
  Tier: z.number().optional(),
  naturalMaxLevel: z.number().optional(),
});

// PoB repeats outer keys for different game IDs. Parse individual literal assignments
// without weakening duplicate-key rejection inside each record or executing Lua.
export function parsePlannerGems(source: string) {
  const body = source.replace(/^\s*--[^\n]*\n/gm, "").trim();
  if (!/^return\s*\{/.test(body) || !body.endsWith("}")) throw new Error("Invalid gem wrapper");
  const parts = body
    .replace(/^return\s*\{/, "")
    .slice(0, -1)
    .split(/(?=^\t\[")/m);
  const seen = new Set<string>();
  const gems = parts
    .filter((p) => p.trim())
    .map((part) => {
      if (!/^\t\["[^"]+"\]\s*=/.test(part)) throw new Error("Invalid gem assignment");
      const table = parseLuaLiterals("{" + part + "}");
      if (!table || typeof table !== "object" || Object.keys(table).length !== 1)
        throw new Error("Expected one gem");
      const [key] = Object.keys(table);
      const gem = gemSchema.parse(table[key]);
      if (seen.has(gem.gameId)) throw new Error("Duplicate gem ID " + gem.gameId);
      seen.add(gem.gameId);
      const fields = table[key] as Record<string, unknown>;
      const linked = (kind: string) =>
        Object.entries(fields)
          .filter(([k]) => new RegExp("^" + kind + "[0-9]+$").test(k))
          .sort(([a], [b]) => Number(a.slice(kind.length)) - Number(b.slice(kind.length)))
          .map(([, v]) => text.parse(v));
      return {
        key,
        ...gem,
        additionalEffects: linked("additionalGrantedEffectId"),
        additionalStatSets: linked("additionalStatSet"),
      };
    });
  if (!gems.length) throw new Error("Empty gem catalogue");
  return gems;
}

const baseSchema = z.object({
  name: text,
  type: text,
  subType: text.optional(),
  tags: z.record(text, z.boolean()).optional(),
  hidden: z.boolean().optional(),
  req: z.record(text, z.number()).optional(),
  weapon: z.record(text, z.number()).optional(),
  implicit: z.string().optional(),
});
export function parsePlannerWeapons(file: string, source: string) {
  const rejected: string[] = [];
  const rows = baseRecords(source, rejected);
  const weapons = Object.entries(rows).map(([id, value]) => {
    if (!/^Metadata\/[Ii]tems\/Weapons\/.+/.test(id) || id.includes(":variant-"))
      throw new Error("Invalid or duplicate weapon ID " + id);
    const row = baseSchema.parse(value);
    return { file, id, ...row };
  });
  if (!weapons.length) throw new Error("Empty weapon file " + file);
  return { weapons, rejected };
}

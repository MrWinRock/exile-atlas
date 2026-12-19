import { isDeepStrictEqual } from "node:util";
import { skills, gemRequirements, type Skill } from "../../lib/build-catalogue";
import type { parsePlannerGems } from "./planner-import";
import { z } from "zod";
import { parseLuaLiterals, type LiteralValue } from "./lua-literals";

// Only read explicitly selected fields from PoB's generated tables. Never evaluate
// statMap, baseMods, callbacks or Lua expressions. Indentation is part of this format.
function fields(body: string, depth: number, names: string[]) {
  const lines = body.split("\n");
  const prefix = "\t".repeat(depth);
  const result: Record<string, string> = Object.create(null);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith(prefix)) continue;
    const match = /^(\w+) = (.*)$/.exec(line.slice(depth));
    if (!match || !names.includes(match[1])) continue;
    const key = match[1];
    if (Object.hasOwn(result, key)) throw new Error("Repeated field " + key);
    let value = match[2];
    // PoB annotates these flags with the granting item or passive.
    if (key === "fromItem" || key === "fromTree")
      value = value.replace(/^(true|false),\s+--[^\n]*$/, "$1");
    if (value.trim() === "{") {
      const start = i;
      while (++i < lines.length && lines[i] !== prefix + "}," && lines[i] !== prefix + "}") {}
      if (i === lines.length) throw new Error("Unclosed " + key);
      value = "{\n" + lines.slice(start + 1, i).join("\n") + "\n}";
    }
    result[key] = value.replace(/,\s*$/, "");
  }
  return result;
}

const levelSchema = z.record(
  z.string().regex(/^[1-9]\d*$/),
  z
    .object({
      levelRequirement: z.number().int().nonnegative().optional(),
    })
    .passthrough(),
);
function skillTypes(raw: string) {
  // Map keys repeat for some attacks. List tokens, including AND/OR/NOT,
  // must keep their order and multiplicity for Phase 4C.
  if (!raw.startsWith("{") || !raw.endsWith("}")) throw new Error("Invalid type list");
  return raw
    .slice(1, -1)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => {
      const m = /^(?:\[SkillType\.(\w+)\]\s*=\s*true|SkillType\.(\w+))$/.exec(v);
      if (!m) throw new Error("Unknown type token " + v);
      return m[1] ?? m[2];
    });
}
function literals(data: Record<string, string>) {
  const out: Record<string, LiteralValue> = {};
  for (const [key, value] of Object.entries(data)) out[key] = parseLuaLiterals(value);
  return out;
}
function modes(raw: string) {
  const rows = raw.split(/(?=^\t\t\[\d+\] = \{)/m).slice(1);
  if (!rows.length && raw.replace(/\s/g, "") !== "{}") throw new Error("Malformed stat sets");
  return rows.map((row) => {
    const rank = Number(row.match(/^\t\t\[(\d+)\]/)![1]);
    const data = fields(row, 3, [
      "label",
      "constantStats",
      "stats",
      "levels",
      "baseFlags",
      "baseEffectiveness",
      "incrementalEffectiveness",
      "damageIncrementalEffectiveness",
    ]);
    return { index: rank, ...literals(data) };
  });
}
function parseEffect(body: string) {
  const data = fields(body, 1, [
    "name",
    "description",
    "castTime",
    "hidden",
    "legacy",
    "support",
    "isTrigger",
    "fromItem",
    "fromTree",
    "isLineage",
    "ignoreMinionTypes",
    "cannotBeSupported",
    "gemFamily",
    "levels",
    "weaponTypes",
    "statSets",
    "qualityStats",
    "altQualityStats",
    "skillTypes",
    "minionSkillTypes",
    "requireSkillTypes",
    "excludeSkillTypes",
    "addSkillTypes",
  ]);
  const {
    levels,
    statSets,
    weaponTypes,
    skillTypes: types,
    minionSkillTypes,
    requireSkillTypes,
    excludeSkillTypes,
    addSkillTypes,
    ...rest
  } = data;
  const facts = literals(rest);
  const name = z.string().parse(facts.name) || null;
  const ranks = levelSchema.parse(parseLuaLiterals(levels));
  if (!Object.keys(ranks).length) throw new Error("No level data");
  const weapons = weaponTypes
    ? Object.keys(z.record(z.string(), z.literal(true)).parse(parseLuaLiterals(weaponTypes)))
    : null;
  const support = facts.support === true;
  if (support && (!requireSkillTypes || !excludeSkillTypes || !addSkillTypes))
    throw new Error("Missing support conditions");
  return {
    ...facts,
    name,
    support,
    levels: ranks,
    weaponTypes: weapons,
    skillTypes: types ? skillTypes(types) : null,
    minionSkillTypes: minionSkillTypes ? skillTypes(minionSkillTypes) : null,
    requireSkillTypes: requireSkillTypes ? skillTypes(requireSkillTypes) : null,
    excludeSkillTypes: excludeSkillTypes ? skillTypes(excludeSkillTypes) : null,
    addSkillTypes: addSkillTypes ? skillTypes(addSkillTypes) : null,
    statSets: statSets ? modes(statSets) : [],
  };
}
export function parseEffects(file: string, source: string) {
  const rows = source
    .replaceAll("\r\n", "\n")
    .split(/(?=^skills\[")/m)
    .filter((row) => row.startsWith('skills["'));
  if (!rows.length) throw new Error("No skill definitions in " + file);
  return rows.map((row) => {
    const id = row.match(/^skills\["([^"]+)"\] = \{\n/)?.[1];
    if (!id || !row.includes("\n}")) throw new Error("Malformed skill in " + file);
    try {
      return { file, id, ...parseEffect(row.slice(0, row.indexOf("\n}"))) };
    } catch (e) {
      throw new Error(file + " " + id + " " + String(e).slice(0, 250));
    }
  });
}
type Gem = ReturnType<typeof parsePlannerGems>[number];
type Effect = ReturnType<typeof parseEffects>[number];
// Pinned PoB Modules/CalcTools.lua getGemStatRequirement. Keep separate
// from the hand-checked rank tables, especially for low attribute values.
function pobAttribute(level: number, weight: number | undefined, support: boolean) {
  if (support || weight === 0) return 0;
  if (weight === undefined) return null;
  const value = Math.round((5 + (level - 3) * 1.7) * (weight / 100) ** 0.9) + 4;
  return value < 8 ? 0 : value;
}
const reviewed = new Map<string, Skill>(
  (Object.keys(skills) as Skill[]).map((k) => [skills[k].id, k]),
);
function requirements(gem: Gem, effect: Effect) {
  const first = effect.support || gem.naturalMaxLevel === 1 ? 1 : Math.max(1, gem.Tier ?? 1);
  const ranks = [];
  for (let rank = first; rank <= (gem.naturalMaxLevel ?? 0); rank++) {
    // Some single-rank gems reference fixed effects at rank 8 or 20.
    const keys = Object.keys(effect.levels);
    const effectRank = gem.naturalMaxLevel === 1 && keys.length === 1 ? Number(keys[0]) : rank;
    const level = effect.levels[effectRank]?.levelRequirement;
    const skill = reviewed.get(gem.gameId);
    const checked = skill && gemRequirements(skill, rank);
    if (skill && (!checked || level === undefined || checked.level !== Math.max(1, level)))
      throw new Error("Reviewed rank mismatch " + gem.name + " " + rank);
    ranks.push({
      rank,
      effectRank,
      level: level === undefined ? null : Math.max(1, level),
      pobAttributes:
        level === undefined
          ? null
          : {
              str: pobAttribute(level, gem.reqStr, effect.support),
              dex: pobAttribute(level, gem.reqDex, effect.support),
              int: pobAttribute(level, gem.reqInt, effect.support),
            },
      reviewedAttributes: checked ? { str: 0, dex: checked.dex, int: checked.int } : null,
    });
  }
  return ranks;
}
export function joinEffects(raw: Effect[], catalogue: Gem[]) {
  const index = new Map<string, Effect>();
  const duplicates: string[] = [];
  for (const row of raw) {
    const old = index.get(row.id);
    if (old) {
      if (!isDeepStrictEqual(old, row)) throw new Error("Conflicting skill definitions " + row.id);
      duplicates.push(row.id);
    } else index.set(row.id, row);
  }
  const missing = new Set<string>();
  const missingLevels: string[] = [];
  const gems = catalogue.map((gem) => {
    const effect = gem.grantedEffectId && index.get(gem.grantedEffectId);
    if (!effect) throw new Error("Unresolved primary effect " + gem.gameId);
    const unresolved = gem.additionalEffects.filter((id) => !index.has(id));
    unresolved.forEach((id) => missing.add(id));
    const ranks = requirements(gem, effect);
    if (!ranks.length || ranks.some((r) => r.level === null)) missingLevels.push(gem.gameId);
    return { ...gem, unresolved, ranks };
  });
  const effects = [...index.values()];
  return {
    gems,
    effects,
    diagnostics: { duplicates, missingAdditionalEffects: [...missing], missingLevels },
    counts: {
      effects: effects.length,
      supportRules: effects.filter((e) => e.support).length,
      weaponRestrictions: effects.filter((e) => e.weaponTypes !== null).length,
      statSets: effects.reduce((n, e) => n + e.statSets.length, 0),
      gemRanks: gems.reduce((n, g) => n + g.ranks.length, 0),
    },
  };
}

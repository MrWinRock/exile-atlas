import { budgetFields, checkAttributes, checkLinks, checkReservation } from "./planner-budgets";
import { castOnCritical } from "../../lib/spirit-check";
import { z } from "zod";
import { buildEvidence, evidenceQuery } from "./planner-evidence";
import type { MechanicsData, EffectEvidence } from "./planner-search";

export const compatibilityQuery = evidenceQuery.omit({ focus: true }).extend({
  ...budgetFields,
  level: z.coerce.number().int().min(1).max(100).optional(),
  mode: z.string().trim().min(1).max(160).optional(),
});

type Effect = EffectEvidence;
type Gem = {
  effects: Effect[];
  family?: string;
  ranks: (MechanicsData["gems"][number]["ranks"][number] & { spiritReservationFlat?: number })[];
};
type Weapon = MechanicsData["weapons"][number];
type Status = "compatible" | "incompatible" | "unknown";

// PoB CalcTools.doesTypeExpressionMatch uses postfix operators and an
// implicit OR between the results left on the stack.
export function matchesTypes(tokens: string[], types: string[]) {
  const stack: boolean[] = [];
  for (const token of tokens) {
    if (token === "NOT") {
      if (!stack.length) return null;
      stack.push(!stack.pop());
    } else if (token === "AND" || token === "OR") {
      if (stack.length < 2) return null;
      const right = stack.pop()!;
      const left = stack.pop()!;
      stack.push(token === "AND" ? left && right : left || right);
    } else {
      stack.push(types.includes(token));
    }
  }
  return stack.some(Boolean);
}

type Rule = Pick<Effect, "requireSkillTypes" | "excludeSkillTypes" | "ignoreMinionTypes">;
export function supportTypes(rule: Rule, types: string[], minion: string[] = []) {
  const { requireSkillTypes: required, excludeSkillTypes: excluded } = rule;
  if (!required || !excluded) return null;
  const denied = matchesTypes(excluded, types);
  if (denied === null || denied) return denied === null ? null : false;
  if (!required.length) return true;
  const direct = matchesTypes(required, types);
  if (direct !== false || rule.ignoreMinionTypes || !minion.length) return direct;
  return matchesTypes(required, minion);
}

export function evaluateCompatibility(
  search: Parameters<typeof buildEvidence>[0],
  input: z.input<typeof compatibilityQuery>,
) {
  const parsed = compatibilityQuery.parse(input);
  const { level, mode, str, dex, int, spirit, reserved, sockets, ...request } = parsed;
  const evidence = buildEvidence(search, request);
  const checks: { rule: string; status: Status; reason: string; id?: string }[] = [];
  function check(rule: string, pass: boolean | null, reason: string, id?: string) {
    checks.push({
      rule,
      status: pass === null ? "unknown" : pass ? "compatible" : "incompatible",
      reason,
      id,
    });
  }
  // Evidence may omit details to fit the model context. Resolve the complete
  // record by ID only after a unique exact match.
  function resolve(section: (typeof evidence.sections)[number]) {
    const candidate = section.candidates[0];
    if (!candidate || section.total !== 1 || !["id", "name"].includes(section.match)) {
      check(section.kind, null, "Provide an exact, unique ID for " + section.query);
      return;
    }
    const kind = section.kind === "weapon" ? "weapon" : "gem";
    const record = search({ kind, id: candidate.id }).results[0];
    if (!record) {
      check(section.kind, null, "Record unavailable", candidate.id);
      return;
    }
    return record;
  }

  const section = (kind: string) => evidence.sections.find((s) => s.kind === kind)!;
  if (!section("ascendancy").total) check("class", null, "Class or ascendancy unresolved");
  const base = resolve(section("weapon"));
  const weapon = base?.facts as Weapon | undefined;
  const active = resolve(section("skill"));
  const gem = active?.facts as Gem | undefined;
  const skill = gem?.effects[0];
  const modes = skill?.statSets.map((s) => ({ index: s.index, label: s.label }));
  const rank =
    request.rank === undefined ? gem?.ranks[0] : gem?.ranks.find((r) => r.rank === request.rank);
  function minimum(rule: string, value?: number | null) {
    check(
      rule,
      level == null || value == null ? null : level >= value,
      value == null ? "Unknown minimum level" : "Minimum character level " + value,
    );
  }
  const character = { str, dex, int };
  if (weapon) {
    minimum("weaponLevel", weapon.req?.level);
    checkAttributes(check, "weaponAttributes", character, weapon.req);
  }
  // This single trigger rank was reviewed separately from the skill catalogue.
  const reviewed =
    active?.id === castOnCritical.id && rank?.rank === castOnCritical.rank
      ? { str: 0, dex: 0, int: castOnCritical.int }
      : rank?.reviewedAttributes;
  if (rank) {
    if (reviewed) checkAttributes(check, "skillAttributes", character, reviewed);
    else
      check("skillAttributes", null, "Gem attributes unverified. PoB estimates are advisory only.");
  }
  const spiritRemaining = checkReservation(
    check,
    { spirit, reserved },
    rank?.spiritReservationFlat,
    !!skill?.skillTypes?.includes("HasReservation"),
    request.support.length > 0,
  );
  if (skill) {
    const selected = modes?.filter(
      (s) => mode === undefined || s.label === mode || String(s.index) === mode,
    );
    check(
      "mode",
      !modes?.length || (selected?.length ?? 0) > 1 ? null : selected?.length === 1,
      selected?.length === 1
        ? "Primary effect mode " + selected[0].label
        : "Choose one listed primary effect mode",
      active?.id,
    );
    if (rank) minimum("skillLevel", rank.level);
    else check("rank", null, "Rank unavailable in snapshot");
    if (weapon) {
      const allowed = skill.weaponTypes;
      const casterStaff = weapon.type === "Staff" && weapon.subType !== "Warstaff";
      const valid = !allowed?.length
        ? null
        : !allowed.includes(weapon.type)
          ? false
          : casterStaff && skill.skillTypes?.includes("Attack")
            ? false
            : true;
      check(
        "weaponType",
        valid,
        !allowed?.length
          ? "Weapon restriction unavailable"
          : casterStaff && allowed.includes("Staff") && skill.skillTypes?.includes("Attack")
            ? "Staff attack requires a quarterstaff"
            : "Allowed types " + allowed.join(", "),
        base?.id,
      );
    }
  }
  const supports = evidence.sections.filter((s) => s.kind === "support").map(resolve);
  checkLinks(
    check,
    supports.map((s) => s && { id: s.id, family: (s.facts as Gem).family }),
    sockets,
  );
  const rules = supports.map((s) => (s?.facts as Gem | undefined)?.effects[0]);
  for (const [i, rule] of rules.entries()) {
    const id = supports[i]?.id;
    if (!rule || !skill) {
      if (id) check("support", null, "Primary effect unavailable", id);
      continue;
    }
    if (skill.cannotBeSupported || (skill.fromItem && rule.fromItem)) {
      check("support", false, "Effect cannot accept this support", id);
    } else if (
      !skill.skillTypes?.length ||
      rule.isTrigger ||
      rules.some((other, j) => i !== j && (!other || other.addSkillTypes?.length))
    ) {
      check("support", null, "Missing types or unresolved support interactions", id);
    } else {
      const result = supportTypes(rule, skill.skillTypes, skill.minionSkillTypes ?? []);
      check(
        "support",
        result,
        result === null
          ? "Incomplete type expression"
          : result
            ? "Primary effect passes support type rules"
            : "Required types missing or excluded type present",
        id,
      );
    }
  }
  const status: Status = checks.some((c) => c.status === "incompatible")
    ? "incompatible"
    : checks.some((c) => c.status === "unknown")
      ? "unknown"
      : "compatible";
  return {
    patch: evidence.patch,
    snapshotSha256: evidence.snapshotSha256,
    scope:
      "Primary effect, weapon, mode, level, attributes, support types, families, free sockets and unmodified flat Spirit",
    request: parsed,
    spiritRemaining,
    weaponId: base?.id,
    skillId: active?.id,
    modes,
    rank: rank && { ...rank, reviewedAttributes: reviewed },
    attributes:
      reviewed && rank?.pobAttributes
        ? (["str", "dex", "int"] as const).every(
            (key) => reviewed[key] === rank.pobAttributes![key],
          )
          ? "agree"
          : "differ"
        : "unverified",
    weaponRequirements: weapon?.req,
    status,
    checks,
  };
}

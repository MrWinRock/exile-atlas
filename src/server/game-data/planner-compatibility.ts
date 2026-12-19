import {
  buildFields,
  checkLock,
  checkCapacity,
  exactGem,
  reservationCount,
} from "./planner-build-checks";
import { checkPaths } from "./planner-paths";
import { skills } from "../../lib/build-catalogue";
import {
  type Reservation,
  linkedSpirit,
  checkLifeBalance,
  budgetFields,
  checkAttributes,
  checkLinks,
  checkReservation,
} from "./planner-budgets";
import { castOnCritical } from "../../lib/spirit-check";
import { z } from "zod";
import { buildEvidence, evidenceQuery } from "./planner-evidence";
import type { MechanicsData, EffectEvidence } from "./planner-search";

export const compatibilityQuery = evidenceQuery.omit({ focus: true }).extend({
  ...budgetFields,
  ...buildFields,
  passive: z
    .array(
      z
        .string()
        .trim()
        .regex(/^\d{1,12}$/),
    )
    .max(256)
    .default([]),
  leech: z.enum(["physical", "spell"]).optional(),
  level: z.coerce.number().int().min(1).max(100).optional(),
  mode: z.string().trim().min(1).max(160).optional(),
});

type Effect = EffectEvidence;
type Gem = {
  effects: Effect[];
  family?: string;
  ranks: (MechanicsData["gems"][number]["ranks"][number] & Reservation)[];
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

function applySupports(
  skill: Effect | undefined,
  rules: (Effect | undefined)[],
  initial = skill?.skillTypes ?? [],
) {
  const types = new Set(initial);
  function eligible(rule: Effect | undefined) {
    if (!skill || !rule) return null;
    if (skill.cannotBeSupported || (skill.fromItem && rule.fromItem)) return false;
    if (!skill.skillTypes?.length || rule.isTrigger) return null;
    return supportTypes(rule, [...types], skill.minionSkillTypes ?? []);
  }
  // Retry rejected links as other supports add types. Recheck exclusions
  // against the final set, including those on previously accepted links.
  const accepted = new Set<number>();
  for (let pass = 0; pass < rules.length; pass++) {
    const before = types.size;
    rules.forEach((rule, i) => {
      if (!accepted.has(i) && eligible(rule)) {
        accepted.add(i);
        for (const type of rule?.addSkillTypes ?? []) types.add(type);
      }
    });
    if (types.size === before) break;
  }
  const results = rules.map(eligible);

  return { types, results };
}

export function evaluateCompatibility(
  search: Parameters<typeof buildEvidence>[0],
  input: z.input<typeof compatibilityQuery>,
) {
  const parsed = compatibilityQuery.parse(input);
  const {
    level,
    mode,
    str,
    dex,
    int,
    spirit,
    reserved,
    sockets,
    passive,
    points,
    ascendancyPoints,
    leech,
    lifeCostPerSecond,
    lifeRecoveryPerSecond,
    lockClass,
    lockAscendancy,
    lockWeapon,
    lockSkill,
    otherSupport,
    effect,
    triggerTarget,
    instances,
    freeInstances,
    ...request
  } = parsed;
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
  const primary = gem?.effects[0];
  // Hidden effects can be internal grants of this visible gem. Only inspect its own linked records.
  const skill = effect
    ? gem?.effects.find((e) => e.id === effect && !e.support && !e.legacy)
    : primary;
  if (effect)
    check(
      "effect",
      skill ? true : null,
      skill ? "Selected linked active effect" : "No matching active effect on this gem",
      effect,
    );
  const branch = section("ascendancy");
  checkLock(check, "class", lockClass, [branch.total ? request.class : undefined]);
  checkLock(
    check,
    "ascendancy",
    lockAscendancy,
    request.ascendancy && branch.total === 1
      ? [branch.candidates[0].name, branch.candidates[0].id]
      : [],
  );
  const family = weapon?.subType === "Warstaff" ? "Quarterstaff" : weapon?.type;
  checkLock(check, "weapon", lockWeapon, [base?.name, base?.id, family]);
  checkLock(check, "skill", lockSkill, [active?.name, active?.id]);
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
  const path = checkPaths(search.tree, { ...request, passive, points, ascendancyPoints }, check);
  const selected = modes?.filter(
    (s) => mode === undefined || s.label === mode || String(s.index) === mode,
  );
  if (skill) {
    check(
      "mode",
      !modes?.length || (selected?.length ?? 0) > 1 ? null : selected?.length === 1,
      selected?.length === 1
        ? "Selected effect mode " + selected[0].label
        : "Choose one listed effect mode",
      active?.id,
    );
    if (rank) minimum("skillLevel", rank.level);
    else check("rank", null, "Rank unavailable in snapshot");
    if (weapon) {
      const allowed = primary?.weaponTypes;
      const casterStaff = weapon.type === "Staff" && weapon.subType !== "Warstaff";
      const valid = !allowed?.length
        ? null
        : !allowed.includes(weapon.type)
          ? false
          : casterStaff && primary?.skillTypes?.includes("Attack")
            ? false
            : true;
      check(
        "weaponType",
        valid,
        !allowed?.length
          ? "Weapon restriction unavailable"
          : casterStaff && allowed.includes("Staff") && primary?.skillTypes?.includes("Attack")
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
    triggerTarget ? 1 : 0,
  );
  const supportRequirements = checkCapacity(
    check,
    [...supports, ...otherSupport.map((term) => exactGem(search, "support", term))],
    character,
  );
  const target = triggerTarget ? exactGem(search, "skill", triggerTarget) : undefined;
  const targetSkill = (target?.facts as Gem | undefined)?.effects[0];
  const triggers = gem?.effects.filter((e) => e.support && e.isTrigger && !e.legacy) ?? [];
  const trigger = triggers.length === 1 ? triggers[0] : undefined;
  let triggeredTypes: string[] | undefined;
  if (triggerTarget) {
    if (!primary || !targetSkill?.skillTypes?.length)
      check("trigger", null, "Resolve trigger and target by exact gem IDs");
    else if (!trigger)
      check(
        "trigger",
        primary.skillTypes?.includes("TriggersOtherSkill") ? null : false,
        "No unique linked trigger rule",
        active?.id,
      );
    else {
      const blocked =
        targetSkill.cannotBeSupported ||
        targetSkill.skillTypes.includes("Triggered") ||
        targetSkill.skillTypes.includes("InbuiltTrigger") ||
        target?.id === active?.id;
      const ok = blocked
        ? false
        : supportTypes(trigger, targetSkill.skillTypes, targetSkill.minionSkillTypes ?? []);
      if (ok)
        triggeredTypes = [
          ...new Set([...targetSkill.skillTypes, ...(trigger.addSkillTypes ?? [])]),
        ];
      check(
        "trigger",
        ok,
        ok === null
          ? "Missing trigger type expression"
          : ok
            ? "Target passes the trigger type rules"
            : "Target is already triggered or fails the trigger type rules",
        trigger.id,
      );
    }
  }
  const gems = supports.map((s) => s?.facts as Gem | undefined);
  const rules = gems.map((g) => g?.effects[0]);
  const { types, results: direct } = applySupports(skill, rules);
  const triggered = triggeredTypes ? applySupports(targetSkill, rules, triggeredTypes) : undefined;
  // Each socketed support may affect the host, the triggered spell or both.
  // Added types must not leak between those two effects.
  const results = direct.map((ok, i) => {
    if (!triggerTarget || ok) return ok;
    const other = triggered?.results[i];
    if (other) return true;
    return ok === null || other == null ? null : false;
  });
  const uncertain = results.includes(null);
  results.forEach((ok, i) => {
    if (!supports[i]) return;
    check(
      "support",
      uncertain ? null : ok,
      uncertain
        ? "Unresolved support interaction"
        : ok
          ? direct[i]
            ? "Passes selected effect type rules"
            : "Passes triggered target type rules"
          : "Required types missing or excluded type present",
      supports[i]?.id,
    );
  });
  const linksValid =
    results.every(Boolean) &&
    !checks.some((c) => ["family", "sockets"].includes(c.rule) && c.status !== "compatible");
  const linkRanks = gems.flatMap((g, i) => (direct[i] ? [g?.ranks[0]] : []));
  // The parent gem owns the reservation even when checking a granted subskill.
  const parentTypes = primary?.skillTypes ?? [];
  const paidInstances = primary
    ? reservationCount(check, parentTypes, instances, freeInstances)
    : undefined;
  const unresolved = !linksValid || linkRanks.some((r) => !r) || paidInstances === undefined;
  const reservation =
    !unresolved &&
    rank &&
    (rank.spiritReservationFlat !== undefined ||
      (!parentTypes.includes("HasReservation") && linkRanks.some((r) => r?.spiritReservationFlat)))
      ? linkedSpirit(
          rank,
          linkRanks.filter((r): r is NonNullable<typeof r> => !!r),
        )
      : undefined;
  const spiritRemaining = checkReservation(
    check,
    { spirit, reserved },
    reservation === undefined || paidInstances === undefined
      ? undefined
      : reservation * paidInstances,
    parentTypes.includes("HasReservation") ||
      rank?.spiritReservationFlat !== undefined ||
      linkRanks.some((r) => r?.spiritReservationFlat !== undefined),
    unresolved,
  );

  const allocated = new Set(path?.reachable);
  const connected = search.tree.nodes.filter((n) => allocated.has(n.hash));
  const lifeCostWarning = connected.some((n) => n.id === "AscendancyWitch2Notable3")
    ? "Sanguimancy adds base Life cost equal to base Mana cost. Include it in total Life spent per second."
    : undefined;
  const netLifePerSecond = checkLifeBalance(check, lifeCostPerSecond, lifeRecoveryPerSecond);
  if (leech) {
    const label = selected?.length === 1 ? selected[0].label : undefined;
    if (
      !skill?.skillTypes?.length ||
      !label ||
      !linksValid ||
      types.has("UsedByProxy") ||
      (skill !== primary && primary?.skillTypes?.includes("SummonsTotem"))
    ) {
      check("leech", null, "Resolve the mode, skill and support links before checking leech");
    } else if (leech === "spell") {
      const siphon = connected.some((n) => n.id === "AscendancyWitch2Notable6");
      if (!types.has("Spell") || !types.has("Hit"))
        check("leech", false, "Vitality Siphon requires spell hit damage");
      else
        check(
          "leech",
          siphon ? true : null,
          siphon
            ? "Vitality Siphon can leech spell hit damage"
            : "No connected Vitality Siphon source verified",
        );
    } else if (!types.has("Hit") || !types.has("Attack")) {
      check("leech", false, "Physical attack leech requires attack hits");
    } else if (active?.id === skills["Ethereal Knives"].id && label === "Stealth") {
      check("leech", false, "Spectral Impales in Stealth do not hit");
    } else if (
      (active?.id === skills["Lightning Arrow"].id && label === "Beam") ||
      (active?.id === skills["Lightning Spear"].id &&
        String(label).toLowerCase() === "lightning bolt")
    ) {
      check("leech", false, "The reviewed mode converts all base physical damage");
    } else {
      // Use the actual granted stat, not the support family or an increased-leech modifier.
      const source = rules.find(
        (rule, i) =>
          direct[i] &&
          rule?.statSets.length === 1 &&
          Object.values(rule.statSets[0].constantStats ?? {}).some((pair) => {
            if (!pair || typeof pair !== "object") return false;
            const stat = pair as Record<string, unknown>;
            return (
              stat["1"] === "base_life_leech_from_physical_attack_damage_permyriad" &&
              typeof stat["2"] === "number" &&
              stat["2"] > 0
            );
          }),
      );
      const physical =
        types.has("Physical") &&
        (active?.id !== skills["Blade Vortex"].id || label !== "Extraction");
      check(
        "leech",
        source && physical ? true : null,
        source && physical
          ? `${source.name} can leech if physical attack damage remains after conversion`
          : "Physical hit damage or leech source unverified",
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
      "Selected effect, locks, weapon, mode, level, attributes, supplied build supports, trigger target types, sockets, Spirit, requested paths and potential leech sources",
    request: parsed,
    spiritRemaining,
    paidInstances,
    supportRequirements,
    effectId: skill?.id,
    linkedEffects: gem?.effects
      .slice(1)
      .map((e) => ({ id: e.id, name: e.name, support: e.support, trigger: e.isTrigger })),
    triggerTargetId: target?.id,
    triggeredTypes: triggered ? [...triggered.types] : undefined,
    path,
    netLifePerSecond,
    lifeCostWarning,
    addedTypes: [...types].filter((t) => !skill?.skillTypes?.includes(t)),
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

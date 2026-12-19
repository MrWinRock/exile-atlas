import { evaluateCompatibility, grantsPhysicalLeech, supportTypes } from "./planner-compatibility";
import type { EffectEvidence, indexMechanics } from "./planner-search";

type Search = ReturnType<typeof indexMechanics>;
type Hit = ReturnType<Search>["results"][number];
type Checked = ReturnType<typeof evaluateCompatibility>;
type Request = Checked["request"];
const effect = (hit: Hit) => (hit.facts.effects as EffectEvidence[])[0];
const rank = (hit: Hit) =>
  (hit.facts.ranks as { level?: number; spiritReservationFlat?: number }[])[0];

export function utilityPool(
  skills: Hit[],
  terms: string[],
  request: Request,
  weapon: Hit,
  main: Hit,
) {
  const free =
    request.spirit !== undefined && request.reserved !== undefined
      ? request.spirit - request.reserved
      : 0;
  return skills
    .flatMap((hit) => {
      const e = effect(hit),
        types = e.skillTypes ?? [],
        first = rank(hit);
      if (
        !first ||
        hit.id === request.skill ||
        hit.name === main.name ||
        (e.weaponTypes?.length && !e.weaponTypes.includes(String(weapon.facts.type))) ||
        /\b(parry|shield|buckler)\b/i.test(e.description ?? "") ||
        !e.statSets.length ||
        e.fromItem ||
        e.fromTree ||
        (request.level !== undefined && (first.level ?? 0) > request.level) ||
        ["Triggered", "InbuiltTrigger", "Meta", "MultipleReservation", "Minion"].some((t) =>
          types.includes(t),
        )
      )
        return [];
      const persistent = types.includes("Persistent");
      if (persistent) {
        if (
          !types.includes("Buff") ||
          !first.spiritReservationFlat ||
          first.spiritReservationFlat > free
        )
          return [];
      } else if (
        types.includes("HasReservation") ||
        !["Movement", "Warcry", "Mark", "AppliesCurse", "Guard"].some((t) => types.includes(t))
      )
        return [];
      const text = [hit.name, ...hit.tags, e.description].join(" ").toLowerCase();
      // Avoid selecting a buff whose payoff requires an unprovided second damage source.
      if (
        persistent &&
        ((text.includes("casting a spell") && !main.tags.includes("spell")) ||
          (text.includes("bleeding") && !terms.some((t) => t.startsWith("bleed"))) ||
          (text.includes("melee hits") && !main.tags.includes("melee")))
      )
        return [];
      const overlap = hit.tags.filter(
        (t) =>
          main.tags.includes(t) &&
          ![
            "grants_active_skill",
            "attack",
            "spell",
            "strength",
            "dexterity",
            "intelligence",
          ].includes(t),
      );
      const relevance = terms.filter((w) => text.includes(w)).length + overlap.length;
      if (!relevance) return [];
      return [{ hit, score: relevance + Number(persistent) + Number(!!e.weaponTypes?.length) * 2 }];
    })
    .sort((a, b) => b.score - a.score)
    .map((row) => row.hit);
}

// Evaluate the whole link after each addition. Type changes, socket limits,
// duplicate families and cumulative requirements can invalidate a new link.
function extend(search: Search, initial: Checked, supports: Hit[]) {
  let current = initial;
  const ids = new Set(current.request.support);
  const families = new Set(
    [...ids].map((id) => search({ kind: "gem", id }).results[0]?.facts.family),
  );
  let attempts = 0;
  for (const hit of supports) {
    const req = current.request;
    if (ids.size >= Math.min(3, req.sockets ?? 1) || attempts >= 8) break;
    if (ids.has(hit.id) || !hit.facts.family || families.has(hit.facts.family)) continue;
    const trial = evaluateCompatibility(search, {
      ...req,
      leech: req.leech ?? (grantsPhysicalLeech(effect(hit)) ? "physical" : undefined),
      support: [...ids, hit.id],
    });
    attempts++;
    if (
      trial.status === "incompatible" ||
      (current.status === "compatible" && trial.status === "unknown")
    )
      continue;
    ids.add(hit.id);
    families.add(hit.facts.family);
    current = trial;
  }
  return current;
}

export function assemble(
  search: Search,
  initial: Checked,
  extras: Hit[],
  utilities: Hit[],
  supports: Hit[],
  utilitySockets: number,
) {
  const main = extend(search, initial, extras);
  const req = main.request;
  let companion: Checked | undefined;
  let companionHit: Hit | undefined;
  // Rank, skill lock, leech and free sockets belong to the main skill. The
  // second skill keeps the same weapon, character, passives and existing links.
  const elsewhere = [...req.otherSupport, ...req.support];
  if (elsewhere.length <= 128) {
    for (const hit of utilities.slice(0, 10)) {
      const e = effect(hit);
      const checked = evaluateCompatibility(search, {
        ...req,
        skill: hit.id,
        rank: undefined,
        lockSkill: undefined,
        leech: undefined,
        mode: String(e.statSets[0].index),
        support: [],
        sockets: utilitySockets,
        otherSupport: elsewhere,
        reserved:
          main.spiritRemaining === undefined ? req.reserved : req.spirit! - main.spiritRemaining,
      });
      if (checked.status === "incompatible") continue;
      const links = utilitySockets
        ? supports.filter((s) =>
            supportTypes(effect(s), e.skillTypes ?? [], e.minionSkillTypes ?? []),
          )
        : [];
      companion = extend(search, checked, links);
      companionHit = hit;
      break;
    }
  }
  const all = companion ? [main, companion] : [main];
  const status = all.some((g) => g.status === "unknown")
    ? ("unknown" as const)
    : ("compatible" as const);
  const costs = all.map((g) => ({
    skill: g.skillId,
    baseCost: (g.rank as { cost?: Record<string, number> } | undefined)?.cost,
  }));
  const remaining = all.some((g) =>
    g.checks.some((c) => c.rule === "spirit" && c.status === "unknown"),
  )
    ? undefined
    : (companion?.spiritRemaining ??
      main.spiritRemaining ??
      (req.spirit !== undefined && req.reserved !== undefined
        ? req.spirit - req.reserved
        : undefined));
  const names = (g: Checked) =>
    g.request.support.map((id) => search({ kind: "gem", id }).results[0].name);
  return {
    main,
    status,
    supports: names(main),
    companion: companion &&
      companionHit && {
        skill: companionHit.name,
        effect: effect(companionHit).description,
        mode: effect(companionHit).statSets[0]?.label,
        request: companion.request,
        rank: companion.rank?.rank,
        supports: names(companion),
        checks: companion.checks,
        status: companion.status,
      },
    budgets: {
      supportRequirements: (companion ?? main).supportRequirements,
      spiritRemaining: remaining,
      points: main.path?.points,
      ascendancyPoints: main.path?.ascendancyPoints,
      netLifePerSecond: main.netLifePerSecond,
      costs,
    },
  };
}

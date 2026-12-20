import { evaluateCompatibility, grantsPhysicalLeech, supportTypes } from "./planner-compatibility";
import { classifyWeaponRestriction } from "./planner-mechanics";
import type { EffectEvidence, indexMechanics, MechanicsData } from "./planner-search";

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
  const mainEffect = effect(main);
  const mainTypes = mainEffect.skillTypes ?? [];
  const mainLower = main.name.toLowerCase();
  const mainText = (mainEffect.description ?? "").toLowerCase();
  const weaponData = weapon.facts as MechanicsData["weapons"][number];

  return skills
    .flatMap((hit) => {
      const e = effect(hit),
        types = e.skillTypes ?? [],
        first = rank(hit),
        tier = hit.facts.tier as number | undefined;
      if (
        !first ||
        tier === 0 ||
        hit.id === request.skill ||
        hit.name === main.name ||
        (e.weaponTypes?.length && !e.weaponTypes.includes(String(weapon.facts.type))) ||
        (e.weaponTypes?.length &&
          weaponData.type === "Staff" &&
          weaponData.subType !== "Warstaff" &&
          types.includes("Attack")) ||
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
      const hitLower = hit.name.toLowerCase();
      const hitText = [hit.name, ...hit.tags, e.description].join(" ").toLowerCase();

      // Recognize genuine setup-payoff companions beyond bare utility tags:
      // e.g. Orb of Storms / Frost Bomb for elemental casters, Ethereal Knives / Bonestorm
      // for Impale extraction, Viper Strike for Necrotic Poison conversion, Shroud for Stealth.
      const isSetupForMain =
        (mainLower === "blade vortex" &&
          (hitLower === "ethereal knives" || hitLower === "bonestorm")) ||
        ((mainLower === "viper's bite" || mainLower === "viper\u2019s bite" || mainLower === "cobra lash") &&
          (hitLower === "viper strike" || hitLower === "shroud" || hitLower === "ethereal knives")) ||
        (mainLower === "viper strike" &&
          (hitLower === "shroud" || hitLower === "whispers of the damned" || hitLower === "despair")) ||
        (mainTypes.includes("Spell") &&
          types.includes("Orb") &&
          ((types.includes("Lightning") && mainTypes.includes("Lightning")) ||
            (types.includes("Cold") && mainTypes.includes("Cold")) ||
            (types.includes("Fire") && mainTypes.includes("Fire")) ||
            (/exposure/i.test(hitText) &&
              (mainTypes.includes("Lightning") ||
                mainTypes.includes("Cold") ||
                mainTypes.includes("Fire")))));

      if (persistent) {
        if (
          !types.includes("Buff") ||
          types.includes("TriggersOtherSkill") ||
          !first.spiritReservationFlat ||
          first.spiritReservationFlat > free
        )
          return [];
      } else if (
        !isSetupForMain &&
        (types.includes("HasReservation") ||
          !["Movement", "Warcry", "Mark", "AppliesCurse", "Guard", "GrantsStealth"].some((t) =>
            types.includes(t),
          ))
      )
        return [];

      // Avoid selecting a buff whose payoff requires an unprovided second damage source.
      if (
        persistent &&
        ((hitText.includes("casting a spell") && !main.tags.includes("spell")) ||
          (hitText.includes("bleeding") && !terms.some((t) => t.startsWith("bleed"))) ||
          (hitText.includes("melee hits") && !main.tags.includes("melee")) ||
          (types.includes("Herald") && !mainTypes.includes("Attack")) ||
          (hitLower === "herald of plague" &&
            !mainTypes.includes("Chaos") &&
            !/poison/i.test(mainText) &&
            !terms.includes("poison")) ||
          (hitLower === "herald of ash" &&
            !mainTypes.includes("Fire") &&
            !mainTypes.includes("Physical")))
      )
        return [];

      // Avoid matching a curse/warcry/mark of a mismatched damage element when main is elemental/chaos
      if (types.includes("AppliesCurse") || types.includes("Warcry")) {
        if (
          (types.includes("Chaos") && !mainTypes.includes("Chaos") && !/poison/i.test(mainText)) ||
          (types.includes("Fire") &&
            !types.includes("Lightning") &&
            !mainTypes.includes("Fire") &&
            !mainTypes.includes("Slam") &&
            !mainTypes.includes("Physical")) ||
          (types.includes("Cold") && !types.includes("Lightning") && !mainTypes.includes("Cold"))
        )
          return [];
      }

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
      const relevance = terms.filter((w) => hitText.includes(w)).length + overlap.length;
      if (!relevance && !isSetupForMain) return [];
      const wepVerdict = classifyWeaponRestriction(e, weaponData);
      if (wepVerdict.pass === false) return [];
      const verifiedBonus = wepVerdict.pass === true ? 3 : 0;
      const setupBonus = isSetupForMain ? 6 : 0;
      const synergyBonus =
        (types.includes("AppliesCurse") ? 3 : 0) +
        (types.includes("Warcry") && mainTypes.includes("Melee") ? 3 : 0) +
        (types.includes("Herald") ? 4 : 0) +
        (types.includes("Mark") && mainTypes.includes("Attack") ? 2 : 0);
      return [
        {
          hit,
          score:
            relevance +
            setupBonus +
            synergyBonus +
            verifiedBonus +
            Number(persistent) +
            Number(!!e.weaponTypes?.length) * 2,
        },
      ];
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
    if (ids.size >= Math.min(3, req.sockets ?? 1) || attempts >= 12) break;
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
    // Skip supports that introduce a direct mechanical conflict (e.g., Brutality on elemental)
    const currentConflicts = current.synergies.filter((s) => s.kind === "conflict").length;
    const trialConflicts = trial.synergies.filter((s) => s.kind === "conflict").length;
    if (trialConflicts > currentConflicts) continue;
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

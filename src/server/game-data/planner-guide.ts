import { loadPlannerTree } from "./planner-tree";
import { z } from "zod";
import { isAllocatablePassive } from "../../lib/tree";
import { linkedSpirit } from "./planner-budgets";
import {
  buildGuideSchema,
  CAMPAIGN_REWARDS,
  PROGRESSION_STAGE_DEFS,
  type BuildGuide,
  type GuidePassiveNode,
  type GuideStage,
  type StageId,
} from "../../lib/build-guide";
import { checkPaths } from "./planner-paths";
import { discover, discoveryPolicy, discoveryQuery } from "./planner-discovery";
import { supportTypes } from "./planner-compatibility";
import {
  classifyWeaponRestriction,
  isUtilityOnlySkill,
  resolveGemAttributes,
  resolveWeaponLevel,
  type GemRankFact,
  type ReqWeights,
} from "./planner-mechanics";
import type { EffectEvidence, indexMechanics, MechanicsData } from "./planner-search";

type Search = ReturnType<typeof indexMechanics>;
type Hit = ReturnType<Search>["results"][number];
type Weapon = MechanicsData["weapons"][number];

const coordCache = new Map<string, Map<string, { x: number; y: number }>>();

async function loadTreeCoordinates(patch: string): Promise<Map<string, { x: number; y: number }>> {
  const cached = coordCache.get(patch);
  if (cached) return cached;
  const map = new Map<string, { x: number; y: number }>();
  try {
    const tree = await loadPlannerTree(patch);
    for (const node of tree.nodes) {
      if (isAllocatablePassive(node)) map.set(node.hash, { x: Math.round(node.x), y: Math.round(node.y) });
    }
  } catch {
    // Fallback layout will be synthesized cleanly if raw tree.json is unavailable.
  }
  if (map.size) coordCache.set(patch, map);
  return map;
}

function allRecords(search: Search, role: "weapon" | "skill" | "support") {
  const hits: Hit[] = [];
  const filter = role === "weapon" ? { kind: "weapon" as const } : { kind: "gem" as const, role };
  for (let offset = 0; ; offset += 20) {
    const page = search({ ...filter, limit: 20, offset });
    hits.push(...page.results);
    if (hits.length >= page.total) return hits;
  }
}

const primaryEffect = (hit: Hit) => (hit.facts.effects as EffectEvidence[])[0];
const weaponFamily = (w: Weapon) => (w.subType === "Warstaff" ? "Quarterstaff" : w.type);

function poe2dbLink(name: string) {
  return "https://poe2db.tw/us/" + encodeURIComponent(name.replace(/\s+/g, "_"));
}

// Stage-gated support tier cap (never recommend Tier 4/5 supports in Act 1-3!)
const STAGE_MAX_SUPPORT_TIER = [1, 2, 3, 4, 5, 5, 5, 5, 5] as const;
const STAGE_MAIN_SOCKETS = [2, 2, 3, 3, 4, 4, 5, 5, 5] as const;
const STAGE_UTIL_SOCKETS = [1, 1, 2, 2, 2, 2, 3, 3, 3] as const;

function buildProgressivePassiveTree(input: {
  tree: Search["tree"];
  coords: Map<string, { x: number; y: number }>;
  className: string;
  ascendancyId: string;
  terms: string[];
  skillTypes: string[];
  skillId: string;
  defenseFocus: string;
  initialPassives: string[];
}) {
  const { tree, coords, className, ascendancyId, terms, skillTypes, skillId, defenseFocus } = input;
  const classIndex = tree.classes.findIndex((c) => c.name.toLowerCase() === className.toLowerCase());
  const byHash = new Map(tree.nodes.map((n) => [n.hash, n]));
  const classStart = tree.nodes.find(
    (n) => n.classStartIndex !== undefined && [n.classStartIndex].flat().includes(classIndex),
  );
  const ascStart = tree.nodes.find(
    (n) => n.isAscendancyStart && n.ascendancyId === ascendancyId,
  );
  const isSpell = skillTypes.includes("Spell");
  const isAttack = skillTypes.includes("Attack");
  const isBonestorm = skillId === "Metadata/Items/Gem/SkillGemBonestorm";

  function buildGraph(asc: boolean, rootHash: string) {
    const edges = new Map<string, Set<string>>();
    for (const n of tree.nodes) {
      if (
        n.hash === rootHash ||
        (n.id &&
          n.name &&
          (coords.size ? coords.has(n.hash) : !n.id.startsWith("mastery_")) &&
          !n.isAscendancyStart &&
          n.classStartIndex === undefined &&
          (asc ? n.ascendancyId === ascendancyId : !n.ascendancyId))
      ) {
        edges.set(n.hash, new Set());
      }
    }
    for (const [id, set] of edges) {
      for (const next of byHash.get(id)?.out ?? []) {
        if (!edges.has(next)) continue;
        set.add(next);
        edges.get(next)!.add(id);
      }
    }
    return edges;
  }

  function scoreNode(node: MechanicsData["nodes"][number], isAsc: boolean): number {
    if (!node.name) return 0;
    const text = [node.name, ...(node.stats ?? [])].join(" ").toLowerCase();
    // Skip clearly wasted notables
    if (node.id === "AscendancyWitch2Notable2_" && (isAttack || isBonestorm)) return -10;
    if ((node.id === "AscendancyWitch2Notable6" || node.id === "AscendancyWitch2Notable1") && isAttack)
      return -10;
    if (
      ["Spell", "Attack", "Minion", "Totem"].some(
        (type) =>
          !skillTypes.includes(type) &&
          text.includes(type.toLowerCase()) &&
          !skillTypes.some((t) => ["Spell", "Attack"].includes(t) && text.includes(t.toLowerCase())),
      )
    )
      return -5;

    let score = 0;
    for (const t of terms) if (text.includes(t)) score += 2.2;
    if (defenseFocus === "es" && /energy shield/i.test(text)) score += 2.5;
    if (defenseFocus === "evasion" && /evasion/i.test(text)) score += 2.5;
    if (defenseFocus === "armour" && /armour/i.test(text)) score += 2.5;
    if (defenseFocus === "life" && /\blife\b|recoup|leech/i.test(text)) score += 2.5;
    if (defenseFocus === "hybrid" && /evasion|energy shield|life|recoup/i.test(text)) score += 1.8;
    if (/\bmovement speed\b|\bskill speed\b|\battack speed\b|\bcast speed\b/i.test(text)) score += 1.4;
    if (/\bmaximum life\b|\bmana regeneration\b|\baccuracy\b/i.test(text)) score += 1.1;
    if (isAsc && node.isNotable) {
      score += 3;
      if (isSpell && (node.id === "AscendancyWitch2Notable2_" || node.id === "AscendancyWitch2Notable6"))
        score += 5;
      if (terms.includes("poison") && /venom|poison|reaper|shadow|soul collector/i.test(text))
        score += 4;
    }
    return node.isNotable ? score + 2 : score * 0.4;
  }

  function growTree(asc: boolean, root: MechanicsData["nodes"][number] | undefined, maxPaid: number) {
    if (!root) return [] as string[];
    const edges = buildGraph(asc, root.hash);
    const allocated = new Set<string>([root.hash]);
    const ordered: string[] = [];
    let paid = 0;

    // Seed with any already-validated initial passives that belong to this pool
    for (const h of input.initialPassives) {
      const n = byHash.get(h);
      if (!n || !!n.ascendancyId !== asc || allocated.has(h)) continue;
      if (!edges.has(h)) continue;
      const cost = n.isFree ? 0 : 1;
      if (paid + cost > maxPaid) continue;
      // Only seed if connected to current allocated set
      const touches = [...(edges.get(h) ?? [])].some((nb) => allocated.has(nb));
      if (touches) {
        allocated.add(h);
        ordered.push(h);
        paid += cost;
      }
    }

    const maxIterations = asc ? 6 : 22;
    for (let iter = 0; iter < maxIterations && paid < maxPaid; iter++) {
      // Multi-source BFS from current allocated frontier
      const parent = new Map<string, string | null>();
      const dist = new Map<string, number>();
      const queue: string[] = [];
      for (const h of allocated) {
        parent.set(h, null);
        dist.set(h, 0);
        queue.push(h);
      }
      let bestTarget: string | null = null;
      let bestVal = 0.25;
      for (let q = 0; q < queue.length; q++) {
        const cur = queue[q];
        const curCost = dist.get(cur)!;
        if (curCost >= Math.min(asc ? 4 : 9, maxPaid - paid)) continue;
        for (const next of edges.get(cur) ?? []) {
          if (dist.has(next)) continue;
          const node = byHash.get(next);
          if (!node || (node.isKeystone && !allocated.has(next))) continue;
          const stepCost = curCost + (node.isFree ? 0 : 1);
          if (stepCost > maxPaid - paid) continue;
          dist.set(next, stepCost);
          parent.set(next, cur);
          queue.push(next);
          if (node.isNotable) {
            const val = scoreNode(node, asc) / (1 + stepCost * (asc ? 0.15 : 0.38));
            if (val > bestVal) {
              bestVal = val;
              bestTarget = next;
            }
          }
        }
      }
      if (!bestTarget) break;
      const path: string[] = [];
      let cursor: string | null = bestTarget;
      while (cursor && !allocated.has(cursor)) {
        path.push(cursor);
        cursor = parent.get(cursor) ?? null;
      }
      path.reverse();
      for (const h of path) {
        if (allocated.has(h)) continue;
        const n = byHash.get(h)!;
        const cost = n.isFree ? 0 : 1;
        if (paid + cost > maxPaid) break;
        allocated.add(h);
        ordered.push(h);
        paid += cost;
      }
    }
    return ordered;
  }

  const regularHashes = growTree(false, classStart, 96);
  const ascendancyHashes = growTree(true, ascStart, 8);

  // Verify connectivity and budgets deterministically using checkPaths!
  const checks: { rule: string; status: string; reason: string }[] = [];
  const verifiedPath = checkPaths(
    tree,
    {
      class: className,
      ascendancy: ascendancyId,
      passive: [...regularHashes, ...ascendancyHashes],
      points: 116,
      ascendancyPoints: 8,
    },
    (rule, pass, reason) => {
      checks.push({
        rule,
        status: pass === null ? "unknown" : pass ? "compatible" : "incompatible",
        reason,
      });
    },
  );
  const connectivityValid = checks.every((c) => c.rule !== "path" || c.status === "compatible");
  const budgetValid = checks.every(
    (c) => !["points", "ascendancyPoints"].includes(c.rule) || c.status === "compatible",
  );

  // Build coordinate nodes with stage assignment

  const allHashes = new Set<string>([
    ...(classStart ? [classStart.hash] : []),
    ...(ascStart ? [ascStart.hash] : []),
    ...regularHashes,
    ...ascendancyHashes,
  ]);
  const fallbackCoord = (idx: number, asc: boolean) => ({
    x: asc ? 2200 + Math.cos(idx * 0.9) * (160 + idx * 45) : Math.cos(idx * 0.35) * (180 + idx * 32),
    y: asc ? -2200 + Math.sin(idx * 0.9) * (160 + idx * 45) : Math.sin(idx * 0.35) * (180 + idx * 32),
  });

  const nodes: GuidePassiveNode[] = [];
  const pushNode = (
    hash: string,
    order: number,
    stageIndex: number,
    ascendancy: boolean,
    isStart: boolean,
    weaponSet: "shared" | "set1" | "set2" = "shared",
  ) => {
    const n = byHash.get(hash);
    if (!n) return;
    const xy = coords.get(hash) ?? fallbackCoord(order, ascendancy);
    const neighbors = (n.out ?? []).filter((t) => allHashes.has(t));
    // Also include reverse edges within our selected subgraph
    for (const candidate of allHashes) {
      if (candidate === hash) continue;
      if (byHash.get(candidate)?.out?.includes(hash) && !neighbors.includes(candidate)) {
        neighbors.push(candidate);
      }
    }
    nodes.push({
      hash,
      id: n.id ?? hash,
      name: n.name ?? (isStart ? (ascendancy ? "Ascendancy Start" : className) : hash),
      x: xy.x,
      y: xy.y,
      stats: n.stats ?? [],
      isNotable: !!n.isNotable,
      isFree: !!n.isFree,
      isKeystone: !!n.isKeystone,
      isStart,
      ascendancy,
      stageIndex,
      order,
      weaponSet,
      edges: neighbors,
    });
  };

  if (classStart) pushNode(classStart.hash, 0, 0, false, true);
  if (ascStart) pushNode(ascStart.hash, 0, 1, true, true);

  let paidReg = 0;
  regularHashes.forEach((hash) => {
    const n = byHash.get(hash)!;
    if (!n.isFree) paidReg++;
    const stageIdx = PROGRESSION_STAGE_DEFS.findIndex((s) => paidReg <= s.regularPoints);
    const resolvedStage = stageIdx === -1 ? PROGRESSION_STAGE_DEFS.length - 1 : stageIdx;
    // Discovery supplies a shared path. Never invent weapon-specific allocations.
    pushNode(hash, paidReg, resolvedStage, false, false);
  });

  const ascendancyOrder: BuildGuide["passiveTree"]["ascendancyOrder"] = [];
  let paidAsc = 0;
  ascendancyHashes.forEach((hash) => {
    const n = byHash.get(hash)!;
    if (!n.isFree) paidAsc++;
    const stageIdx =
      paidAsc <= 2 ? 1 : paidAsc <= 4 ? 2 : paidAsc <= 6 ? 6 : 7;
    pushNode(hash, paidAsc, stageIdx, true, false, "shared");
    if (n.isNotable || n.isFree) {
      ascendancyOrder.push({
        order: ascendancyOrder.length + 1,
        hash,
        id: n.id ?? hash,
        name: n.name ?? hash,
        stageId: PROGRESSION_STAGE_DEFS[stageIdx].id,
        stats: n.stats ?? [],
        free: !!n.isFree,
      });
    }
  });

  return {
    classStartHash: classStart?.hash ?? "",
    ascendancyStartHash: ascStart?.hash,
    hasOfficialCoordinates: nodes.length > 0 && nodes.every(n => coords.has(n.hash)),
    totalRegularPoints: verifiedPath?.points ?? paidReg,
    totalAscendancyPoints: verifiedPath?.ascendancyPoints ?? paidAsc,
    maxRegularBudget: 116,
    maxAscendancyBudget: 8,
    connectivityValid,
    budgetValid,
    ascendancyOrder,
    nodes,
    regularHashes,
    ascendancyHashes,
    weaponSetNotes: {
      set1: "The generated path is shared across both weapon sets.",
      set2: "Weapon Set 2 can reserve optional curse, exposure, or utility duration passives when swapping to a secondary staff/wand or off-hand setup.",
    },
  };
}

export const guideRequestSchema = discoveryQuery.extend({
  selectedSkillId: z.string().trim().min(1).max(200).optional(),
  selectedWeaponId: z.string().trim().min(1).max(200).optional(),
  regenerateSection: z
    .enum(["all", "rotations", "equipment", "troubleshooting", "passives", "skills"])
    .default("all"),
  existingGuideId: z.string().trim().max(120).optional(),
});

export type GuideRequest = z.input<typeof guideRequestSchema>;

export async function generateBuildGuide(
  search: Search,
  raw: GuideRequest,
  options?: { existingGuide?: BuildGuide },
): Promise<BuildGuide> {
  const parsed = guideRequestSchema.parse(raw);
  const { selectedSkillId, selectedWeaponId, regenerateSection, existingGuideId, ...discInput } =
    parsed;

  // Run deterministic discovery to obtain the verified baseline candidate
  const offline = {
    ...discoveryPolicy(new Request("http://127.0.0.1/guide")),
    reserve: async () => "disabled" as const,
  };
  const report = await discover(
    search,
    {
      ...discInput,
      lockSkill: selectedSkillId ?? discInput.lockSkill,
      lockWeapon: selectedWeaponId ?? discInput.lockWeapon,
    },
    offline,
  );
  const candidate =
    report.candidates.find(
      (c) =>
        (!selectedSkillId || c.request.skill === selectedSkillId) &&
        (!selectedWeaponId || c.request.weapon === selectedWeaponId),
    );
  if (!candidate) {
    throw new Error("No valid build candidate found for the selected constraints.");
  }

  const allWeapons = allRecords(search, "weapon");
  const allSkills = allRecords(search, "skill");
  const allSupports = allRecords(search, "support").filter(
    (s) => !primaryEffect(s).isTrigger && !primaryEffect(s).isLineage && s.facts.attribute,
  );
  const mainGem = search({ kind: "gem", id: candidate.request.skill }).results[0];
  const mainEffect = primaryEffect(mainGem);
  const mainTypes = mainEffect.skillTypes ?? [];
  const mainWeapon = search({ kind: "weapon", id: candidate.request.weapon }).results[0];
  const mainWeaponData = mainWeapon.facts as Weapon;
  const fam = weaponFamily(mainWeaponData);

  const branch = search.tree.ascendancies.find(
    (a) =>
      a.base.toLowerCase() === discInput.class.toLowerCase() &&
      a.name?.toLowerCase() === discInput.ascendancy.toLowerCase(),
  )!;

  // Family weapons sorted by minimum level for progression upgrades
  const familyWeapons = allWeapons
    .filter((w) => weaponFamily(w.facts as Weapon) === fam)
    .map((w) => ({
      hit: w,
      data: w.facts as Weapon,
      level: resolveWeaponLevel(w.facts as Weapon) ?? 1,
    }))
    .sort((a, b) => a.level - b.level);

  // Leveling bridge skill if the endgame main skill unlocks above level 15 (e.g. Blade Vortex Lv 41, Viper's Bite Lv 31)
  const mainRanks = mainGem.facts.ranks as GemRankFact[];
  const mainMinLevel = mainRanks[0]?.level ?? 1;
  const findBridgeSkill = (maxLevel: number): Hit => {
    if (mainMinLevel <= maxLevel) return mainGem;
    const bridge = allSkills
      .filter((g) => {
        const e = primaryEffect(g);
        const r0 = (g.facts.ranks as GemRankFact[])[0];
        if (!r0 || (r0.level ?? 99) > maxLevel) return false;
        if (isUtilityOnlySkill(e, g.facts.tier as number | undefined, false)) return false;
        if (e.fromItem || e.fromTree) return false;
        const sameRole =
          (mainTypes.includes("Spell") && e.skillTypes?.includes("Spell")) ||
          (mainTypes.includes("Attack") && e.skillTypes?.includes("Attack"));
        if (!sameRole) return false;
        const wepVerdict = classifyWeaponRestriction(e, mainWeaponData);
        return wepVerdict.pass === true;
      })
      .sort((a, b) => {
        const ea = primaryEffect(a);
        const eb = primaryEffect(b);
        const overlap = (e: EffectEvidence) =>
          (e.skillTypes ?? []).filter((t) =>
            ["Physical", "Lightning", "Cold", "Fire", "Chaos", "Projectile", "Melee", "Slam", "Strike"].includes(t) &&
            mainTypes.includes(t),
          ).length;
        return (
          overlap(eb) - overlap(ea) ||
          ((b.facts.ranks as GemRankFact[])[0]?.level ?? 0) -
            ((a.facts.ranks as GemRankFact[])[0]?.level ?? 0)
        );
      })[0];
    return bridge ?? mainGem;
  };

  // Pick compatible supports for a skill up to stage's max support tier and socket count
  const preferredSupportIds = new Set(candidate.request.support);
  function pickStageSupports(gem: Hit, stageIndex: number, maxCount: number) {
    const e = primaryEffect(gem);
    const maxTier = STAGE_MAX_SUPPORT_TIER[stageIndex];
    const isLightning = e.skillTypes?.includes("Lightning");
    const isCold = e.skillTypes?.includes("Cold");
    const isFire = e.skillTypes?.includes("Fire");
    const isChaos = e.skillTypes?.includes("Chaos") || /poison/i.test(e.description ?? "");
    const isSpell = e.skillTypes?.includes("Spell");

    const eligible = allSupports
      .filter((s) => {
        const se = primaryEffect(s);
        const tier = (s.facts.tier as number | undefined) ?? 1;
        if (tier > maxTier) return false;
        if (!supportTypes(se, e.skillTypes ?? [], e.minionSkillTypes ?? [])) return false;
        const n = s.name.toLowerCase();
        if (/fire attunement/i.test(n) && !isFire) return false;
        if (/cold attunement/i.test(n) && !isCold) return false;
        if (/lightning attunement/i.test(n) && !isLightning) return false;
        if (/inhibitor/i.test(n)) return false;
        if (/brutality/i.test(n) && (isLightning || isCold || isFire || isChaos)) return false;
        return true;
      })
      .sort((a, b) => {
        const scoreSup = (s: Hit) => {
          const n = s.name.toLowerCase();
          let pts = preferredSupportIds.has(s.id) ? 20 : 0;
          if (isChaos && /deadly poison|poison|swift affliction|bursting plague|corrosion/i.test(n)) pts += 10;
          if (isSpell && /considered casting|lightning mastery|rapid casting|efficiency|prolonged duration|ballistics|supercritical/i.test(n)) pts += 9;
          if (isLightning && /lightning attunement|lightning mastery|innervate|volt/i.test(n)) pts += 8;
          if (isCold && /cold attunement|ice bite|cold penetration|biting frost/i.test(n)) pts += 8;
          if (e.skillTypes?.includes("Projectile") && /ballistics|pierce|nova projectiles|fork/i.test(n)) pts += 7;
          if (e.skillTypes?.includes("Slam") && /fist of war|heavy swing|heft|jagged ground/i.test(n)) pts += 8;
          if (e.skillTypes?.includes("Melee") && /rapid attacks|close combat|heft|heavy swing|life leech/i.test(n)) pts += 7;
          if (/on kill|thrill of the kill/i.test(n)) pts -= 6;
          return pts + ((s.facts.tier as number | undefined) ?? 1) * 0.5;
        };
        return scoreSup(b) - scoreSup(a);
      });

    const chosen: GuideStage["mainSkills"][number]["supports"] = [];
    const usedFamilies = new Set<string>();
    for (const s of eligible) {
      if (chosen.length >= maxCount) break;
      const family = String(s.facts.family ?? s.id);
      if (usedFamilies.has(family)) continue;
      usedFamilies.add(family);
      chosen.push({
        id: s.id,
        name: s.name,
        priority: chosen.length + 1,
        tier: s.facts.tier as number | undefined,
        attribute: s.facts.attribute as "str" | "dex" | "int" | undefined,
        description: primaryEffect(s).description?.slice(0, 140),
      });
    }
    return chosen;
  }

  // Gather stage-appropriate utility & Spirit skills
  const companionGem = candidate.companion
    ? search({ kind: "gem", id: candidate.companion.request.skill }).results[0]
    : undefined;
  const candidateUtilities = allSkills.filter((g) => {
    const e = primaryEffect(g);
    const tier = g.facts.tier as number | undefined;
    if (!tier || tier < 1 || e.fromItem || e.fromTree) return false;
    if (g.id === mainGem.id) return false;
    const types = e.skillTypes ?? [];
    if (types.some((t) => ["Triggered", "InbuiltTrigger", "Meta", "MultipleReservation", "Minion"].includes(t)))
      return false;
    const wepVerdict = classifyWeaponRestriction(e, mainWeaponData);
    if (wepVerdict.pass !== true) return false;
    const isPersistentBuff = types.includes("Persistent") && types.includes("Buff") && !types.includes("TriggersOtherSkill");
    const isHelper =
      types.includes("AppliesCurse") ||
      types.includes("Warcry") ||
      types.includes("Orb") ||
      types.includes("GrantsStealth") ||
      types.includes("Mark");
    if (!isPersistentBuff && !isHelper) return false;
    // Element/role coherence
    if (types.includes("Herald") && !mainTypes.includes("Attack")) return false;
    if (g.name === "Herald of Plague" && !mainTypes.includes("Chaos") && !/poison/i.test(discInput.goal))
      return false;
    if (types.includes("AppliesCurse") && types.includes("Chaos") && !mainTypes.includes("Chaos") && !/poison/i.test(discInput.goal))
      return false;
    if (types.includes("Warcry") && types.includes("Fire") && !mainTypes.includes("Fire") && !mainTypes.includes("Slam") && !mainTypes.includes("Physical"))
      return false;
    return true;
  });

  // Build progressive passive tree with real GGG coordinates
  const coords = await loadTreeCoordinates(report.patch);
  const terms = [
    ...new Set([
      ...(discInput.goal.toLowerCase().match(/[a-z]{3,}/g) ?? []),
      ...mainGem.tags,
      ...fam.toLowerCase().split(" "),
      ...(discInput.damageType ? [discInput.damageType.toLowerCase()] : []),
    ]),
  ].filter((w) => w.length >= 3);

  const passiveTree = buildProgressivePassiveTree({
    tree: search.tree,
    coords,
    className: discInput.class,
    ascendancyId: branch.id,
    terms,
    skillTypes: mainTypes,
    skillId: mainGem.id,
    defenseFocus: discInput.defense ?? "balanced",
    initialPassives: candidate.request.passive,
  });

  const currentIndex = PROGRESSION_STAGE_DEFS.findIndex(d => (discInput.level ?? 90) <= d.maxLevel);
  const supportHit = (id: string) => search({ kind: "gem", id }).results[0];
  function checkedSupports(ids: string[]): GuideStage["mainSkills"][number]["supports"] {
    return ids.map((id, index) => {
      const hit = supportHit(id);
      return {
        id, name: hit.name, priority: index + 1,
        tier: hit.facts.tier as number | undefined,
        attribute: hit.facts.attribute as "str" | "dex" | "int" | undefined,
        description: primaryEffect(hit).description?.slice(0, 140),
      };
    });
  }
  function reservation(rank: GemRankFact, supports: { id: string }[]) {
    return linkedSpirit(rank, supports.map(s =>
      (supportHit(s.id).facts.ranks as GemRankFact[])[0] ?? {}));
  }

  const stages: GuideStage[] = PROGRESSION_STAGE_DEFS.map((target, stageIndex) => {
    const current = stageIndex === currentIndex;
    const def = current ? {
      ...target,
      maxLevel: discInput.level ?? target.maxLevel,
      spiritBudget: discInput.spirit ?? target.spiritBudget,
      regularPoints: candidate.budgets.points ?? 0,
      ascendancyPoints: candidate.budgets.ascendancyPoints ?? 0,
    } : target;
    const stageMainGem = current ? mainGem : findBridgeSkill(def.maxLevel);
    const stageMainEffect = primaryEffect(stageMainGem);
    const stageMainRanks = stageMainGem.facts.ranks as GemRankFact[];
    const usableRank = current
      ? stageMainRanks.find(r => r.rank === candidate.rank)
      : [...stageMainRanks].reverse().find(r => (r.level ?? 99) <= def.maxLevel);
    if (!usableRank) throw new Error("No accessible skill rank for " + def.label);
    const mainSupports = current
      ? checkedSupports(candidate.request.support)
      : pickStageSupports(stageMainGem, stageIndex, STAGE_MAIN_SOCKETS[stageIndex]);
    const mainSpirit = reservation(usableRank, mainSupports);
    const mainAttr = resolveGemAttributes({
      gemId: stageMainGem.id,
      tier: stageMainGem.facts.tier as number | undefined,
      reqWeights: stageMainGem.facts.reqWeights as ReqWeights | undefined,
      rank: usableRank,
    });
    const isBridge = stageMainGem.id !== mainGem.id;

    const mainSkillGroup: GuideStage["mainSkills"][number] = {
      id: stageMainGem.id,
      name: stageMainGem.name,
      role: "main",
      gemLevel: usableRank.rank,
      requiredLevel: usableRank.level ?? 1,
      tier: (stageMainGem.facts.tier as number | undefined) ?? 1,
      mode: current ? String(candidate.mode ?? "Base") : String(stageMainEffect.statSets[0]?.label ?? "Base"),
      spiritCost: mainSpirit,
      supports: mainSupports,
      acquisitionNote: isBridge
        ? `Leveling bridge using ${stageMainGem.name} (Tier ${stageMainGem.facts.tier ?? 1}, Lv ${usableRank.level ?? 1}). Switch to ${mainGem.name} once you reach character level ${mainMinLevel} and cut a Tier ${mainGem.facts.tier ?? 1} skill gem.`
        : `Cut or upgrade ${stageMainGem.name} to gem level ${usableRank.rank} (requires character level ${usableRank.level ?? 1}).`,
      verified: mainAttr.required !== null,
    };

    // Select accessible utility & Spirit skills for this stage
    const utilitySkills: GuideStage["utilitySkills"] = [];
    const spiritAllocations: GuideStage["spiritPlan"]["allocations"] = [];
    const existing = current ? discInput.reserved ?? 0 : 0;
    if (existing) spiritAllocations.push({ skill: "Already reserved", spirit: existing, note: "Existing character reservations" });
    if (mainSpirit) spiritAllocations.push({ skill: stageMainGem.name, spirit: mainSpirit, note: "Includes linked supports" });
    let reservedSpirit = existing + mainSpirit;
    if (reservedSpirit > def.spiritBudget) throw new Error("Insufficient Spirit for " + def.label);

    const orderedUtils = [
      ...(companionGem ? [companionGem] : []),
      ...(current ? [] : candidateUtilities.filter((u) => u.id !== companionGem?.id)),
    ];

    for (const u of orderedUtils) {
      if (utilitySkills.length >= (stageIndex < 2 ? 2 : 3)) break;
      const ue = primaryEffect(u);
      const uRanks = u.facts.ranks as GemRankFact[];
      const uRank = current
        ? uRanks.find(r => r.rank === candidate.companion?.rank)
        : [...uRanks].reverse().find(r => (r.level ?? 99) <= def.maxLevel);
      if (!uRank) {
        if (current) throw new Error("Missing companion rank");
        continue;
      }
      const uSupports = current
        ? checkedSupports(candidate.companion!.request.support)
        : pickStageSupports(u, stageIndex, uRank.spiritReservationFlat ? 1 : STAGE_UTIL_SOCKETS[stageIndex]);
      const spiritCost = reservation(uRank, uSupports);
      if (reservedSpirit + spiritCost > def.spiritBudget) {
        if (current) throw new Error("Insufficient Spirit for companion");
        continue;
      }
      const isSpirit = spiritCost > 0;
      const uAttr = resolveGemAttributes({
        gemId: u.id,
        tier: u.facts.tier as number | undefined,
        reqWeights: u.facts.reqWeights as ReqWeights | undefined,
        rank: uRank,
      });
      reservedSpirit += spiritCost;
      if (isSpirit) {
        spiritAllocations.push({
          skill: u.name,
          spirit: spiritCost,
          note: `Requires Lv ${uRank.level ?? 1} (Tier ${u.facts.tier ?? 1} Spirit gem).`,
        });
      }
      utilitySkills.push({
        id: u.id,
        name: u.name,
        role: isSpirit ? "spirit" : ue.skillTypes?.includes("AppliesCurse") || ue.skillTypes?.includes("Orb") ? "setup" : "utility",
        gemLevel: uRank.rank,
        requiredLevel: uRank.level ?? 1,
        tier: (u.facts.tier as number | undefined) ?? 1,
        mode: String(ue.statSets[0]?.label ?? "Base"),
        spiritCost,
        supports: uSupports,
        acquisitionNote: isSpirit
          ? `Cut from a Tier ${u.facts.tier ?? 1} Spirit gem at Lv ${uRank.level ?? 1}+ (${spiritCost} Spirit).`
          : `Cut from a Tier ${u.facts.tier ?? 1} Skill gem at Lv ${uRank.level ?? 1}+.`,
        verified: uAttr.required !== null,
      });
    }

    const accessible = familyWeapons.filter(w => w.level <= def.maxLevel);
    const selectedBase = accessible.find(w => w.hit.id === mainWeapon.id);
    const keepBase = current || (!!selectedBase && !!(discInput.lockWeapon || selectedWeaponId));
    const stageWeapons = keepBase ? [mainWeapon.name] : accessible.slice(-3).map(w => w.hit.name);
    const weaponRequirements = keepBase ? mainWeaponData.req : accessible.at(-1)?.data.req;

    // Aggregate verified attribute requirements for this stage
    const reqs = { str: 0, dex: 0, int: 0 };
    let allAttrsVerified = mainAttr.required !== null;
    const applyAttr = (a: { str?: number; dex?: number; int?: number } | null | undefined) => {
      if (!a) return;
      reqs.str = Math.max(reqs.str, a.str ?? 0);
      reqs.dex = Math.max(reqs.dex, a.dex ?? 0);
      reqs.int = Math.max(reqs.int, a.int ?? 0);
    };
    applyAttr(mainAttr.required);
    applyAttr(weaponRequirements);
    const supportCap = { str: 0, dex: 0, int: 0 };
    for (const grp of [mainSkillGroup, ...utilitySkills]) {
      for (const sup of grp.supports) {
        if (sup.attribute) supportCap[sup.attribute] += 5;
      }
    }
    applyAttr(supportCap);
    for (const u of utilitySkills) {
      const hit = search({ kind: "gem", id: u.id }).results[0];
      const uRank = (hit?.facts.ranks as GemRankFact[] | undefined)?.find((r) => r.rank === u.gemLevel);
      const res = resolveGemAttributes({
        gemId: u.id,
        tier: hit?.facts.tier as number | undefined,
        reqWeights: hit?.facts.reqWeights as ReqWeights | undefined,
        rank: uRank,
      });
      if (res.required) applyAttr(res.required);
      else allAttrsVerified = false;
    }

    const isSpellBuild = mainTypes.includes("Spell");
    const isChaosBuild = mainTypes.includes("Chaos") || /poison/i.test(discInput.goal);
    const defenseMods =
      discInput.defense === "es"
        ? ["Maximum Energy Shield", "Faster start of Energy Shield Recharge", "Elemental Resistances"]
        : discInput.defense === "evasion"
          ? ["Evasion Rating", "Maximum Life", "Elemental Resistances"]
          : discInput.defense === "armour"
            ? ["Armour", "Maximum Life", "Elemental Resistances"]
            : ["Maximum Life", "Evasion / Energy Shield or Armour", "Elemental Resistances"];

    const weaponPriorityMods = isSpellBuild
      ? ["+ to Level of Spell Skills", "% increased Spell Damage", "Spell Critical Hit Chance", "Cast Speed"]
      : isChaosBuild
        ? ["High Physical DPS (flat + % Physical)", "Attack Speed", "Accuracy Rating", "Critical Hit Chance"]
        : ["High Physical / Elemental Weapon DPS", "Attack Speed", "Critical Hit Chance", "Accuracy Rating"];

    const equipment: GuideStage["equipment"] = [
      {
        slot: "Weapon",
        recommendedBases: stageWeapons,
        priorityMods: weaponPriorityMods,
        note: keepBase ? "Keep " + mainWeapon.name + " and improve its modifiers." :
          stageIndex < 5
            ? `Upgrade weapon base whenever vendors or drops beat your current ${fam} DPS/levels (cap Lv ${def.maxLevel}).`
            : `Invest first in a high-tier ${fam} base before chasing luxury jewellery.`,
      },
      {
        slot: "Body Armour & Defences",
        recommendedBases: [],
        priorityMods: [...defenseMods, ...(stageIndex >= 5 ? ["Chaos Resistance"] : [])],
        note:
          stageIndex >= 5
            ? "Cap 75% Fire, Cold, and Lightning resistance after campaign penalties and push positive Chaos resistance."
            : "Prioritize sockets, life, and elemental resistances for upcoming act bosses.",
      },
      {
        slot: "Boots",
        recommendedBases: [],
        priorityMods: [
          stageIndex >= 5 ? "25%+ Movement Speed" : "10–20% Movement Speed",
          "Maximum Life",
          "Elemental Resistances",
        ],
        note: "Movement speed directly improves dodge timing and clearing uptime.",
      },
      {
        slot: "Jewellery (Amulet, Rings, Belt)",
        recommendedBases: [],
        priorityMods: [
          ...(isSpellBuild ? ["+ to Spell Skills (Amulet)", "Spirit (if needed)", "Cast Speed"] : ["Flat Added Damage to Attacks", "Accuracy", "Life / Mana Leech"]),
          "Missing Attributes (Str/Dex/Int)",
          "Elemental & Chaos Resistances",
        ],
        note: "Use rings and amulet to fix attribute gates and resistance gaps cleanly.",
      },
      {
        slot: "Flasks & Jewels",
        recommendedBases: [],
        priorityMods: ["Current-tier Life Flask (instant/recovery)", "Mana Flask without life-loss penalties", "Damage / Crit / Speed Jewels"],
        note: "Upgrade flask bases every act; never run an outdated life flask into bosses.",
      },
    ];

    if (current && candidate.budgets.spiritRemaining !== undefined &&
        def.spiritBudget - reservedSpirit !== candidate.budgets.spiritRemaining)
      throw new Error("Guide and discovery disagree on Spirit");
    const stageAscNodes = passiveTree.ascendancyOrder
      .filter(a => passiveTree.nodes.some(n => n.hash === a.hash && n.order <= def.ascendancyPoints))
      .map((a) => a.name);
    const stageNewNotables = passiveTree.nodes
      .filter((n) => !n.ascendancy && n.isNotable && n.order <= def.regularPoints && n.stageIndex === stageIndex)
      .map((n) => n.name);

    const utilityNames = utilitySkills.map((u) => u.name);
    const setupSkill = utilitySkills.find((u) => u.role === "setup" || u.role === "utility")?.name;
    const spiritNames = utilitySkills.filter((u) => u.role === "spirit").map((u) => u.name);

    const mappingRotation = [
      ...(spiritNames.length ? [`Keep ${spiritNames.join(" + ")} toggled on (${reservedSpirit}/${def.spiritBudget} Spirit).`] : []),
      ...(setupSkill ? [`Open dense packs with ${setupSkill} when safe.`] : []),
      `Clear packs using ${mainSkillGroup.name} linked with ${mainSupports.slice(0, 3).map((s) => s.name).join(" + ") || "available supports"}.`,
      "Reposition between casts/strikes and keep moving once monsters fall into lethal range.",
    ];

    const bossingRotation = [
      ...(setupSkill ? [`Apply ${setupSkill} before committing to your damage window.`] : []),
      `Commit burst cycles with ${mainSkillGroup.name} during safe boss openings.`,
      candidate.recovery.hasBossRecovery
        ? `Maintain lone-boss sustain via ${candidate.recovery.boss[0]}`
        : "Watch Life and Mana flasks carefully on lone bosses — do not rely on on-kill effects.",
      stageIndex >= 7
        ? "Verify boss support swaps (single-target damage/duration over pure clear links) before pinnacle keys."
        : "Save movement/dodge charges for telegraphed slams and refresh buffs only during downtime.",
    ];

    const troubleshooting: GuideStage["troubleshooting"] = [
      {
        symptom: "Running out of Mana or Life during sustained casts/attacks",
        fix: `Check Efficiency support links, upgrade your Mana/Life flask tier, and verify attribute requirements (${reqs.str} Str / ${reqs.dex} Dex / ${reqs.int} Int).`,
      },
      {
        symptom: "Damage feels low against rares or Act/Map bosses",
        fix: `Upgrade ${mainSkillGroup.name} to gem level ${usableRank.rank} and refresh your ${fam} weapon base (${stageWeapons.at(-1) ?? mainWeapon.name}).`,
      },
      {
        symptom: "Dying to elemental bursts or telegraphed boss hits",
        fix: "Swap a ring/belt slot for the boss's element resistance, keep movement speed on boots, and test recovery on a lone boss before pushing higher tiers.",
      },
    ];

    const headlineByStage: Record<StageId, string> = {
      "act-1": `Establish ${mainSkillGroup.name} core & first 30 Spirit`,
      "act-2": `Unlock ${branch.name} Ascendancy & early support links`,
      "act-3": `Reach 60 Spirit, 4 Ascendancy points & ${isBridge ? "prepare main swap" : "scale core links"}`,
      "act-4": `Upgrade Tier 4 supports & lock in ${mainSkillGroup.name} loop`,
      "act-5": `Reach 100 campaign Spirit & add full utility layer`,
      "act-6": `Cap elemental resistances & prepare clean map entry`,
      "early-maps": `Scale T1–T10 waystones & unlock 6 Ascendancy points`,
      "endgame-t15": `Optimize T15 mapping, 8 Ascendancy points & 5-link setup`,
      "pinnacle-boss": `Tune lone-boss sustain, weapon sets & pinnacle damage`,
    };

    const checklist = [
      { id: `${def.id}-gem`, text: `Equip ${mainSkillGroup.name} (gem level ${usableRank.rank}) with ${mainSupports.slice(0, 2).map((s) => s.name).join(" + ") || "initial supports"}.` },
      { id: `${def.id}-attr`, text: `Meet stage attribute targets: ${reqs.str} Str, ${reqs.dex} Dex, ${reqs.int} Int.` },
      { id: `${def.id}-spirit`, text: `Confirm ${def.spiritBudget} Spirit budget (${reservedSpirit} reserved, ${def.spiritBudget - reservedSpirit} free).` },
      ...(stageAscNodes.length > 0 && [1, 2, 6, 7].includes(stageIndex)
        ? [{ id: `${def.id}-asc`, text: `Complete Ascendancy trial and allocate: ${stageAscNodes.join(" → ")}.` }]
        : []),
      { id: `${def.id}-gear`, text: `Check ${fam} weapon upgrade (${stageWeapons.at(-1) ?? mainWeapon.name}) and elemental resistances.` },
    ];

    const stageObj: GuideStage = {
      id: def.id,
      label: def.label,
      levelRange: def.levelRange,
      minLevel: def.minLevel,
      maxLevel: def.maxLevel,
      headline: headlineByStage[def.id],
      summary: current ? "Current loadout at level " + def.maxLevel + ". The .build exports these links and the selected passive path." : isBridge
        ? `At Lv ${def.levelRange}, ${mainGem.name} (Lv ${mainMinLevel}+) is not yet available. Level smoothly with ${mainSkillGroup.name} and ${fam} scaling, collecting permanent ${def.label} rewards.`
        : `Run ${mainSkillGroup.name} with ${utilityNames.length ? utilityNames.join(" + ") : "core utility"} at Lv ${def.levelRange}. Prioritize connected passive notables and keep gear/flasks current.`,
      passiveBudget: def.regularPoints,
      ascendancyBudget: def.ascendancyPoints,
      spiritBudget: def.spiritBudget,
      mainSkills: [mainSkillGroup],
      utilitySkills,
      equipment,
      attributes: { ...reqs, verified: allAttrsVerified },
      spiritPlan: {
        available: def.spiritBudget,
        reserved: reservedSpirit,
        remaining: def.spiritBudget - reservedSpirit,
        allocations: spiritAllocations,
      },
      passiveStep: {
        targetRegularPoints: Math.min(def.regularPoints, passiveTree.totalRegularPoints),
        targetAscendancyPoints: Math.min(def.ascendancyPoints, passiveTree.totalAscendancyPoints),
        focusSummary: stageNewNotables.length
          ? `Path toward ${stageNewNotables.slice(0, 4).join(", ")} (up to ${Math.min(def.regularPoints, passiveTree.totalRegularPoints)} regular points).`
          : `Consolidate travel, attribute, and defensive nodes toward endgame clusters (${Math.min(def.regularPoints, passiveTree.totalRegularPoints)} regular points).`,
        ascendancyOrder: stageAscNodes,
      },
      campaignRewards: CAMPAIGN_REWARDS[def.id],
      rotations: {
        mapping: mappingRotation,
        bossing: bossingRotation,
      },
      troubleshooting,
      checklist,
    };

    // Selective section regeneration: preserve untouched sections from existingGuide if requested
    const prevStage = options?.existingGuide?.stages.find((s) => s.id === def.id);
    if (prevStage && !current && regenerateSection !== "all") {
      return {
        ...prevStage,
        rotations: regenerateSection === "rotations" ? stageObj.rotations : prevStage.rotations,
        equipment: regenerateSection === "equipment" ? stageObj.equipment : prevStage.equipment,
        troubleshooting:
          regenerateSection === "troubleshooting"
            ? stageObj.troubleshooting
            : prevStage.troubleshooting,
        passiveStep: regenerateSection === "passives" ? stageObj.passiveStep : prevStage.passiveStep,
        mainSkills: regenerateSection === "skills" ? stageObj.mainSkills : prevStage.mainSkills,
        utilitySkills:
          regenerateSection === "skills" ? stageObj.utilitySkills : prevStage.utilitySkills,
        spiritPlan: regenerateSection === "skills" ? stageObj.spiritPlan : prevStage.spiritPlan,
        attributes: regenerateSection === "skills" ? stageObj.attributes : prevStage.attributes,
      };
    }
    return stageObj;
  });

  // Collect verified evidence references across skills, supports, weapons, and ascendancy notables
  const evidenceMap = new Map<string, BuildGuide["evidence"][number]>();
  const addEvidence = (item: BuildGuide["evidence"][number]) => {
    const key = item.kind + ":" + item.id;
    if (!evidenceMap.has(key)) evidenceMap.set(key, item);
  };
  for (const g of candidate.evidence) {
    addEvidence({
      kind: "skill",
      id: g.id,
      name: g.name,
      file: g.source.file,
      revision: g.source.revision,
      referenceUrl: poe2dbLink(g.name),
    });
    for (const s of g.supports) {
      addEvidence({
        kind: "support",
        id: s.id,
        name: s.name,
        file: s.source.file,
        revision: s.source.revision,
        referenceUrl: poe2dbLink(s.name),
      });
    }
  }
  addEvidence({
    kind: "weapon",
    id: mainWeapon.id,
    name: mainWeapon.name,
    file: mainWeapon.source.file,
    revision: mainWeapon.source.revision,
    referenceUrl: poe2dbLink(mainWeapon.name),
  });
  for (const a of passiveTree.ascendancyOrder) {
    addEvidence({
      kind: "passive",
      id: a.id,
      name: a.name,
      file: "tree.json",
      revision: report.snapshotSha256.slice(0, 12),
      referenceUrl: poe2dbLink(branch.name ?? a.name),
    });
  }

  // Export the same checked loadout as discovery. The full progression tree and
  // later stage targets are suggestions for future upgrades.
  const finalDraft = candidate.draft;

  const guideId =
    existingGuideId ||
    options?.existingGuide?.id ||
    `${branch.id.toLowerCase()}-${mainGem.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`;

  const finalPassiveTree =
    options?.existingGuide && regenerateSection !== "all" && regenerateSection !== "passives"
      ? options.existingGuide.passiveTree
      : {
          classStartHash: passiveTree.classStartHash,
          ascendancyStartHash: passiveTree.ascendancyStartHash,
          hasOfficialCoordinates: passiveTree.hasOfficialCoordinates,
          totalRegularPoints: passiveTree.totalRegularPoints,
          totalAscendancyPoints: passiveTree.totalAscendancyPoints,
          maxRegularBudget: passiveTree.maxRegularBudget,
          maxAscendancyBudget: passiveTree.maxAscendancyBudget,
          connectivityValid: passiveTree.connectivityValid,
          budgetValid: passiveTree.budgetValid,
          ascendancyOrder: passiveTree.ascendancyOrder,
          nodes: passiveTree.nodes,
          weaponSetNotes: passiveTree.weaponSetNotes,
        };

  return buildGuideSchema.parse({
    schemaVersion: 1,
    id: guideId,
    generatedAt: new Date().toISOString(),
    patch: report.patch,
    snapshotSha256: report.snapshotSha256,
    overview: {
      title: `${branch.name} ${mainGem.name}`,
      subtitle: `${discInput.class} › ${branch.name} · ${fam} (${mainWeapon.name}) · Act 1 to Pinnacle`,
      className: discInput.class,
      ascendancyName: branch.name ?? discInput.ascendancy,
      ascendancyId: branch.id,
      weaponFamily: fam,
      weaponBase: mainWeapon.name,
      weaponId: mainWeapon.id,
      characterLevel: discInput.level,
      mainSkill: mainGem.name,
      mainSkillId: mainGem.id,
      goal: discInput.goal,
      playstyleSummary:
        mainEffect.description ||
        `${branch.name} build centered on ${mainGem.name} with ${fam} scaling from Act 1 through T15 maps and pinnacle preparation.`,
      budgetTier: discInput.budget ?? "mid",
      priority: discInput.priority ?? "balanced",
      defenseFocus: discInput.defense ?? "balanced",
      complexity: discInput.complexity ?? "moderate",
      confidence: candidate.confidence,
      eligible: candidate.eligible,
      strengths: candidate.reasons,
      weaknesses: candidate.tradeoffs,
      synergies: candidate.synergies.map((s) => `${s.source}: ${s.summary}`),
      conflicts: candidate.conflicts.map((c) => `${c.source}: ${c.summary}`),
      combos: candidate.combos.map((c) => c.summary),
      recovery: {
        pack: candidate.recovery.pack,
        boss: candidate.recovery.boss,
        warnings: candidate.recovery.warnings,
      },
      scores: candidate.scores,
      lockedPreferences: {
        weapon: discInput.lockWeapon,
        skill: discInput.lockSkill,
      },
      uncertainties: candidate.uncertainties,
    },
    stages,
    passiveTree: finalPassiveTree,
    evidence: [...evidenceMap.values()],
    draft: finalDraft,
  });
}

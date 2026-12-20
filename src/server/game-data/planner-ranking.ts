import { buildSchema } from "../../lib/build";
import type { discoveryPool } from "./planner-discovery";
import {
  analyzeSynergiesAndConflicts,
  detectCombos,
  resolveWeaponLevel,
  scoreCandidateDimensions,
} from "./planner-mechanics";
import type { indexMechanics, EffectEvidence, MechanicsData } from "./planner-search";

type Pool = ReturnType<typeof discoveryPool>;
type Search = ReturnType<typeof indexMechanics>;
type PickRef = { option: number; link: number };
const tokens = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[a-z]{3,}/g) ?? [])
      .map((w) => w.replace(/sses$/, "ss").replace(/(?<![soi])s$/, ""))
      .filter(
        (w) =>
          ![
            "the",
            "and",
            "for",
            "with",
            "from",
            "skill",
            "build",
            "gem",
            "using",
            "want",
            "use",
            "which",
            "into",
            "while",
            "that",
            "have",
            "more",
            "your",
            "their",
            "this",
            "when",
            "can",
            "are",
            "damage",
          ].includes(w),
      ),
  );

export function goalMatches(goal: string, evidence: string) {
  const words = tokens(evidence);
  return [...tokens(goal)].filter((t) => words.has(t)).slice(0, 4);
}

export function fitScore(input: {
  preferredSkill: boolean;
  preferredWeapon: boolean;
  matches: number;
  recovery: boolean;
  unknowns: number;
  points: number;
  supportCost: number;
}) {
  // A preferred weapon can break a close tie. Equippability itself earns nothing.
  return (
    Number(input.preferredSkill) * 8 +
    Number(input.preferredWeapon) +
    Math.min(4, input.matches) * 3 +
    Number(input.recovery) * 3 -
    Math.min(input.unknowns, 8) * 2 -
    Math.min(input.points, 40) / 20 -
    Math.min(input.supportCost, 60) / 60
  );
}

export function rankOptions(search: Search, pool: Pool, picks: PickRef[], fallback: boolean) {
  const { goal, weaponPreference, skillPreference } = pool.context;
  const selected = new Set(picks.map((p) => p.option));
  const byHash = new Map(search.tree.nodes.map((n) => [n.hash, n]));
  const ascendancyNodes = search.tree.nodes.filter((n) => n.ascendancyId === pool.branchId);
  const same = (value: string | undefined, choices: string[]) =>
    !!value && choices.some((c) => c.toLowerCase() === value.toLowerCase());
  const rows = pool.options.flatMap((row, option) => {
    const weaponData = row.weapon.facts as MechanicsData["weapons"][number];
    const family = weaponData.subType === "Warstaff" ? "Quarterstaff" : String(weaponData.type);
    const preferredWeapon = same(weaponPreference, [family, row.weapon.name, row.weapon.id]);
    const preferredSkill = same(skillPreference, [row.skill.name, row.skill.id]);
    const requested = picks.find((p) => p.option === option);
    if (!fallback && !requested && !preferredSkill && !preferredWeapon) return [];
    const mainEffect = (row.skill.facts.effects as EffectEvidence[])[0];
    const mainTier = (row.skill.facts.tier as number | undefined) ?? 1;

    const links = row.links.flatMap(({ build }, link) => {
      if (!fallback && requested && requested.link !== link) return [];
      const { main, companion, budgets } = build;
      const checks = [...main.checks, ...(companion?.checks ?? [])];
      if (checks.some((c) => c.status === "incompatible")) return [];
      const gaps = [
        ...new Set([
          ...main.checks
            .filter((c) => c.status === "unknown")
            .map((c) => row.skill.name + " · " + c.reason),
          ...(companion?.checks
            .filter((c) => c.status === "unknown")
            .map((c) => companion.skill + " · " + c.reason) ?? []),
        ]),
      ];
      const leech = main.checks.find(
        (c) => c.rule === "leech" && c.status === "compatible",
      )?.reason;
      const matches = goalMatches(
        goal,
        [
          row.skill.name,
          ...row.skill.tags,
          mainEffect.description ?? "",
          ...build.supports,
          companion?.skill,
          ...(companion?.supports ?? []),
          ...row.route.targets.map((n) => n.name),
        ].join(" "),
      );
      const goalLower = goal.toLowerCase();
      const requestedElements = ["lightning", "cold", "fire", "chaos", "poison", "physical"].filter(
        (el) => new RegExp("\\b" + el + "\\b").test(goalLower),
      );
      const skillEvidenceText = [
        row.skill.name,
        ...row.skill.tags,
        ...(mainEffect.skillTypes ?? []),
        ...(requestedElements.includes("poison") ? [mainEffect.description ?? ""] : []),
      ]
        .join(" ")
        .toLowerCase();
      const elementMismatch =
        requestedElements.length > 0 &&
        !requestedElements.some((el) => skillEvidenceText.includes(el));

      const connectedNodes = main.request.passive
        .map((h) => byHash.get(h))
        .filter((n): n is NonNullable<typeof n> => !!n);
      const compGem = companion
        ? search({ kind: "gem", id: companion.request.skill }).results[0]
        : undefined;
      const compEffect = compGem ? (compGem.facts.effects as EffectEvidence[])[0] : undefined;
      const supportEntries = main.request.support.map((id) => {
        const hit = search({ kind: "gem", id }).results[0];
        return {
          id,
          name: hit?.name ?? id,
          effect: hit ? (hit.facts.effects as EffectEvidence[])[0] : undefined,
        };
      });
      const mainTypes = new Set([...(mainEffect.skillTypes ?? []), ...main.addedTypes]);
      const companionTypes = new Set(compEffect?.skillTypes ?? []);
      const combos = detectCombos({
        mainName: row.skill.name,
        mainId: row.skill.id,
        mainEffect,
        companionName: companion?.skill,
        companionEffect: compEffect,
        connectedNodes,
      });
      const synergies = analyzeSynergiesAndConflicts({
        mainName: row.skill.name,
        mainId: row.skill.id,
        mainEffect,
        mainTypes,
        weaponName: row.weapon.name,
        weaponFamily: family,
        supports: supportEntries,
        companionName: companion?.skill,
        companionEffect: compEffect,
        connectedNodes,
        ascendancyNodes,
      });
      const recovery = main.recovery ?? {
        pack: [],
        boss: [],
        warnings: [],
        hasBossRecovery: false,
        hasPackRecovery: false,
      };
      const supportCost = Object.values(budgets.supportRequirements).reduce((a, b) => a + b, 0);
      const points = (budgets.points ?? 0) + (budgets.ascendancyPoints ?? 0);
      const weaponMatchesSkill =
        !!mainEffect.weaponTypes?.includes(weaponData.type) ||
        (mainTypes.has("Spell") && ["Wand", "Staff", "Sceptre"].includes(family));
      const scores = scoreCandidateDimensions({
        mainTypes,
        companionTypes,
        hasCompanion: !!companion,
        synergies,
        combos,
        recovery,
        unknownCount: gaps.length,
        totalChecks: checks.length,
        gemTier: mainTier,
        weaponLevel: resolveWeaponLevel(weaponData) ?? 1,
        supportAttrTotal: supportCost,
        passivePoints: budgets.points ?? 0,
        ascendancyPoints: budgets.ascendancyPoints ?? 0,
        spiritRemaining: budgets.spiritRemaining,
        weaponMatchesSkill,
        goalMatchCount: matches.length,
        preferredSkill,
        preferredWeapon,
        prefs: pool.preferences,
      });

      const legacyFit = fitScore({
        preferredWeapon,
        preferredSkill,
        matches: matches.length,
        recovery: (!!leech || recovery.hasBossRecovery) && /leech|recover|sustain/i.test(goal),
        points,
        unknowns: gaps.length,
        supportCost,
      });
      const score = scores.overall + legacyFit * 0.25 - (elementMismatch ? 14 : 0);
      const activeSynergies = synergies.filter((s) => s.kind === "synergy");
      const conflictList = synergies.filter((s) => s.kind === "conflict" || s.kind === "wasted");
      const prerequisites = [
        ...(main.rank?.level ? [`Character level ${main.rank.level}+ for ${row.skill.name} (gem rank ${main.rank.rank}).`] : []),
        ...combos.filter((c) => c.kind === "missing-prerequisite").map((c) => c.summary),
        ...synergies.filter((s) => s.kind === "caution").map((s) => s.summary),
      ];
      const reasons = [
        preferredSkill ? "Uses your preferred main skill." : "",
        matches.length ? "Matching terms · " + matches.join(", ") + "." : "",
        preferredWeapon ? "Keeps your preferred weapon." : "",
        leech ?? "",
        ...activeSynergies.slice(0, 2).map((s) => s.summary),
        ...combos
          .filter((c) => c.kind === "setup-payoff" || c.kind === "buff-synergy")
          .slice(0, 2)
          .map((c) => c.summary),
      ].filter(Boolean);
      if (!reasons.length)
        reasons.push("Alternative based on the available skills and weapon checks.");
      const tradeoffs = [
        !preferredWeapon && weaponPreference
          ? "Switches from " + weaponPreference + " to " + family + " for stronger mechanical fit."
          : "",
        main.lifeCostWarning ?? "",
        main.request.leech ? "Leech eligibility does not guarantee sustained recovery." : "",
        ...conflictList.map((c) => c.summary),
        ...recovery.warnings.slice(0, 2),
        ...gaps,
      ].filter(Boolean);
      if (!tradeoffs.length)
        tradeoffs.push("Damage and sustained costs still need an in-game test.");
      const confidence =
        gaps.length === 0 ? ("high" as const) : gaps.length <= 2 ? ("medium" as const) : ("low" as const);
      return [
        {
          option,
          link,
          score,
          scores,
          confidence,
          synergies: activeSynergies,
          conflicts: conflictList,
          combos,
          recovery,
          resourceCost: main.resourceCost,
          prerequisites,
          uncertainties: gaps,
          reasons,
          tradeoffs,
          gaps,
          preferredWeapon,
          preferredSkill,
          eligible: build.status === "compatible",
          mainChecked: main.status === "compatible",
        },
      ];
    });
    return links.sort(compare).slice(0, 1);
  });
  function compare(a: { eligible: boolean; mainChecked: boolean; score: number }, b: typeof a) {
    return (
      Number(b.eligible) - Number(a.eligible) ||
      Number(b.mainChecked) - Number(a.mainChecked) ||
      b.score - a.score
    );
  }
  const ordered = rows.sort(compare);
  const shortlist = ordered
    .filter((r) => fallback || selected.has(r.option) || r.preferredSkill || r.eligible)
    .slice(0, 3);
  const preferred = ordered.find((r) => r.preferredWeapon && r.eligible);
  if (preferred && !shortlist.includes(preferred)) shortlist.splice(2, 1, preferred);
  return shortlist.sort(compare).map((p) => {
    const row = pool.options[p.option],
      choice = row.links[p.link];
    const { main, companion, supports, budgets } = choice.build;

    const path = main.request.passive.map((hash) => {
      const node = byHash.get(hash);
      if (!node?.id) throw new Error("Unresolved passive");
      return {
        hash,
        id: node.id,
        name: node.name ?? node.id,
        stats: node.stats ?? [],
        free: !!node.isFree,
        ascendancy: !!node.ascendancyId,
      };
    });
    const skillEvidence = (id: string) => {
      const hit = search({ kind: "gem", id }).results[0];
      const effect = (hit.facts.effects as EffectEvidence[])[0];
      return { id, name: hit.name, description: effect.description, source: effect.source };
    };
    const groups = [
      { request: main.request, rank: main.rank?.rank, mode: choice.label, names: supports },
      ...(companion
        ? [
            {
              request: companion.request,
              rank: companion.rank,
              mode: companion.mode,
              names: companion.supports,
            },
          ]
        : []),
    ];
    const evidence = groups.map((g) => ({
      ...skillEvidence(g.request.skill),
      supports: g.request.support.map(skillEvidence),
    }));
    const notes = [
      pool.context.class + " · " + pool.context.ascendancy + " · " + row.weapon.name,
      ...p.reasons,
      ...p.tradeoffs,
      ...groups.map((g, i) => [evidence[i].name, ...g.names].join(" + ")),
      path.length ? "Passives · " + path.map((n) => n.name).join(" → ") : "",
      budgets.spiritRemaining !== undefined ? budgets.spiritRemaining + " Spirit remaining." : "",
      "Discovery snapshot " + pool.patch + " · " + pool.snapshotSha256,
      "Checks describe the original draft. Recheck edits and verify IDs in game.",
    ].filter(Boolean);
    const draft = buildSchema.parse({
      name: (row.skill.name + " · " + pool.context.ascendancy + " · " + row.weapon.name).slice(
        0,
        120,
      ),
      ascendancy: pool.branchId,
      description: notes.join("\n\n"),
      skills: groups.map((g) => ({
        id: g.request.skill,
        support_skills: g.request.support,
        additional_text: [g.mode, "Gem level " + g.rank].join(" · "),
      })),
      inventory_slots: [
        { inventory_id: "Weapon1", additional_text: row.weapon.name + " · " + row.weapon.id },
      ],
      passives: path.map((n) => n.id),
    });
    return { ...p, draft, path, evidence };
  });
}

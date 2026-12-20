import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { parseBuild, exportBuild } from "../src/lib/build";
import { getRedis } from "../src/server/cache";
import { discover, discoveryPolicy } from "../src/server/game-data/planner-discovery";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import lock from "./planner-sources.lock.json";

// Reviewed scenarios, not player imports. Include a level-19 caster at endgame
// and a soft preference, where switching weapons is explicitly allowed.
const scenarios = [
  {
    class: "Witch",
    ascendancy: "Blood Mage",
    goal: "Spark lightning critical hits for T15 maps and bosses",
    lockWeapon: "Gelid Staff",
    lockSkill: "Spark",
    rank: 19,
    level: 88,
    int: 158,
    str: 86,
    dex: 42,
  },
  {
    class: "Witch",
    ascendancy: "Blood Mage",
    goal: "physical attack life leech",
    weapon: "Dagger",
  },
  { class: "Monk", ascendancy: "Invoker", goal: "cold melee", lockWeapon: "Quarterstaff" },
  { class: "Warrior", ascendancy: "Titan", goal: "slam", lockWeapon: "One Hand Mace" },
  { class: "Sorceress", ascendancy: "Stormweaver", goal: "lightning spells", lockWeapon: "Wand" },
  { class: "Huntress", ascendancy: "Amazon", goal: "lightning projectiles", lockWeapon: "Spear" },
];
const targets = [
  ["Spark"],
  ["Blade Vortex", "Ethereal Knives"],
  ["Ice Strike", "Wave of Frost", "Glacial Cascade"],
  ["Sunder", "Earthquake", "Leap Slam"],
  ["Spark", "Arc"],
  ["Lightning Spear"],
];
const args = process.argv.slice(2);
assert(
  args.every((a) => ["--ollama", "--export"].includes(a)),
  "Expected --ollama or --export",
);
const live = args.includes("--ollama");
if (live) {
  assert.equal(process.env.BUILD_AI_PROVIDER, "ollama");
  assert.match(
    process.env.REDIS_URL ?? "",
    /^redis:\/\/127\.0\.0\.1:\d+\/15$/,
    "Use disposable loopback Redis database 15",
  );
  assert.equal(process.env.BUILD_AI_DAILY_LIMIT, "3", "Limit the rehearsal to three calls");
}
const search = await loadKnowledge();
const policy = discoveryPolicy(new Request("http://127.0.0.1/release"));
const offline = { ...policy, reserve: async () => "disabled" as const };
const defaults = {
  level: 65,
  str: 100,
  dex: 100,
  int: 100,
  sockets: 2,
  points: 10,
  ascendancyPoints: 4,
  spirit: 100,
  reserved: 20,
  utilitySockets: 1,
};
const output = "test-results/planner-release";
const results = [];
if (args.includes("--export")) await mkdir(output, { recursive: true });
try {
  for (const [i, test] of scenarios.entries()) {
    const request = { ...defaults, ...test };
    const start = performance.now();
    const report = await discover(search, request, live ? policy : offline);
    const ms = Math.round(performance.now() - start);
    assert.equal(report.snapshotSha256, lock.snapshotSha256);
    const rows = report.candidates;
    assert.ok(rows.length > 0 && rows.length <= 3, test.goal);
    assert.equal(new Set(rows.map((r) => r.skill)).size, rows.length);
    assert.ok(
      rows.some((r) => targets[i].includes(r.skill)),
      test.goal + " had no reviewed match: " + rows.map((r) => r.skill),
    );
    const branch = search.tree.ascendancies.find(
      (a) => a.base === test.class && a.name === test.ascendancy,
    );
    assert.ok(branch);
    for (const row of rows) {
      const draft = parseBuild(exportBuild(row.draft));
      assert.deepEqual(draft, row.draft);
      assert.equal(draft.ascendancy, branch.id);
      assert.deepEqual(
        draft.passives,
        row.request.passive.map((h) => search.tree.nodes.find((n) => n.hash === h)?.id),
      );
      if (test.lockWeapon) {
        const weapon = search({ kind: "weapon", id: row.request.weapon }).results[0];
        const family = weapon.facts.subType === "Warstaff" ? "Quarterstaff" : weapon.facts.type;
        assert.ok([weapon.name, family].includes(test.lockWeapon));
      }
      if (test.lockSkill) assert.equal(row.skill, test.lockSkill);
      if (test.rank) assert.equal(row.rank, test.rank);
      assert.ok(row.reasons.length && row.tradeoffs.length);
      assert.equal(row.eligible, row.status === "compatible");
      if (!row.eligible) assert.ok(row.gaps.length);
      for (const text of [...row.reasons, ...row.gaps])
        assert.ok(draft.description?.includes(text));
      assert.ok(draft.description?.includes(report.snapshotSha256));
      assert.notEqual(row.skill, "Elemental Weakness");
      assert.equal(draft.skills?.length, row.companion ? 2 : 1);
      for (const [j, group] of [row, row.companion].entries()) {
        if (!group) continue;
        const skill: NonNullable<typeof draft.skills>[number] | undefined = draft.skills?.[j];
        assert.ok(skill && typeof skill !== "string");
        assert.equal(skill.id, group.request.skill);
        assert.deepEqual(skill.support_skills, group.request.support);
        assert.ok(group.checks.every((c) => c.status !== "incompatible"));
        for (const id of [skill.id, ...group.request.support])
          assert.equal(search({ kind: "gem", id }).total, 1);
      }
    }
    if (args.includes("--export"))
      await writeFile(output + "/" + i + "-" + branch.id + ".build", exportBuild(rows[0].draft));
    const line = {
      scenario: test.ascendancy,
      source: report.source,
      reason: report.reason,
      attempts: report.attempts,
      usage: report.usage,
      ms,
      skills: rows.map((r) => r.skill),
      uncertain: rows.filter((r) => !r.eligible).length,
    };
    results.push(line);
    console.log(JSON.stringify(line));
  }
  const conflict = await discover(
    search,
    {
      ...defaults,
      class: "Witch",
      ascendancy: "Blood Mage",
      goal: "physical attack",
      lockWeapon: "Bow",
      lockSkill: "Blade Vortex",
    },
    live ? policy : offline,
  );
  assert.equal(conflict.attempts, 0);
  assert.equal(conflict.candidates.length, 0);
  if (live) {
    assert.ok(
      results.some((r) => r.source === "ollama"),
      "No successful model selection",
    );
    assert.ok(
      results.some((r) => r.reason === "budget" && r.attempts === 0),
      "No quota fallback",
    );
    assert.equal(
      results.reduce((n, r) => n + r.attempts, 0),
      3,
    );
  } else assert.ok(results.every((r) => r.attempts === 0));
  if (args.includes("--export"))
    await writeFile(
      output + "/results.json",
      JSON.stringify({ snapshot: lock.snapshotSha256, results }, null, 2) + "\n",
    );
} finally {
  if (live) getRedis()?.disconnect();
}

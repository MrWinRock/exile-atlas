import assert from "node:assert/strict";
import { buildEvidence, maxEvidenceBytes } from "../src/server/game-data/planner-evidence";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import lock from "./planner-sources.lock.json";
const search = await loadKnowledge();
const scenarios = [
  {
    class: "Monk",
    ascendancy: "Invoker",
    weapon: "Wrapped Quarterstaff",
    skill: "Glacial Cascade",
    support: ["Life Leech I"],
    focus: "cold",
  },
  {
    class: "Warrior",
    ascendancy: "Titan",
    weapon: "Wooden Club",
    skill: "Rolling Slam",
    support: ["Life Leech I"],
  },
  {
    class: "Sorceress",
    ascendancy: "Stormweaver",
    weapon: "Attuned Wand",
    skill: "Spark",
    support: ["Rapid Casting I"],
  },
  {
    class: "Witch",
    ascendancy: "Blood Mage",
    weapon: "Crone Knife",
    skill: "Blade Vortex",
    support: ["Life Leech I"],
    focus: "spell leech",
  },
];
for (const request of scenarios) {
  const bundle = buildEvidence(search, request);
  const size = Buffer.byteLength(JSON.stringify(bundle));
  assert(size <= maxEvidenceBytes);
  assert.equal(bundle.snapshotSha256, lock.snapshotSha256);
  const [branch, weapon, skill, support, passive] = bundle.sections;
  assert.equal(branch.candidates[0].name, request.ascendancy);
  assert.equal(weapon.candidates[0].name, request.weapon);
  assert.equal(skill.candidates[0].name, request.skill);
  assert.equal(support.candidates[0].name, request.support[0]);
  assert(passive.candidates.length > 0);
  for (const group of bundle.sections) {
    assert(group.candidates[0].details, group.kind);
    for (const row of group.candidates) assert(bundle.sources.some((s) => s.file === row.file));
  }
  const primary = skill.candidates[0].details?.effects;
  assert(Array.isArray(primary) && primary[0].statSets.length);
  const rules = support.candidates[0].details?.effects;
  assert(Array.isArray(rules) && rules[0].requireSkillTypes.length);
  if (request.skill === "Spark") assert(skill.total > 1);
  console.log(request.class, request.skill, skill.total, "matches", size, "bytes");
}
const cross = buildEvidence(search, {
  class: "Monk",
  weapon: "Wooden Club",
  skill: "Rolling Slam",
  support: ["Rapid Casting I", "Life Leech I"],
});
assert.equal(cross.compatibility, "unevaluated");
assert.equal(cross.sections[2].candidates[0].name, "Rolling Slam");
assert.deepEqual(
  cross.sections.filter((s) => s.kind === "support").map((s) => s.candidates[0].name),
  ["Rapid Casting I", "Life Leech I"],
);
const trigger = buildEvidence(search, {
  class: "Witch",
  weapon: "Dagger",
  skill: "Cast on Critical",
  rank: 14,
});
const selected = trigger.sections[2].candidates[0].details?.selectedRank;
assert(
  selected &&
    typeof selected === "object" &&
    "spiritReservationFlat" in selected &&
    selected.spiritReservationFlat === 100,
);
const missing = buildEvidence(search, {
  class: "Witch",
  ascendancy: "Abyssal Lich",
  weapon: "Wand",
  skill: "Metadata/Items/Gems/SkillGemSkeletalSniper",
});
assert(missing.sections[0].candidates[0].gaps.length);
assert(
  missing.sections[2].candidates[0].gaps.some((s) => s.includes("CommandSkeletalSniperPlayer")),
);

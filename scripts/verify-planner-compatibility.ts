import assert from "node:assert/strict";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import { evaluateCompatibility } from "../src/server/game-data/planner-compatibility";

const search = await loadKnowledge();
const monk = {
  class: "Monk",
  ascendancy: "Invoker",
  weapon: "Wrapped Quarterstaff",
  skill: "Glacial Cascade",
  mode: "Wave",
  level: 50,
  support: ["Life Leech I"],
};
const run = (input: Parameters<typeof evaluateCompatibility>[1]) =>
  evaluateCompatibility(search, input);
const result = (input: Parameters<typeof run>[0], rule: string) => {
  const statuses = run(input)
    .checks.filter((c) => c.rule === rule)
    .map((c) => c.status);
  return statuses.includes("incompatible")
    ? "incompatible"
    : statuses.includes("unknown")
      ? "unknown"
      : statuses[0];
};
assert.equal(result(monk, "weaponType"), "compatible");
assert.equal(result(monk, "support"), "compatible");
assert.equal(result(monk, "weaponLevel"), "unknown");
assert.equal(run({ ...monk, weapon: "Ashen Staff" }).status, "incompatible");
assert.equal(run({ ...monk, mode: "Stealth" }).status, "incompatible");
assert.equal(run({ ...monk, mode: undefined }).status, "unknown");
assert.equal(result({ ...monk, support: ["Rapid Casting I"] }, "support"), "incompatible");
const warrior = {
  ...monk,
  class: "Warrior",
  ascendancy: "Titan",
  weapon: "Wooden Club",
  skill: "Rolling Slam",
  mode: "Second Slam",
};
assert.equal(result(warrior, "weaponType"), "compatible");
assert.equal(result(warrior, "mode"), "compatible");
assert.equal(run({ ...warrior, weapon: "Crone Knife" }).status, "incompatible");
const mage = {
  ...monk,
  class: "Witch",
  ascendancy: "Blood Mage",
  weapon: "Crone Knife",
  skill: "Blade Vortex",
  mode: "Blades",
  level: 41,
  dex: 41,
  int: 41,
  sockets: 1,
  rank: 11,
};
assert.equal(run(mage).status, "compatible");
assert.equal(run(mage).attributes, "agree");
assert.equal(run({ ...mage, level: 40 }).status, "incompatible");
assert.equal(run({ ...mage, rank: 1 }).status, "unknown");
assert.equal(run({ ...mage, weapon: "Dagger" }).status, "unknown");
assert.equal(result({ ...mage, dex: 40 }, "skillAttributes"), "incompatible");
assert.equal(run({ ...mage, int: undefined }).status, "unknown");
assert.equal(result({ ...mage, int: undefined }, "skillAttributes"), "unknown");
assert.equal(result({ ...mage, dex: 8 }, "weaponAttributes"), "incompatible");
assert.equal(result({ ...mage, sockets: 0 }, "sockets"), "incompatible");
assert.equal(result({ ...mage, sockets: undefined }, "sockets"), "unknown");
assert.equal(
  run({ ...mage, sockets: 2, support: ["Life Leech I", "Life Leech II"] }).status,
  "incompatible",
);
assert.ok(
  run({
    ...mage,
    sockets: 2,
    support: ["Life Leech I", "Metadata/Items/Gems/SupportGemLifeThief"],
  }).checks.some((c) => c.rule === "family" && c.status === "incompatible"),
);
const trigger = {
  ...mage,
  skill: "Cast on Critical",
  mode: undefined,
  rank: 14,
  level: 58,
  int: 103,
  support: [],
  spirit: 120,
  reserved: 20,
};
assert.equal(run(trigger).spiritRemaining, 0);
assert.equal(result(trigger, "spirit"), "compatible");
assert.equal(result({ ...trigger, int: 102 }, "skillAttributes"), "incompatible");
assert.equal(result({ ...trigger, reserved: 21 }, "spirit"), "incompatible");
assert.equal(result({ ...trigger, reserved: undefined }, "spirit"), "unknown");
assert.equal(result({ ...trigger, support: mage.support }, "spirit"), "unknown");
assert.equal(run({ ...trigger, skill: "Herald of Ash", rank: 4 }).spiritRemaining, 70);
assert.equal(result({ ...trigger, skill: "Herald of Ash", rank: 4 }, "skillAttributes"), "unknown");
const caster = {
  ...monk,
  class: "Sorceress",
  ascendancy: "Stormweaver",
  weapon: "Attuned Wand",
  skill: "Metadata/Items/Gems/SkillGemSpark",
  mode: "Base",
  support: ["Rapid Casting I"],
};
assert.equal(result(caster, "support"), "compatible");
assert.equal(result(caster, "weaponType"), "unknown");
assert.equal(result({ ...caster, skill: "Spark" }, "skill"), "unknown");
assert.equal(result({ ...caster, support: monk.support }, "support"), "incompatible");
console.log(
  "Verified primary compatibility across Monk, Warrior, Witch and Sorceress",
  run(mage).snapshotSha256,
);

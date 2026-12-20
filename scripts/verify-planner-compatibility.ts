import assert from "node:assert/strict";
import { loadKnowledge } from "./planner-verification";
import { evaluateCompatibility } from "../src/server/game-data/planner-compatibility";

const search = loadKnowledge();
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
// Wrapped Quarterstaff declares an explicit `req = {}` in PoB's staff.lua (starter level 1 base).
assert.equal(result(monk, "weaponLevel"), "compatible");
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
  str: 5,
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
// Herald of Ash rank 4 (tier 4, 100% Str, level 10 = 21 Str) matches PoE 2 1.0.0 standard curve + PoB.
assert.equal(
  result({ ...trigger, skill: "Herald of Ash", rank: 4, str: 21 }, "skillAttributes"),
  "compatible",
);
assert.equal(
  result({ ...trigger, skill: "Herald of Ash", rank: 4, str: 20 }, "skillAttributes"),
  "incompatible",
);
// Tier-0 / zero-weight internal gems remain unverified (never guessed compatible).
assert.equal(
  result({ ...mage, skill: "Batwing Brume", mode: "Base", rank: 1, support: [] }, "skillAttributes"),
  "unknown",
);
// Attack skills without weaponTypes (e.g. Shield Charge) keep weaponType unknown (missing restriction data).
assert.equal(
  result({ ...warrior, skill: "Shield Charge", mode: "Charge", support: [] }, "weaponType"),
  "unknown",
);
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
// Spark is an unrestricted Spell in PoE 2 (distinguished from missing attack restrictions).
assert.equal(result(caster, "weaponType"), "compatible");
assert.equal(result({ ...caster, skill: "Spark" }, "skill"), "unknown");
assert.equal(result({ ...caster, support: monk.support }, "support"), "incompatible");
const linked = { ...trigger, sockets: 2, support: ["Clarity I", "Vitality I"], spirit: 150 };
assert.equal(run(linked).spiritRemaining, 0);
assert.equal(result({ ...linked, spirit: 149 }, "spirit"), "incompatible");
const herald = {
  ...linked,
  skill: "Herald of Ash",
  mode: "Buff",
  rank: 4,
  support: ["Clarity I", "Find Weakness"],
};
assert.equal(run(herald).spiritRemaining, 82);
const knives = { ...mage, skill: "Ethereal Knives", mode: "Standard", rank: 1, sockets: 2 };
for (const support of [
  ["Magnified Area I", "Wildfire"],
  ["Wildfire", "Magnified Area I"],
]) {
  const changed = { ...knives, support };
  assert.equal(result(changed, "support"), "compatible");
  assert.ok(run(changed).addedTypes.includes("Area"));
}
assert.equal(result({ ...knives, support: ["Magnified Area I"] }, "support"), "incompatible");
const allocated = {
  ...mage,
  passive: ["4739", "8415", "59342", "23416"],
  points: 1,
  ascendancyPoints: 2,
};
assert.match(run(allocated).lifeCostWarning ?? "", /Sanguimancy/);
assert.equal(
  result({ ...allocated, leech: "physical", support: ["Life Leech II"] }, "leech"),
  "compatible",
);
assert.equal(result({ ...allocated, leech: "physical", support: [] }, "leech"), "unknown");
assert.equal(run(allocated).status, "compatible");
assert.equal(run(allocated).path?.ascendancyPoints, 2);
assert.equal(result({ ...allocated, ascendancyPoints: 1 }, "ascendancyPoints"), "incompatible");
assert.equal(result({ ...allocated, points: 0 }, "points"), "incompatible");
assert.equal(result({ ...allocated, points: undefined }, "points"), "unknown");
assert.equal(result({ ...allocated, passive: ["23416", "59342"] }, "path"), "incompatible");
assert.equal(result({ ...allocated, passive: ["18845"] }, "path"), "incompatible");
assert.equal(result({ ...allocated, passive: ["4739", "18845"] }, "path"), "compatible");
assert.equal(result({ ...allocated, passive: ["4739", "4739"] }, "path"), "incompatible");
assert.equal(result({ ...allocated, passive: ["999999999"] }, "path"), "unknown");
assert.equal(result({ ...allocated, ascendancy: "Infernalist" }, "path"), "incompatible");
assert.equal(result({ ...allocated, leech: "physical" }, "leech"), "compatible");
assert.equal(result({ ...allocated, leech: "spell" }, "leech"), "incompatible");
assert.equal(result({ ...knives, mode: "Stealth", leech: "physical" }, "leech"), "incompatible");
const spell = {
  ...allocated,
  skill: caster.skill,
  mode: "Base",
  support: [],
  leech: "spell" as const,
};
assert.equal(result(spell, "leech"), "compatible");
assert.equal(result({ ...spell, passive: ["23416"] }, "leech"), "unknown");
assert.equal(
  run({ ...allocated, lifeCostPerSecond: 31, lifeRecoveryPerSecond: 30 }).status,
  "incompatible",
);
assert.equal(
  run({
    ...mage,
    lockClass: "Witch",
    lockAscendancy: "Blood Mage",
    lockWeapon: "Dagger",
    lockSkill: "Blade Vortex",
  }).status,
  "compatible",
);
for (const lock of [
  { lockClass: "Monk" },
  { lockAscendancy: "Infernalist" },
  { lockWeapon: "Wand" },
  { lockSkill: "Spark" },
]) {
  assert.equal(run({ ...mage, ...lock }).status, "incompatible");
}
assert.equal(result({ ...monk, lockWeapon: "Staff" }, "weaponLock"), "incompatible");
assert.equal(result({ ...monk, lockWeapon: "Quarterstaff" }, "weaponLock"), "compatible");
assert.equal(result({ ...mage, str: 4 }, "capacity"), "incompatible");
assert.equal(result({ ...mage, str: undefined }, "capacity"), "unknown");
assert.equal(result({ ...mage, otherSupport: ["Life Leech I"] }, "capacity"), "incompatible");
assert.equal(run({ ...mage, otherSupport: ["Life Leech I"], str: 10 }).status, "compatible");
assert.equal(result({ ...mage, otherSupport: ["no such support"] }, "capacity"), "unknown");
assert.equal(
  result({ ...mage, otherSupport: ["Oisin's Oath", "Oisin's Oath"] }, "lineage"),
  "incompatible",
);
const meta = { ...trigger, triggerTarget: caster.skill };
const withProjectile = { ...meta, sockets: 2, support: ["Pierce I"] };
assert.equal(result(withProjectile, "support"), "compatible");
assert.equal(run(withProjectile).spiritRemaining, 0);
assert.equal(result({ ...withProjectile, support: ["Arcane Surge"] }, "support"), "incompatible");
assert.equal(run({ ...withProjectile, support: ["Clarity I"], spirit: 130 }).spiritRemaining, 0);
assert.equal(result(meta, "trigger"), "compatible");
assert.ok(run(meta).triggeredTypes?.includes("Triggered"));
assert.equal(result({ ...meta, triggerTarget: "Spark" }, "trigger"), "unknown");
assert.equal(result({ ...meta, triggerTarget: mage.skill }, "trigger"), "incompatible");
assert.equal(
  result(
    { ...meta, triggerTarget: "Metadata/Items/Gem/SkillGemUniqueEarthboundTriggeredSpark" },
    "trigger",
  ),
  "incompatible",
);
assert.equal(result({ ...meta, sockets: 0 }, "sockets"), "incompatible");
assert.equal(result({ ...mage, triggerTarget: caster.skill }, "trigger"), "incompatible");
const secondary = {
  ...warrior,
  skill: "Shockwave Totem",
  effect: "ShockwaveTotemQuakePlayer",
  mode: "Slam",
};
assert.equal(result(secondary, "mode"), "compatible");
assert.equal(result(secondary, "support"), "compatible");
assert.equal(result({ ...secondary, effect: "unrelated" }, "effect"), "unknown");
assert.equal(result({ ...secondary, mode: "Totem" }, "mode"), "incompatible");
const skeletons = { ...trigger, skill: "Skeletal Warrior", rank: 1, instances: 3, spirit: 200 };
assert.equal(run(skeletons).spiritRemaining, 0);
assert.equal(run({ ...skeletons, freeInstances: 1 }).spiritRemaining, 60);
assert.equal(result({ ...skeletons, instances: undefined }, "spirit"), "unknown");
assert.equal(result({ ...skeletons, spirit: 199 }, "spirit"), "incompatible");
assert.equal(result({ ...trigger, instances: 2 }, "instances"), "incompatible");
console.log(
  "Verified primary compatibility across Monk, Warrior, Witch and Sorceress",
  run(mage).snapshotSha256,
);

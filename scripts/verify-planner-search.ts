// Real-data smoke checks. Run after planner:ingest, independently of offline unit tests.
import assert from "node:assert/strict";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import lock from "./planner-sources.lock.json";
const start = performance.now();
const search = await loadKnowledge();
const built = Math.round(performance.now() - start);
const counts = Object.fromEntries(
  (["ascendancy", "passive", "weapon", "gem", "effect"] as const).map((kind) => [
    kind,
    search({ kind, limit: 1 }).total,
  ]),
);
assert.equal(counts.ascendancy, lock.counts.namedAscendancies);
assert.equal(counts.weapon, lock.counts.weapons - lock.counts.hiddenWeapons);
const leech = search({ class: "Witch", kind: "passive", q: "spell leech" });
assert.equal(leech.results[0].name, "Vitality Siphon");
assert.equal(search({ id: "23416" }).results[0].id, leech.results[0].id);
assert.equal(leech.results[0].source.revision, lock.treeCommit);
for (const base of ["Monk", "Warrior", "Sorceress"])
  assert.equal(search({ kind: "ascendancy", class: base }).total, 3);
for (const [name, weapon] of [
  ["Glacial Cascade", "Staff"],
  ["Rolling Slam", "One Hand Mace"],
  ["Spark", null],
]) {
  const gem = search({ kind: "gem", q: name! }).results.find((r) => r.name === name);
  assert(gem);
  const effects = gem.facts.effects;
  assert(Array.isArray(effects) && effects.length);
  const primary = effects[0];
  assert.equal(primary.source.revision, lock.pobCommit);
  assert(primary.statSets[0].index === 1);
  if (weapon) assert(primary.weaponTypes.includes(weapon));
  else assert(primary.skillTypes.includes("Spell"));
}
const variants = search({ kind: "gem", q: "Elemental Penetration" }).results.filter(
  (r) => r.name === "Elemental Penetration",
);
assert(new Set(variants.map((v) => v.id)).size > 1);
const sniper = search({ id: "Metadata/Items/Gems/SkillGemSkeletalSniper" }).results[0];
assert(sniper.gaps.some((g) => g.includes("CommandSkeletalSniperPlayer")));
const trigger = search({ id: "Metadata/Items/Gems/SkillGemCastOnCritical" }).results[0];
assert(Array.isArray(trigger.facts.effects) && trigger.facts.effects.length > 1);
const support = search({ id: "SupportLifeLeechPlayer" }).results[0];
assert.deepEqual(support.facts.requireSkillTypes, ["Attack", "Hit", "AND"]);
assert(search({ tag: "warstaff", kind: "weapon" }).total > 0);
assert.equal(search({ q: "" }).total, 0);
console.log({ counts, buildMs: built, snapshot: leech.snapshotSha256 });

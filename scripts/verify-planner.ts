// Run after planner:ingest. Check real source joins separately from network-free unit tests.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import lock from "./planner-sources.lock.json";
import { skills, supports, gemRequirements, type Skill } from "../src/lib/build-catalogue";
import type { joinEffects } from "../src/server/game-data/planner-effects";
const content = await Bun.file("data/planner/" + lock.patch + "/snapshot.json").text();
assert.equal(createHash("sha256").update(content).digest("hex"), lock.snapshotSha256);
const { gems, effects } = JSON.parse(content) as ReturnType<typeof joinEffects>;
const byId = new Map(effects.map((e) => [e.id, e]));
for (const g of gems) {
  assert(g.grantedEffectId && byId.has(g.grantedEffectId), g.gameId);
  assert(g.ranks.length && g.ranks.every((r) => r.level !== null), g.gameId);
}
function example(name: string) {
  const gem = gems.find((g) => g.name === name);
  assert(gem?.grantedEffectId, name);
  const effect = byId.get(gem.grantedEffectId);
  assert(effect, name);
  return { gem, effect };
}
for (const name of Object.keys(skills) as Skill[]) {
  const { gem, effect } = example(name);
  const skill = skills[name];
  assert.equal(gem.gameId, skill.id);
  assert.equal(gem.ranks[0].rank, skill.first);
  assert.equal(gem.ranks.at(-1)?.rank, 20);
  for (const { rank, level, reviewedAttributes } of gem.ranks) {
    const req = gemRequirements(name, rank)!;
    assert.deepEqual(
      [level, reviewedAttributes?.dex, reviewedAttributes?.int],
      [req.level, req.dex, req.int],
    );
  }
  if (skill.attack) assert(effect.weaponTypes?.includes(skill.requires));
  else assert(effect.skillTypes?.includes("Spell"));
}
assert.deepEqual(example("Glacial Cascade").effect.weaponTypes, ["Staff"]);
assert.deepEqual(example("Rolling Slam").effect.weaponTypes, ["One Hand Mace", "Two Hand Mace"]);
assert.equal(example("Spark").effect.levels[1].critChance, 9);
assert.equal(example("Cast on Critical").effect.levels[14].spiritReservationFlat, 100);
for (const name of Object.keys(supports) as (keyof typeof supports)[])
  assert.equal(example(name).gem.gameId, supports[name].id);
assert.deepEqual(example("Life Leech I").effect.requireSkillTypes, ["Attack", "Hit", "AND"]);
assert.deepEqual(example("Rapid Casting I").effect.excludeSkillTypes, [
  "Instant",
  "FixedCastTime",
  "NoAttackOrCastTime",
]);
console.log(
  "Verified all primary effects, rank coverage, catalogue and class examples",
  gems.length,
);

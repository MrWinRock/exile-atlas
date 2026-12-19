import { parseArgs } from "node:util";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import {
  evaluateCompatibility,
  compatibilityQuery,
} from "../src/server/game-data/planner-compatibility";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    class: { type: "string" },
    ascendancy: { type: "string" },
    lockClass: { type: "string" },
    lockAscendancy: { type: "string" },
    lockWeapon: { type: "string" },
    lockSkill: { type: "string" },
    effect: { type: "string" },
    triggerTarget: { type: "string" },
    instances: { type: "string" },
    freeInstances: { type: "string" },
    otherSupport: { type: "string", multiple: true },
    mode: { type: "string" },
    str: { type: "string" },
    dex: { type: "string" },
    int: { type: "string" },
    sockets: { type: "string" },
    spirit: { type: "string" },
    reserved: { type: "string" },
    passive: { type: "string", multiple: true },
    points: { type: "string" },
    ascendancyPoints: { type: "string" },
    leech: { type: "string" },
    lifeCostPerSecond: { type: "string" },
    lifeRecoveryPerSecond: { type: "string" },
    level: { type: "string" },
    weapon: { type: "string" },
    skill: { type: "string" },
    support: { type: "string", multiple: true },
    rank: { type: "string" },
  },
});
const parsed = compatibilityQuery.safeParse(values);
if (!parsed.success) {
  console.error(
    'Usage: bun run planner:check --class Monk --weapon "Wrapped Quarterstaff" --skill "Glacial Cascade" [--ascendancy Invoker] [--support "Life Leech I"] [--mode Wave] [--lockClass Monk --lockAscendancy Invoker --lockWeapon Quarterstaff --lockSkill "Glacial Cascade"] [--effect ID] [--triggerTarget ID] [--otherSupport NAME] [--instances N --freeInstances N] [--level 50] [--rank 1] [--str 20 --dex 41 --int 41] [--sockets 2] [--spirit 120 --reserved 20] [--passive HASH --points N --ascendancyPoints N] [--leech physical|spell] [--lifeCostPerSecond N --lifeRecoveryPerSecond N]',
  );
  process.exitCode = 1;
} else {
  const search = await loadKnowledge();
  console.log(JSON.stringify(evaluateCompatibility(search, parsed.data)));
}

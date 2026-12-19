import { parseArgs } from "node:util";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import { getRedis } from "../src/server/cache";
import {
  discover,
  discoveryQuery,
  discoveryPolicy,
} from "../src/server/game-data/planner-discovery";
const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    class: { type: "string" },
    ascendancy: { type: "string" },
    goal: { type: "string" },
    weapon: { type: "string" },
    skill: { type: "string" },
    lockWeapon: { type: "string" },
    lockClass: { type: "string" },
    lockAscendancy: { type: "string" },
    lockSkill: { type: "string" },
    level: { type: "string" },
    str: { type: "string" },
    int: { type: "string" },
    dex: { type: "string" },
    utilitySockets: { type: "string" },
    sockets: { type: "string" },
    rank: { type: "string" },
    leech: { type: "string" },
    lifeCostPerSecond: { type: "string" },
    lifeRecoveryPerSecond: { type: "string" },
    points: { type: "string" },
    ascendancyPoints: { type: "string" },
    spirit: { type: "string" },
    reserved: { type: "string" },
    passive: { type: "string", multiple: true },
    otherSupport: { type: "string", multiple: true },
  },
});
const parsed = discoveryQuery.safeParse(values);
if (!parsed.success) {
  console.error(
    'Usage: bun run planner:discover --class Monk --ascendancy Invoker --goal "cold melee" [--weapon Quarterstaff] [--level 65 --str 50 --dex 100 --int 100 --sockets 2 --utilitySockets 1 --points 10 --ascendancyPoints 4 --spirit 100 --reserved 0]',
  );
  process.exitCode = 1;
} else {
  try {
    const result = await discover(
      await loadKnowledge(),
      parsed.data,
      discoveryPolicy(new Request("http://127.0.0.1/planner-discovery")),
    );
    console.log(JSON.stringify(result, null, 2));
  } finally {
    getRedis()?.disconnect();
  }
}

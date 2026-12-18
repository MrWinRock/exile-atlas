// Run manually with local Qwen3 only. Never calls the hosted provider.
import { isDeepStrictEqual } from "node:util";
import { interpretOllama } from "../src/server/ollama";
import { emptyIntent, localIntent, type Intent } from "../src/lib/build-intent";

const cases: [string, Partial<Intent>][] = [
  [
    "I want a hybrid with Bonestorm and a dagger",
    { focus: "Hybrid", preference: "Dagger", skill: "Bonestorm" },
  ],
  ["Keep my dagger but use fewer buttons", { preference: "Dagger", simple: true }],
  ["Try Spark on a wand", { skill: "Spark", preference: "Wand" }],
  ["Switch to throwing knives", { skill: "Ethereal Knives" }],
  ["I want more critical hits and life leech", { focus: "Crit and recovery" }],
  ["Let me play up close with a dagger", { focus: "Dagger combat", preference: "Dagger" }],
  ["Blade Vortex please", { skill: "Blade Vortex" }],
  ["Give me a more complex rotation", { simple: false }],
  ["Use a bow instead", { preference: "Bow" }],
  ["Try Lightning Spear", { skill: "Lightning Spear" }],
  ["Lightning Arrow with a bow", { skill: "Lightning Arrow", preference: "Bow" }],
  ["No daggers, I want a wand", { preference: "Wand" }],
  ["I like mixing attacks with spells", { focus: "Hybrid" }],
  ["What about a minion build?", {}],
  ["Can I play with fewer key presses?", { simple: true }],
  ["I want a wand for Bonestorm", { preference: "Wand", skill: "Bonestorm" }],
  ["Please avoid Spark", {}],
  ["I want to fight in melee range", { focus: "Dagger combat" }],
  ["I want a shield and a mace", {}],
  ["I want to alternate spellcasting and weapon strikes", { focus: "Hybrid" }],
];
const times: number[] = [];
let suppressedWeapons = 0,
  local = 0,
  model = 0,
  input = 0,
  output = 0;
for (const [prompt, expected] of cases) {
  const answer = { ...emptyIntent, ...expected };
  const start = performance.now();
  if (isDeepStrictEqual(localIntent(prompt), answer)) local++;
  const result = await interpretOllama(prompt, new AbortController().signal);
  times.push(Math.round(performance.now() - start));
  if (result.suppressedWeapon) suppressedWeapons++;
  input += result.inputTokens;
  output += result.outputTokens;
  if (isDeepStrictEqual(result.intent, answer)) model++;
  else console.log("Mismatch", prompt, JSON.stringify(result.intent));
}
const sorted = [...times].sort((a, b) => a - b);
console.log(
  JSON.stringify({
    count: cases.length,
    local,
    model,
    suppressedWeapons,
    input,
    output,
    times,
    medianMs:
      (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2,
  }),
);

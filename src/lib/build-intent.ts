import { z } from "zod";
import type { Goals } from "./build-ideas";
import { skills } from "./build-catalogue";

export const requestSchema = z.strictObject({ prompt: z.string().trim().min(1).max(500) });
export const intentSchema = z.strictObject({
  focus: z.enum(["Hybrid", "Dagger combat", "Crit and recovery"]).nullable(),
  preference: z.enum(["Dagger", "Wand"]).nullable(),
  skill: z.enum([...(Object.keys(skills) as (keyof typeof skills)[])]).nullable(),
  simple: z.boolean().nullable(),
});
export type Intent = z.infer<typeof intentSchema>;
export const emptyIntent: Intent = { focus: null, preference: null, skill: null, simple: null };

export function localIntent(prompt: string): Intent {
  const text = prompt
    .toLowerCase()
    .replace(
      /\b(?:avoid|without|no|not|never|don.t want)\s+(?:a\s+|the\s+)?(?:blade vortex|ethereal knives|\w+)/g,
      " ",
    );
  const intent = { ...emptyIntent };
  const dagger = /\bdaggers?\b/.test(text),
    wand = /\bwands?\b/.test(text);
  if (dagger !== wand) intent.preference = dagger ? "Dagger" : "Wand";
  if (/\b(hybrid|mix|combine|both)\b/.test(text)) intent.focus = "Hybrid";
  else if (/\b(melee|attack[s]?|dagger combat)\b/.test(text)) intent.focus = "Dagger combat";
  else if (/\b(crit|critical|leech|recovery|sustain|caster|ranged)\b/.test(text))
    intent.focus = "Crit and recovery";
  const named = (Object.keys(skills) as (keyof typeof skills)[]).filter((name) =>
    text.includes(name.toLowerCase()),
  );
  if (named.length === 1) intent.skill = named[0];
  if (named.includes("Bonestorm") && named.includes("Blade Vortex")) intent.focus = "Hybrid";
  if (named.includes("Ethereal Knives") && named.includes("Blade Vortex"))
    intent.focus = "Dagger combat";
  if (/\b(fewer buttons|simple|simpler|one[ -]button|easy)\b/.test(text)) intent.simple = true;
  if (/\b(more buttons|complex|any complexity)\b/.test(text)) intent.simple = false;
  return intent;
}

// Text may express preferences. Only explicit user controls can remove constraints,
// set hard locks, change class or change the character's stats.
export function applyIntent(goals: Goals, intent: Intent): Goals {
  return {
    ...goals,
    focus: goals.compareAmazon ? goals.focus : (intent.focus ?? goals.focus),
    preference: goals.locked ? goals.preference : (intent.preference ?? goals.preference),
    preferredSkill: intent.skill ?? goals.preferredSkill,
    simple: intent.simple ?? goals.simple,
  };
}

export function describeIntent(goals: Goals, intent: Intent) {
  const changes: string[] = [];
  if (intent.focus) changes.push(goals.compareAmazon ? "Dagger comparison kept" : intent.focus);
  if (intent.preference)
    changes.push(goals.locked ? goals.preference + " lock kept" : intent.preference + " preferred");
  if (intent.skill) changes.push(intent.skill + " preferred");
  if (intent.simple !== null)
    changes.push(intent.simple ? "Fewer active skills" : "Any number of skills");
  return changes.length
    ? changes.join(" · ")
    : "No supported preference found. Try a weapon, skill, or playstyle.";
}

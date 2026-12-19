import { z } from "zod";
import type { Check } from "./planner-budgets";
import type { EffectEvidence, indexMechanics } from "./planner-search";

const term = z.string().trim().min(1).max(160);
const count = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative());
export const buildFields = {
  lockClass: term.optional(),
  lockAscendancy: term.optional(),
  lockWeapon: term.optional(),
  lockSkill: term.optional(),
  otherSupport: z.array(term).max(128).default([]),
  effect: term.optional(),
  triggerTarget: term.optional(),
  instances: count.pipe(z.number().positive()).optional(),
  freeInstances: count.optional(),
};

export function checkLock(
  check: Check,
  kind: string,
  lock: string | undefined,
  values: (string | undefined)[],
) {
  if (!lock) return;
  const choices = values.filter((v): v is string => !!v);
  const match = choices.some((v) => v.toLowerCase() === lock.toLowerCase());
  check(
    kind + "Lock",
    choices.length ? match : null,
    `Locked to ${lock}, selected ${choices[0] ?? "unresolved"}`,
  );
}

export function exactGem(
  search: ReturnType<typeof indexMechanics>,
  role: "skill" | "support",
  term: string,
) {
  const filters = { kind: "gem" as const, role, limit: 2 };
  const exact = search({ ...filters, id: term });
  const page = exact.total ? exact : search({ ...filters, name: term });
  return page.total === 1 ? page.results[0] : undefined;
}

type Link = { id: string; facts: Record<string, unknown> };
type Attribute = "str" | "dex" | "int";
export function checkCapacity(
  check: Check,
  links: (Link | undefined)[],
  character: Partial<Record<Attribute, number>>,
) {
  const totals = { str: 0, dex: 0, int: 0 };
  const lineage = new Set<string>();
  for (const link of links) {
    if (!link) {
      check("capacity", null, "Unresolved support in the build");
      continue;
    }
    const { attribute, effects } = link.facts as {
      attribute?: Attribute;
      effects: EffectEvidence[];
    };
    if (!attribute) check("capacity", null, "No verified support attribute", link.id);
    else totals[attribute] += 5;
    if (effects[0]?.isLineage) {
      if (lineage.has(link.id))
        check("lineage", false, "Lineage support already used in another socket", link.id);
      lineage.add(link.id);
    }
  }
  for (const key of ["str", "dex", "int"] as const) {
    const required = totals[key],
      available = character[key];
    if (required)
      check(
        "capacity",
        available === undefined ? null : available >= required,
        `Socketed supports need ${required} ${key.toUpperCase()}, ${available ?? "unknown"} available`,
      );
  }
  return totals;
}

export function reservationCount(
  check: Check,
  types: string[],
  instances?: number,
  freeInstances = 0,
) {
  const multiple = types.includes("MultipleReservation");
  if (!multiple && ((instances !== undefined && instances !== 1) || freeInstances > 0)) {
    check("instances", false, "Selected skill does not support multiple reservations");
    return;
  }
  if (multiple && instances === undefined) {
    check("instances", null, "Provide the number of active instances");
    return;
  }
  if (freeInstances && !types.includes("Minion")) {
    check("instances", false, "Only verified free minion instances can be deducted");
    return;
  }
  const total = instances ?? 1;
  if (freeInstances > total) {
    check("instances", false, "Free instances exceed active count");
    return;
  }
  if (multiple) check("instances", true, `${total} active, ${freeInstances} free`);
  return total - freeInstances;
}

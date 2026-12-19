import { z } from "zod";

const amount = z
  .union([z.number(), z.string().trim().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative())
  .optional();
export const budgetFields = {
  str: amount,
  dex: amount,
  int: amount,
  spirit: amount,
  reserved: amount,
  sockets: amount,
};

type Budget = Partial<Record<keyof typeof budgetFields, number>>;
type Attributes = Pick<Budget, "str" | "dex" | "int">;
type Support = { id: string; family?: string } | undefined;
type Check = (rule: string, pass: boolean | null, reason: string, id?: string) => void;

export function checkAttributes(
  check: Check,
  rule: string,
  character: Attributes,
  required?: Attributes | null,
) {
  if (!required) {
    check(rule, null, "Attribute requirements unavailable");
    return;
  }
  for (const key of ["str", "dex", "int"] as const) {
    const need = required[key];
    if (!need) continue;
    const have = character[key];
    check(
      rule,
      have === undefined ? null : have >= need,
      `Requires ${need} ${key.toUpperCase()}, ${have ?? "unknown"} available`,
    );
  }
}

export function checkLinks(check: Check, supports: Support[], sockets?: number) {
  if (!supports.length) return;
  check(
    "sockets",
    sockets === undefined ? null : sockets >= supports.length,
    `${supports.length} support sockets needed, ${sockets ?? "unknown"} free`,
  );
  const ids = new Set<string>();
  const families = new Set<string>();
  for (const support of supports) {
    if (!support) continue;
    const { id, family } = support;
    if (ids.has(id)) check("family", false, "Duplicate support on one skill", id);
    else if (supports.length > 1) {
      check(
        "family",
        family ? !families.has(family) : null,
        !family
          ? "Support family unavailable"
          : families.has(family)
            ? "Repeated support family " + family
            : "Support family " + family,
        id,
      );
    }
    ids.add(id);
    if (family) families.add(family);
  }
}

export function checkReservation(
  check: Check,
  { spirit, reserved }: Budget,
  flat: unknown,
  hasReservation: boolean,
  linked: boolean,
) {
  if (spirit !== undefined && reserved !== undefined && reserved > spirit) {
    check("spirit", false, "Existing reservations exceed total Spirit");
    return;
  }
  if (flat == null && !hasReservation) return;
  if (typeof flat !== "number" || !Number.isSafeInteger(flat) || flat < 0) {
    check("spirit", null, "Flat Spirit reservation unavailable");
    return;
  }
  if (linked) {
    check("spirit", null, `Base reservation ${flat} Spirit, linked modifiers unverified`);
    return;
  }
  if (spirit === undefined || reserved === undefined) {
    check("spirit", null, `Provide total and already reserved Spirit to check ${flat} Spirit`);
    return;
  }
  const remaining = spirit - reserved - flat;
  check(
    "spirit",
    remaining >= 0,
    `Base reservation ${flat} Spirit, ${remaining < 0 ? -remaining + " short" : remaining + " remaining"}`,
  );
  return remaining;
}

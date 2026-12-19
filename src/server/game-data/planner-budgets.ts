import { z } from "zod";

const amount = z
  .union([z.number(), z.string().trim().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative())
  .optional();
export const budgetFields = {
  points: amount,
  ascendancyPoints: amount,
  lifeCostPerSecond: amount,
  lifeRecoveryPerSecond: amount,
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
export type Check = (rule: string, pass: boolean | null, reason: string, id?: string) => void;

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

export function checkLinks(check: Check, supports: Support[], sockets?: number, targetSlots = 0) {
  const required = supports.length + targetSlots;
  if (!required) return;
  check(
    "sockets",
    sockets === undefined ? null : sockets >= required,
    `${required} sockets needed, ${sockets ?? "unknown"} free`,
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
  unresolved: boolean,
) {
  if (spirit !== undefined && reserved !== undefined && reserved > spirit) {
    check("spirit", false, "Existing reservations exceed total Spirit");
    return;
  }
  if (flat == null && !hasReservation) return;
  if (unresolved) {
    check("spirit", null, "Resolve support links and reservation count before checking Spirit");
    return;
  }
  if (typeof flat !== "number" || !Number.isSafeInteger(flat) || flat < 0) {
    check("spirit", null, "Flat Spirit reservation unavailable");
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
    `Reservation ${flat} Spirit, ${remaining < 0 ? -remaining + " short" : remaining + " remaining"}`,
  );
  return remaining;
}

export type Reservation = { spiritReservationFlat?: number; reservationMultiplier?: number };

// CalcDefence floors the combined multiplier to four places, then rounds
// once after applying it to the base and all flat extras. One instance only.
export function linkedSpirit(base: Reservation, links: Reservation[]) {
  const flat =
    (base.spiritReservationFlat ?? 0) +
    links.reduce((sum, r) => sum + (r.spiritReservationFlat ?? 0), 0);
  const factors = [base, ...links].map((r) => 100 + (r.reservationMultiplier ?? 0));
  const product = factors.reduce((n, f) => n * f, 1);
  const multiplier = Math.floor((product * 10000) / 100 ** factors.length);
  return Math.round((flat * multiplier) / 10000);
}

export function checkLifeBalance(check: Check, cost?: number, recovery?: number) {
  if (cost === undefined && recovery === undefined) return;
  if (cost === undefined || recovery === undefined) {
    check("lifeBalance", null, "Provide both total life spent and effective recovery per second");
    return;
  }
  const net = recovery - cost;
  check("lifeBalance", net >= 0, `Supplied rates give ${net} net Life/s before incoming damage`);
  return net;
}

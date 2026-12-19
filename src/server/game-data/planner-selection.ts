import { z } from "zod";

const choice = z.strictObject({
  option: z.number().int().min(0).max(7),
  link: z.number().int().min(0).max(2),
});
export const proposals = z.strictObject({ picks: z.array(choice).min(1).max(3) });
type PickRef = z.output<typeof choice>;
type Usage = { model: string; inputTokens: number; outputTokens: number };
type Reason =
  | "empty"
  | "disabled"
  | "budget"
  | "quota-unavailable"
  | "unavailable"
  | "invalid-output"
  | "timeout"
  | "cancelled"
  | "context-limit";
export type Permit = "allowed" | "budget" | "disabled" | "quota-unavailable";
export type SelectionPolicy<T> = {
  reserve: () => Promise<Permit>;
  generate: (
    context: T,
    signal: AbortSignal,
    retry: boolean,
  ) => Promise<{ output: unknown; usage: Usage }>;
  signal?: AbortSignal;
};
type Context = { options: { links: { status: string }[] }[] };

// The model only references the checked, request-local pool. Global schema
// limits alone cannot tell whether this particular option has a third link.
export function validatePicks(context: Context, output: unknown) {
  const parsed = proposals.safeParse(output);
  if (!parsed.success) return;
  const used = new Set<number>();
  for (const { option, link } of parsed.data.picks) {
    const row = context.options[option]?.links[link];
    if (!row || !["compatible", "unknown"].includes(row.status) || used.has(option)) return;
    used.add(option);
  }
  return parsed.data.picks;
}

function fallbackPicks(context: Context) {
  const picks: PickRef[] = [];
  for (const status of ["compatible", "unknown"]) {
    for (const [option, row] of context.options.entries()) {
      if (picks.length >= 3) return picks;
      if (picks.some((p) => p.option === option)) continue;
      const link = row.links.findIndex((l) => l.status === status);
      if (link >= 0) picks.push({ option, link });
    }
  }
  return picks;
}

async function bounded<T>(task: Promise<T>, signal: AbortSignal) {
  signal.throwIfAborted();
  let stop: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    return await Promise.race([task, cancelled]);
  } finally {
    signal.removeEventListener("abort", stop!);
  }
}

export async function selectBuilds<T extends Context>(context: T, policy: SelectionPolicy<T>) {
  let attempts = 0;
  const usage: Usage[] = [];
  function fallback(reason: Reason) {
    const picks = reason === "cancelled" ? [] : fallbackPicks(context);
    return {
      source: picks.length ? ("fallback" as const) : ("none" as const),
      reason,
      attempts,
      usage,
      picks,
    };
  }
  if (!context.options.length) return fallback("empty");
  if (Buffer.byteLength(JSON.stringify(context), "utf8") > 16384) return fallback("context-limit");
  const deadline = AbortSignal.timeout(60000);
  const signal = policy.signal ? AbortSignal.any([policy.signal, deadline]) : deadline;
  const stopped = () => fallback(policy.signal?.aborted ? "cancelled" : "timeout");
  while (attempts < 2) {
    if (signal.aborted) return stopped();
    try {
      const permit = await bounded(
        policy.reserve(),
        AbortSignal.any([signal, AbortSignal.timeout(5500)]),
      );
      if (signal.aborted) return stopped();
      if (permit !== "allowed") return fallback(permit);
    } catch {
      return signal.aborted ? stopped() : fallback("quota-unavailable");
    }
    attempts++;
    try {
      const reply = await bounded(policy.generate(context, signal, attempts > 1), signal);
      if (signal.aborted) return stopped();
      usage.push(reply.usage);
      const picks = validatePicks(context, reply.output);
      if (picks) return { source: "ollama" as const, reason: undefined, attempts, usage, picks };
    } catch (error) {
      if (signal.aborted) return stopped();
      // A malformed or truncated reply gets one fresh, quota-counted attempt.
      // Never retry transport failures, HTTP errors or user cancellations.
      if (!(error instanceof SyntaxError || error instanceof z.ZodError))
        return fallback("unavailable");
    }
  }
  return fallback("invalid-output");
}

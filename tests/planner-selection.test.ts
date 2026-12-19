import { expect, test } from "bun:test";
import {
  selectBuilds,
  validatePicks,
  type SelectionPolicy,
} from "../src/server/game-data/planner-selection";
import { boundedJson } from "../src/server/bounded-json";

const pool = {
  options: [
    { links: [{ status: "unknown" }, { status: "compatible" }] },
    { links: [{ status: "incompatible" }] },
    { links: [{ status: "unknown" }] },
  ],
};
const good = { option: 0, link: 1 };
const usage = { model: "fixture", inputTokens: 10, outputTokens: 5 };
const valid = { output: { picks: [good] }, usage };
const invalid = { output: { picks: [{ option: 7, link: 0 }] }, usage };
const policy: SelectionPolicy<typeof pool> = {
  reserve: async () => "allowed",
  generate: async () => valid,
};

test("selection is atomic and limited to distinct checked links in this pool", () => {
  expect(validatePicks(pool, valid.output)).toEqual([good]);
  for (const bad of [
    { ...good, option: 7 },
    { option: 0, link: 2 },
    { option: 1, link: 0 },
    good,
    { ...good, skill: "Metadata/Fake" },
  ]) {
    expect(validatePicks(pool, { picks: [good, bad] })).toBeUndefined();
  }
});
test("retry must reserve again before dispatch and returns both reported token counts", async () => {
  const order: string[] = [];
  const selected = await selectBuilds(pool, {
    reserve: async () => {
      order.push("reserve");
      return "allowed";
    },
    generate: async (_, signal, retry) => {
      expect(signal.aborted).toBe(false);
      order.push("call");
      return retry ? valid : invalid;
    },
  });
  expect(order).toEqual(["reserve", "call", "reserve", "call"]);
  expect(selected.source).toBe("ollama");
  expect(selected.attempts).toBe(2);
  expect(selected.usage).toEqual([usage, usage]);
});
test("invalid output twice falls back without forwarding provider fields", async () => {
  const result = await selectBuilds(pool, {
    ...policy,
    generate: async () => ({ output: { secret: "private", picks: [good] }, usage }),
  });
  expect(result.reason).toBe("invalid-output");
  expect(result.source).toBe("fallback");
  expect(result.attempts).toBe(2);
  expect(result.picks).toEqual([good, { option: 2, link: 0 }]);
  expect(JSON.stringify(result)).not.toContain("private");
});
test("quota denial after one bad reply prevents the second call", async () => {
  let reservations = 0;
  const result = await selectBuilds(pool, {
    reserve: async () => (++reservations === 1 ? "allowed" : "budget"),
    generate: async () => invalid,
  });
  expect(result.reason).toBe("budget");
  expect(result.attempts).toBe(1);
});
test("empty or oversized evidence never spends quota", async () => {
  let calls = 0;
  const reserve = async () => {
    calls++;
    return "allowed" as const;
  };
  expect((await selectBuilds({ options: [] }, { ...policy, reserve })).source).toBe("none");
  const large = { ...pool, goal: "界".repeat(6000) };
  expect((await selectBuilds(large, { ...policy, reserve })).reason).toBe("context-limit");
  expect(calls).toBe(0);
});
test("disabled, missing and failing quota services cannot dispatch", async () => {
  for (const reason of ["disabled", "budget", "quota-unavailable"] as const) {
    const result = await selectBuilds(pool, { ...policy, reserve: async () => reason });
    expect(result.attempts).toBe(0);
    expect(result.reason).toBe(reason);
  }
  expect(
    (
      await selectBuilds(pool, {
        ...policy,
        reserve: async () => {
          throw Error("private");
        },
      })
    ).reason,
  ).toBe("quota-unavailable");
});
test("transport failure falls back once without revealing raw errors", async () => {
  const result = await selectBuilds(pool, {
    ...policy,
    generate: async () => {
      throw Error("private");
    },
  });
  expect(result.attempts).toBe(1);
  expect(result.reason).toBe("unavailable");
  expect(JSON.stringify(result)).not.toContain("private");
});
test("aborting during generation stops work even if provider ignores the signal", async () => {
  const controller = new AbortController();
  const result = await selectBuilds(pool, {
    ...policy,
    signal: controller.signal,
    generate: async () => {
      queueMicrotask(() => controller.abort());
      return new Promise<never>(() => {});
    },
  });
  expect(result.reason).toBe("cancelled");
  expect(result.picks).toEqual([]);
  expect(result.attempts).toBe(1);
});
test("stream limit counts actual UTF-8 bytes", async () => {
  expect(await boundedJson(new Response('"界"'), 5)).toBe("界");
  await expect(
    boundedJson(new Response('"界"', { headers: { "content-length": "1" } }), 4),
  ).rejects.toThrow("large");
});

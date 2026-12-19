// Manual integration check. Use a disposable local Redis instance.
import { selectBuilds } from "../src/server/game-data/planner-selection";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { reserveCall } from "../src/server/build-intent";
import { connectedRedis, fingerprint } from "../src/server/cache";

assert.match(
  process.env.REDIS_URL ?? "",
  /^redis:\/\/127\.0\.0\.1:\d+\/15$/,
  "Use an isolated loopback Redis DB 15",
);
const redis = await connectedRedis();
assert(redis);
const day = randomInt(100000, 10000000);
const start = day * 86400000;
const dayKey = "build-ai:day:" + day;
const ip = "192.0.2.1";
const visitorKey = "build-ai:visitor:" + fingerprint(ip) + ":" + start / 60000;
function call(address: string, time = start) {
  return reserveCall(
    new Request("http://localhost/", { headers: { "x-real-ip": address } }),
    7,
    time,
  );
}
async function burst(run: (i: number) => Promise<boolean>) {
  return (await Promise.all(Array.from({ length: 16 }, (_, i) => run(i)))).filter(Boolean).length;
}
try {
  process.env.TRUST_PROXY = "true";
  assert.equal(await burst(() => call(ip)), 4);
  assert.equal(await redis.get(visitorKey), "4");
  assert.equal(await redis.get(dayKey), "4");
  assert(await call("192.0.2.2"));
  assert(await call(ip, start + 60000));
  assert.equal(await burst((i) => call("192.0.2." + (i + 10), start + 60000)), 1);
  assert.equal(await redis.get(dayKey), "7");
  assert.equal(await call(ip, start + 120000), false);
  assert.equal(
    await redis.exists("build-ai:visitor:" + fingerprint(ip) + ":" + (start / 60000 + 2)),
    0,
  );
  const visitorTTL = await redis.ttl(visitorKey),
    dailyTTL = await redis.ttl(dayKey);
  assert(visitorTTL > 0 && visitorTTL <= 120);
  assert(dailyTTL > 0 && dailyTTL <= 172800);
  process.env.TRUST_PROXY = "false";
  assert.equal(await burst((i) => call("192.0.2." + (i + 10), start + 86400000)), 4);
  assert.equal(await redis.get("build-ai:day:" + (day + 1)), "4");
  // Retries compete with intent calls for the same atomic daily counter.
  const retryDay = day + 2;
  const time = retryDay * 86400000;
  const request = new Request("http://localhost/");
  const select = () =>
    selectBuilds(
      { options: [{ links: [{ status: "compatible" }] }] },
      {
        reserve: async () => ((await reserveCall(request, 3, time)) ? "allowed" : "budget"),
        generate: async () => ({
          output: { picks: [{ option: 0, link: 2 }] },
          usage: { model: "fixture", inputTokens: 5, outputTokens: 3 },
        }),
      },
    );
  const retry = await select();
  assert.equal(retry.reason, "invalid-output");
  assert.equal(retry.attempts, 2);
  const exhausted = await select();
  assert.equal(exhausted.attempts, 1);
  assert.equal(exhausted.reason, "budget");
  assert.equal(await reserveCall(request, 3, time), false);
  assert.equal(await redis.get("build-ai:day:" + retryDay), "3");
  console.log({ discoveryAttempts: 3, blockedRetry: true });
  console.log({ visitorTTL, dailyTTL, admitted: 7, nextDayShared: 4 });
} finally {
  redis.disconnect();
}

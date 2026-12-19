import { expect, test } from "bun:test";
import { POST } from "../src/app/api/planner-discovery/route";
import { getConfig } from "../src/server/config";

const origin = new URL(getConfig().appUrl).origin;
const url = origin + "/api/planner-discovery";
test("discovery rejects requests before loading evidence or invoking a model", async () => {
  for (const [body, source, contentType, status] of [
    ["{}", "https://other.invalid", "application/json", 403],
    ["{}", origin, "text/plain", 415],
    ["{", origin, "application/json", 400],
    [
      '{"model":"other","class":"Monk","ascendancy":"Invoker","goal":"ice"}',
      origin,
      "application/json",
      400,
    ],
    [
      '{"class":"Monk","ascendancy":"Invoker","goal":"ice","level":true}',
      origin,
      "application/json",
      400,
    ],
    ["x".repeat(16385), origin, "application/json", 413],
  ] as const) {
    const response = await POST(
      new Request(url, {
        method: "POST",
        headers: { origin: source, "content-type": contentType },
        body,
      }),
    );
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
  }
});

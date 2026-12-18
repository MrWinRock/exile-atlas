import { expect, test } from "bun:test";
import { emptyIntent } from "../src/lib/build-intent";
import { interpretOllama } from "../src/server/ollama";

function reply(intent: unknown, reason = "stop") {
  return Response.json({
    done: true,
    done_reason: reason,
    message: { role: "assistant", content: JSON.stringify(intent) },
    prompt_eval_count: 45,
    eval_count: 12,
  });
}
test("Ollama uses loopback, passes the schema and propagates cancellation", async () => {
  const controller = new AbortController();
  const result = await interpretOllama("Try a wand", controller.signal, async (url, init) => {
    expect(new URL(url).hostname).toBe("127.0.0.1");
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).has("authorization")).toBe(false);
    const body = JSON.parse(String(init.body));
    expect(body.format.additionalProperties).toBe(false);
    expect(body.messages.at(-1)).toEqual({ role: "user", content: "Try a wand" });
    controller.abort();
    expect(init.signal?.aborted).toBe(true);
    return reply({ ...emptyIntent, preference: "Wand" });
  });
  expect(result.intent.preference).toBe("Wand");
});
test("Ollama cannot substitute a dagger for a bow or negated weapon", async () => {
  for (const prompt of ["Use a bow", "No daggers"]) {
    const result = await interpretOllama(prompt, new AbortController().signal, async () =>
      reply({ ...emptyIntent, preference: "Dagger" }),
    );
    expect(result.intent).toEqual(emptyIntent);
  }
});
test("Ollama rejects unexpected fields, truncated replies and failures", async () => {
  for (const response of [
    reply({ ...emptyIntent, lock: true }),
    reply(emptyIntent, "length"),
    new Response(null, { status: 503 }),
  ]) {
    await expect(
      interpretOllama("test", new AbortController().signal, async () => response),
    ).rejects.toThrow();
  }
});

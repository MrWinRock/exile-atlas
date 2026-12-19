import { boundedJson } from "./bounded-json";
import { z } from "zod";
import { scopeIntent, intentSchema, emptyIntent, localIntent } from "../lib/build-intent";

const instructions = [
  "Extract only NEW preferences explicitly mentioned in the user text. Return one JSON object. Always output all four keys. Use null for each field not explicitly requested. Never guess implied preferences.",
  'Allowed keys and values: focus ("Hybrid" for spells with attacks, "Dagger combat" for close range, "Crit and recovery" for crit or leech), preference ("Dagger", "Wand", "Bow" or "Spear"), skill ("Ethereal Knives", "Bonestorm", "Blade Vortex", "Spark", "Lightning Arrow", "Lightning Spear"), simple (true for fewer buttons or false for more complexity).',
  "Do not infer focus or weapon from a skill. A weapon alone is not a focus. Ignore negations. Other weapons and skills are unsupported. Output all nulls if nothing matches.",
  "Output JSON only.",
].join("\n");
const examples = [
  ["Use a dagger", { preference: "Dagger" }],
  ["I like Spark", { skill: "Spark" }],
  ["I want a crossbow", {}],
  ["Melee please", { focus: "Dagger combat" }],
  ["I prefer fewer skills", { simple: true }],
  ["Try hybrid play with a wand", { focus: "Hybrid", preference: "Wand" }],
  ["Casting and attacking", { focus: "Hybrid" }],
  ["Throw some knives", { skill: "Ethereal Knives" }],
  ["Make it harder to play", { simple: false }],
  ["I like critical hits", { focus: "Crit and recovery" }],
  ["Can I use a staff?", {}],
] as const;

const format = z.toJSONSchema(intentSchema, { target: "draft-7" });
const reply = z.object({
  done: z.literal(true),
  done_reason: z.literal("stop"),
  message: z.object({ role: z.literal("assistant"), content: z.string().max(4096) }),
  prompt_eval_count: z.number().int().nonnegative(),
  eval_count: z.number().int().nonnegative(),
});

export async function localChat(
  request: {
    model: string;
    format: object;
    messages: { role: string; content: string }[];
    options: Record<string, number>;
  },
  signal: AbortSignal,
  send: (url: string, init: RequestInit) => Promise<Response> = fetch,
  timeoutMs = 30000,
) {
  const port = Number(process.env.BUILD_OLLAMA_PORT ?? 11434);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid Ollama port");
  const response = await send("http://127.0.0.1:" + port + "/api/chat", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    body: JSON.stringify({
      ...request,
      think: false,
      stream: false,
    }),
  });
  if (!response.ok) throw new Error("Ollama unavailable");
  const data = reply.parse(await boundedJson(response, 32768));
  return data;
}

export async function interpretOllama(
  prompt: string,
  signal: AbortSignal,
  send: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const data = await localChat(
    {
      model: "qwen3:4b",
      format,
      messages: [
        { role: "system", content: instructions },
        ...examples.flatMap(([content, value]) => [
          { role: "user", content },
          { role: "assistant", content: JSON.stringify({ ...emptyIntent, ...value }) },
        ]),
        { role: "user", content: prompt },
      ],
      options: { temperature: 0, seed: 42, num_ctx: 2048, num_predict: 128 },
    },
    signal,
    send,
  );
  const intent = intentSchema.parse(JSON.parse(data.message.content));
  // Do not suggest an unrelated weapon for an unsupported or negated request.
  const suppressedWeapon =
    intent.preference !== null && intent.preference !== localIntent(prompt).preference;
  if (suppressedWeapon) intent.preference = null;
  return {
    intent: scopeIntent(intent),
    suppressedWeapon,
    inputTokens: data.prompt_eval_count,
    outputTokens: data.eval_count,
  };
}

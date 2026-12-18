import { expect, test } from "bun:test";
import {
  applyIntent,
  emptyIntent,
  localIntent,
  requestSchema,
  intentSchema,
} from "../src/lib/build-intent";
import { compareIdeas, initialGoals } from "../src/lib/build-ideas";
import { interpretPrompt } from "../src/server/build-intent";
import { POST } from "../src/app/api/build-intent/route";

test("reviewed prompts and follow-ups preserve character and weapon locks", () => {
  const start = { ...initialGoals, locked: true, character: { level: 60, dex: 60, int: 110 } };
  const next = applyIntent(start, localIntent("I want a hybrid build with Bonestorm and a dagger"));
  expect(compareIdeas(next).ideas[0].name).toEqual("Bloodblade");
  const change = applyIntent(next, localIntent("fewer buttons and a wand"));
  expect(change).toMatchObject({
    simple: true,
    locked: true,
    preference: "Dagger",
    preferredSkill: "Bonestorm",
    character: start.character,
  });
  expect(compareIdeas(change).ideas.every((i) => i.weapon === "Crone Knife")).toBe(true);
  expect(
    compareIdeas(applyIntent(initialGoals, localIntent("Ethereal Knives"))).ideas[0].name,
  ).toBe("Vampire Assassin");
  expect(
    compareIdeas(applyIntent({ ...initialGoals, focus: "Hybrid" }, localIntent("simpler"))).ideas[0]
      .name,
  ).toBe("Bloodstorm");
  expect(localIntent("something surprising")).toEqual(emptyIntent);
  expect(localIntent("avoid daggers")).toEqual(emptyIntent);
  expect(applyIntent({ ...start, compareAmazon: true }, localIntent("hybrid")).focus).toBe(
    start.focus,
  );
});
test("reject invented skills, extra actions and excessive input", () => {
  expect(requestSchema.safeParse({ prompt: "x".repeat(501) }).success).toBe(false);
  for (const bad of [
    { ...emptyIntent, skill: "Meteor" },
    { ...emptyIntent, locked: false },
    { ...emptyIntent, passives: ["123"] },
    { focus: "Hybrid" },
  ])
    expect(intentSchema.safeParse(bad).success).toBe(false);
});
test("structured provider boundary only accepts complete preferences", async () => {
  const signal = new AbortController().signal;
  const answer = { ...emptyIntent, skill: "Spark" } as const;
  const send =
    (data: unknown, status = "completed") =>
    async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.openai.com/v1/responses");
      const body = JSON.parse(String(init.body));
      expect(body.input).toBe("spark");
      expect(body.store).toBe(false);
      expect(body.text.format.schema.additionalProperties).toBe(false);
      expect(body.text.format.schema.required).toHaveLength(4);
      return Response.json({
        status,
        output: [
          { type: "message", content: [{ type: "output_text", text: JSON.stringify(data) }] },
        ],
      });
    };
  expect(await interpretPrompt("spark", "mock", signal, send(answer))).toEqual(answer);
  await expect(
    interpretPrompt("spark", "mock", signal, send({ ...answer, skill: "made up" })),
  ).rejects.toThrow();
  await expect(
    interpretPrompt("spark", "mock", signal, send(answer, "incomplete")),
  ).rejects.toThrow();
  await expect(
    interpretPrompt("spark", "mock", signal, async () => new Response(null, { status: 429 })),
  ).rejects.toThrow();
});
test("planner endpoint rejects foreign origins, excess bytes and unlisted fields before provider use", async () => {
  const origin = new URL(process.env.APP_URL || "http://127.0.0.1:3000").origin;
  const post = (body: string, from = origin) =>
    POST(
      new Request(origin + "/api/build-intent", {
        method: "POST",
        headers: { origin: from, "content-type": "application/json" },
        body,
      }),
    );
  expect((await post("{}", "https://example.invalid")).status).toBe(403);
  expect((await post("x".repeat(4097))).status).toBe(413);
  expect((await post(JSON.stringify({ prompt: "hi", account: "extra" }))).status).toBe(400);
  expect((await post(JSON.stringify({ prompt: " " }))).status).toBe(400);
});

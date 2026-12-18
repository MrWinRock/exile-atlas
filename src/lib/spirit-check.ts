import { buildSchema, type Build } from "./build";
import { skills, type Requirements } from "./build-catalogue";

// Unmodified level 14 gem. See the pinned PoB gameId and PoE2DB level table in the plan.
export const castOnCritical = {
  id: "Metadata/Items/Gems/SkillGemCastOnCritical",
  level: 58,
  int: 103,
  reservation: 100,
  rank: 14,
} as const;
export type SpiritInput = { total?: number; reserved?: number };
export function checkSpirit(input: SpiritInput, character: Partial<Requirements>) {
  const { total, reserved } = input;
  const errors: string[] = [];
  const missing: string[] = [];
  const gem = castOnCritical;
  for (const [label, value, min] of [
    ["Character level", character.level, gem.level],
    ["Intelligence", character.int, gem.int],
    ["Total Spirit", total, 0],
    ["Already reserved", reserved, 0],
  ] as const) {
    if (value === undefined) missing.push(label);
    else if (
      !Number.isSafeInteger(value) ||
      value < 0 ||
      (label === "Character level" && value > 100)
    )
      errors.push("Invalid " + label.toLowerCase() + ".");
    else if (value < min)
      errors.push(label + " requires " + min + " (short by " + (min - value) + ").");
  }
  let remaining: number | undefined;
  if (
    total !== undefined &&
    reserved !== undefined &&
    Number.isSafeInteger(total) &&
    Number.isSafeInteger(reserved) &&
    total >= 0 &&
    reserved >= 0
  ) {
    if (reserved > total) errors.push("Already reserved exceeds total Spirit.");
    else {
      remaining = total - reserved - gem.reservation;
      if (remaining < 0)
        errors.push(
          "Short by " +
            -remaining +
            " Spirit. Free " +
            gem.reservation +
            " Spirit for Cast on Critical.",
        );
    }
  }
  return {
    status: errors.length ? "blocked" : missing.length ? "unknown" : "ready",
    errors,
    missing,
    remaining,
  } as const;
}

// Keep the trigger setup in notes because Build Planner has no verified nested trigger format.
export function triggerDraft(build: Build, input: SpiritInput, character: Partial<Requirements>) {
  const check = checkSpirit(input, character);
  if (check.status !== "ready") return;
  const gem = castOnCritical;
  const note =
    "Cast on Critical (gem level " +
    gem.rank +
    ") reserves " +
    gem.reservation +
    " Spirit. Socket Spark manually. Critical hits build energy, and the spell triggers at full energy. Verify trigger rate and costs in game.";
  return buildSchema.parse({
    ...build,
    name: build.name + " · Cast on Critical",
    description: [
      build.description,
      note,
      "Requires level " +
        gem.level +
        " and " +
        gem.int +
        " Int for the trigger. " +
        check.remaining +
        " Spirit left after other reservations.",
    ].join("\n\n"),
    skills: [
      ...(build.skills ?? []),
      { id: gem.id, additional_text: note },
      {
        id: skills.Spark.id,
        additional_text: "Level 1 Spark for Cast on Critical. Socket manually.",
      },
    ],
  });
}

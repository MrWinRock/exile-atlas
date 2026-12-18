import { expect, test } from "bun:test";
import {
  emptyPreview,
  explain,
  points,
  preview,
  readable,
  reference,
  revisionStatus,
  skills,
  type Skill,
} from "../src/lib/blood-mage";
import { passiveBudget } from "../src/lib/passive-plan";
const node = (name: string) => reference.nodes.find((n) => n.name === name)!;
test("18 reviewed records preserve separate small nodes and granted skills", () => {
  expect(reference.nodes).toHaveLength(18);
  expect(reference.nodes.filter((n) => n.name === "Life Leech")).toHaveLength(2);
  expect(reference.nodes.filter((n) => n.grantedSkill)).toHaveLength(4);
  expect(node("Sanguimancy").grantedSkill?.typeLine).toBe("Life Remnants");
  expect(readable(node("Blood Barbs").grantedSkill!.secDescrText!)).toContain("Physical");
  for (const n of reference.nodes) {
    for (const s of Object.keys(skills))
      expect(explain(n, s as Skill)).not.toContain("not reviewed");
    if (n.kind !== "start") expect(preview(emptyPreview, n.hash).shared).toContain(n.hash);
  }
});
test("free connector stays connected without charging either budget", () => {
  const first = preview(emptyPreview, "8415");
  expect(first.shared).toEqual(["8415"]);
  expect(passiveBudget(reference, first)).toMatchObject({ regular: 0, ascendancy: 0 });
  const siphon = preview(first, "23416");
  expect(points(siphon)).toBe(2);
  const tides = preview(siphon, "52703");
  expect(points(tides)).toBe(4);
  expect(preview(tides, "8415")).toEqual(emptyPreview);
});
test("scope and revision checks", () => {
  expect(explain(node("Vitality Siphon"), "Blade Vortex")).toContain("No spell leech");
  expect(explain(node("Sunder the Flesh"), "Spark")).toContain("9%");
  expect(explain(node("Sunder the Flesh"), "Bonestorm")).toContain("already");
  expect(revisionStatus("other")).toContain("historical");
  expect(revisionStatus()).toContain("unverified");
  expect(revisionStatus(reference.revision)).toContain("Matches");
});

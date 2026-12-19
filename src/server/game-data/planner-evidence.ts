import { z } from "zod";
import type { indexMechanics } from "./planner-search";

type Search = ReturnType<typeof indexMechanics>;
type Page = ReturnType<Search>;
type Hit = Page["results"][number];
type Source = Hit["source"];
type GroupKind = "ascendancy" | "passive" | "weapon" | "skill" | "support";
const term = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/[\p{L}\p{N}]/u);
export const evidenceQuery = z.strictObject({
  class: term,
  ascendancy: term.optional(),
  focus: term.optional(),
  weapon: term,
  skill: term,
  rank: z.coerce.number().int().min(1).max(20).optional(),
  support: z.array(term).max(3).default([]),
});
export const maxEvidenceBytes = 24576;
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");

function lookup(search: Search, kind: "skill" | "support" | "weapon", term: string) {
  const filters =
    kind === "weapon" ? { kind: "weapon" as const } : { kind: "gem" as const, role: kind };
  for (const match of ["id", "name", "tag", "text"] as const) {
    const page = search({ ...filters, [match === "text" ? "q" : match]: term, limit: 4 });
    if (page.total) return { page, match };
    // Never reinterpret a missing metadata ID as descriptive words.
    if (term.startsWith("Metadata/")) break;
  }
  return { page: null, match: "missing" as const };
}

type Candidate = {
  id: string;
  name: string;
  file: string;
  gaps: string[];
  ascendancyId?: string;
  details?: Record<string, unknown>;
  omitted?: boolean;
};
type Section = {
  kind: GroupKind;
  query: string;
  match: string;
  total: number;
  remaining: number;
  candidates: Candidate[];
};
type LinkedEffect = {
  id: string;
  source: Source;
  statSets: { index: number; label?: string; constantStats?: unknown }[];
  [key: string]: unknown;
};

// Keep evidence for every requested slot before spending the remaining budget
// on details. Never cut a support expression, a source ID or a JSON string.
export function buildEvidence(search: Search, input: z.input<typeof evidenceQuery>) {
  const request = evidenceQuery.parse(input);
  const tree = { class: request.class, ascendancy: request.ascendancy };
  const branches = search({ ...tree, kind: "ascendancy", limit: 4 });
  const sources = new Map<string, Source>();
  const pending: { slot: Candidate; facts: Record<string, unknown> }[][] = [];
  const sections: Section[] = [];
  function remember(source: Source) {
    sources.set(source.file, source);
    return source.file;
  }
  function add(kind: GroupKind, query: string, page: Page | null, match: string) {
    const rows = page?.results ?? [];
    const total = page?.total ?? 0;
    const section: Section = {
      kind,
      query,
      match: total ? match : "missing",
      total,
      remaining: total - rows.length,
      candidates: [],
    };
    sections.push(section);
    const details = [];
    for (const hit of rows) {
      const slot: Candidate = {
        id: hit.id,
        name: hit.name,
        file: remember(hit.source),
        gaps: [...hit.gaps],
        ascendancyId: hit.ascendancyId,
        omitted: true,
      };
      section.candidates.push(slot);
      let facts = hit.facts;
      if (kind === "skill" || kind === "support") {
        const ranks = facts.ranks as { rank: number }[];
        const requested = kind === "skill" ? request.rank : undefined;
        const selected =
          requested === undefined ? ranks[0] : ranks.find((r) => r.rank === requested);
        if (!selected) slot.gaps.push("Rank unavailable");
        const effects = (facts.effects as LinkedEffect[]).map(
          ({ source, statSets, ...effect }) => ({
            ...effect,
            file: remember(source),
            statSets: statSets.map(({ index, label, constantStats }) => ({
              index,
              label,
              constantStats,
            })),
          }),
        );
        facts = {
          tags: hit.tags,
          primary: facts.primary,
          family: facts.family,
          additionalEffects: facts.additionalEffects,
          firstRank: ranks[0]?.rank,
          lastRank: ranks.at(-1)?.rank,
          selectedRank: selected ?? null,
          effects,
        };
      }
      details.push({ slot, facts });
    }
    pending.push(details);
  }
  add(
    "ascendancy",
    request.ascendancy ?? request.class,
    branches,
    request.ascendancy ? "ascendancy" : "class",
  );
  for (const [kind, term] of [
    ["weapon", request.weapon],
    ["skill", request.skill],
    ...request.support.map((s) => ["support", s] as const),
  ] as const) {
    const { page, match } = lookup(search, kind, term);
    add(kind, term, page, match);
  }
  // Focus is optional. Prefer notables to a sample of unrelated travel nodes.
  const passives = branches.total
    ? search({
        ...tree,
        kind: "passive",
        q: request.focus,
        tag: request.focus ? undefined : "notable",
        limit: 6,
      })
    : null;
  add("passive", request.focus ?? "notable", passives, request.focus ? "text" : "tag");
  const result = {
    schema: 1,
    patch: branches.patch,
    snapshotSha256: branches.snapshotSha256,
    compatibility: "unevaluated" as const,
    request,
    sources: [...sources.values()],
    sections,
  };
  let size = bytes(result);
  if (size > maxEvidenceBytes) throw new Error("Evidence references exceed budget");
  for (let i = 0; i < Math.max(...pending.map((rows) => rows.length)); i++) {
    for (const rows of pending) {
      const row = rows[i];
      if (!row) continue;
      const { slot, facts } = row;
      const delta = bytes({ details: facts }) - bytes({ omitted: true });
      if (size + delta > maxEvidenceBytes) continue;
      size += delta;
      delete slot.omitted;
      slot.details = facts;
    }
  }
  return result;
}

"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client";
import type { Tree } from "@/lib/tree";
import {
  emptyPreview,
  explain,
  points,
  preview,
  readable,
  reference,
  revisionStatus,
  skills,
  source,
  type Skill,
} from "@/lib/blood-mage";
import { Button, Badge } from "./ui";
import { BuildIdeas } from "./build-ideas";
import { SkillCheck } from "./skill-check";

const rows = reference.nodes
  .map((node) => {
    const path = preview(emptyPreview, node.hash);
    return { node, path, cost: points(path) };
  })
  .sort((a, b) => a.path.shared.length - b.path.shared.length);
const names = (ids: string[]) =>
  ids.map((id) => reference.nodes.find((n) => n.hash === id)?.name).join(" → ");

export function BloodMageReader() {
  const [skill, setSkill] = useState<Skill>("Blade Vortex");
  const [plan, setPlan] = useState(emptyPreview);
  const { data, isFetching } = useQuery({
    queryKey: ["tree"],
    queryFn: () => api<Tree>("tree"),
    retry: false,
    staleTime: 86400000,
  });
  return (
    <>
      <BuildIdeas
        inspect={(next, mainSkill) => {
          setSkill(mainSkill);
          setPlan(next);
          document.getElementById("allocation-preview")?.scrollIntoView({ block: "center" });
        }}
      />
      <section className="panel mb-5 p-5" aria-label="Blood Mage reference">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="eyebrow">Witch / Ascendancy preview</div>
            <h2 className="text-2xl">Blood Mage</h2>
          </div>
          <label className="flex items-center gap-3">
            Skill
            <select
              aria-label="Preview skill"
              value={skill}
              onChange={(e) => setSkill(e.target.value as Skill)}
            >
              {Object.keys(skills).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="my-3 max-w-3xl">
          Spend life alongside mana and recover it through remnants or leech. Spell hits can gain
          leech and base critical chance. Dagger attacks need their own recovery source.
        </p>
        <div className="flex flex-wrap gap-3 items-center">
          <a className="underline" href={source} target="_blank" rel="noreferrer">
            GGG 1.0.0 preview
          </a>
          <Badge>{isFetching ? "Checking tree…" : revisionStatus(data?.revision)}</Badge>
        </div>
        <SkillCheck skill={skill} />
        <div className="my-4 border-y border-[var(--line)] py-3">
          <div className="flex items-center justify-between">
            <strong id="allocation-preview" aria-live="polite">
              {points(plan)} paid points · {plan.shared.length} allocated
            </strong>
            <Button
              variant="ghost"
              disabled={!plan.shared.length}
              onClick={() => setPlan(emptyPreview)}
            >
              Reset preview
            </Button>
          </div>
          {plan.shared.length === 0 ? (
            <p>Select a path to preview its effects. Your saved build stays unchanged.</p>
          ) : (
            <ul className="space-y-1">
              {rows
                .filter(({ node }) => plan.shared.includes(node.hash))
                .map(({ node }) => (
                  <li key={node.hash}>
                    <strong className="text-[var(--accent)]">{node.name}</strong> ·{" "}
                    {explain(node, skill)}
                  </li>
                ))}
            </ul>
          )}
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map(({ node, path, cost }) => {
            const active = plan.shared.includes(node.hash);
            const next = preview(plan, node.hash);
            const delta = points(next) - points(plan);
            return (
              <article key={node.hash} className="rounded-lg border border-[var(--line)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{node.name}</strong>
                  <Badge tone={active ? "green" : "muted"}>
                    {active
                      ? "Allocated"
                      : node.kind === "start"
                        ? "Start"
                        : node.isFree
                          ? "Free"
                          : cost + " pt path"}
                  </Badge>
                </div>
                <p className="my-2">{explain(node, skill)}</p>
                {node.grantedSkill && (
                  <p className="mb-2">
                    <strong>{node.grantedSkill.typeLine}</strong> ·{" "}
                    {readable(node.grantedSkill.secDescrText ?? "")}
                  </p>
                )}
                {node.kind !== "start" && (
                  <>
                    <div className="text-sm text-[var(--muted)]">{names(path.shared)}</div>
                    <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
                      <details className="flex-1">
                        <summary className="cursor-pointer text-[var(--accent)]">Node text</summary>
                        {node.stats.map((s) => (
                          <p key={s}>{readable(s)}</p>
                        ))}
                      </details>
                      <Button
                        variant="secondary"
                        aria-label={(active ? "Refund " : "Allocate ") + names(path.shared)}
                        onClick={() => setPlan(next)}
                      >
                        {active
                          ? "Refund " + (plan.shared.length - next.shared.length) + " nodes"
                          : "Allocate · " + delta + " pt"}
                      </Button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

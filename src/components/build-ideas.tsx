"use client";
import { useState } from "react";
import Link from "next/link";
import { compareIdeas, initialGoals, type Goals } from "@/lib/build-ideas";
import { skills, type Skill } from "@/lib/build-catalogue";
import { useWorkspace } from "@/lib/workspace-store";
import { type PassivePlan } from "@/lib/passive-plan";
import { Badge, Button } from "./ui";

export function BuildIdeas({ inspect }: { inspect: (plan: PassivePlan, skill: Skill) => void }) {
  const [goals, setGoals] = useState(initialGoals);
  const [saved, setSaved] = useState<{ id: string; name: string }>();
  const store = useWorkspace();
  const { ideas, excluded } = compareIdeas(goals);
  return (
    <section className="panel mb-5 p-5" aria-label="Compare Blood Mage ideas">
      <div className="eyebrow">Witch / Blood Mage · 1.0.0 preview</div>
      <h2 className="text-2xl">Compare playstyles</h2>
      <p className="my-2">
        Ranked by your goal, then weapon preference. These examples use starting gem ranks and
        assume available sockets and support capacity. Check life costs in game.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 my-4">
        <label>
          Build goal
          <select
            className="w-full"
            value={goals.focus}
            onChange={(e) => setGoals({ ...goals, focus: e.target.value as Goals["focus"] })}
          >
            <option>Crit and recovery</option>
            <option>Dagger combat</option>
            <option>Hybrid</option>
          </select>
        </label>
        <label>
          Preferred weapon
          <select
            className="w-full"
            value={goals.preference}
            onChange={(e) =>
              setGoals({ ...goals, preference: e.target.value as Goals["preference"] })
            }
          >
            <option>Dagger</option>
            <option>Wand</option>
          </select>
        </label>
        <label>
          Ascendancy points
          <input
            type="number"
            min={0}
            className="w-full"
            value={Number.isNaN(goals.budget) ? "" : goals.budget}
            onChange={(e) => setGoals({ ...goals, budget: e.target.valueAsNumber })}
          />
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={goals.locked}
            onChange={(e) => setGoals({ ...goals, locked: e.target.checked })}
          />
          Lock weapon
        </label>
        {(["level", "dex", "int"] as const).map((key) => (
          <label key={key}>
            {{ level: "Build level", dex: "Build Dexterity", int: "Build Intelligence" }[key]}
            <input
              type="number"
              className="w-full"
              min={key === "level" ? 1 : 0}
              placeholder="Unknown"
              value={goals.character[key] ?? ""}
              onChange={(e) =>
                setGoals({
                  ...goals,
                  character: {
                    ...goals.character,
                    [key]: e.target.value === "" ? undefined : e.target.valueAsNumber,
                  },
                })
              }
            />
          </label>
        ))}
        <Button variant="ghost" onClick={() => setGoals(initialGoals)}>
          Reset preferences
        </Button>
      </div>
      {saved && store.builds.some((b) => b.id === saved.id) && (
        <p role="status" className="mb-3 text-[var(--green)]">
          {saved.name} saved as a new draft. Open it in Your library to edit.{" "}
          <Link className="underline" href={"/compare?left=" + encodeURIComponent(saved.id)}>
            Compare saved draft
          </Link>
        </p>
      )}
      {ideas.length === 0 && <strong>No reviewed build meets these constraints.</strong>}
      <div className="grid gap-3 lg:grid-cols-3">
        {ideas.map((idea, i) => (
          <article
            className="rounded-lg border border-[var(--line)] p-4 flex flex-col gap-3 min-w-0"
            key={idea.name}
          >
            <div className="flex flex-wrap gap-2">
              <Badge tone={i === 0 ? "green" : "muted"}>
                {i === 0 ? "Best available fit" : idea.focus}
              </Badge>
              {idea.preferred && <Badge>Preferred weapon</Badge>}
              {idea.focus === "Hybrid" && <Badge tone="amber">Experimental</Badge>}
            </div>
            <h3 className="text-xl">{idea.name}</h3>
            <strong className="text-[var(--accent)]">{idea.weapon}</strong>
            <div>
              {idea.links.map(([skill, support]) => (
                <p key={skill}>
                  {skill} ({skills[skill].first}) + {support}
                </p>
              ))}
            </div>
            <p>{idea.reason}</p>
            <p className="text-[var(--muted)]">{idea.tradeoff}</p>
            <div className="mt-auto">
              <p>{idea.needs}</p>
              <p className="text-sm text-[var(--muted)]">{idea.assumptions}</p>
            </div>
            <details>
              <summary className="cursor-pointer text-[var(--accent)]">
                Gameplay and point order
              </summary>
              <div className="my-2 space-y-2">
                <p>
                  <strong>Packs</strong> · {idea.packs}
                </p>
                <p>
                  <strong>Bosses</strong> · {idea.boss}
                </p>
                <p>{idea.gear}</p>
                <p>{idea.path}</p>
                <Button variant="secondary" onClick={() => inspect(idea.plan, idea.links[0][0])}>
                  Preview allocations
                </Button>
              </div>
            </details>
            <Button
              aria-label={"Save " + idea.name + " as new draft"}
              variant={i === 0 ? "primary" : "secondary"}
              onClick={() => setSaved({ id: store.saveBuild(idea.build), name: idea.name })}
            >
              Save as new draft
            </Button>
          </article>
        ))}
      </div>
      {excluded.length > 0 && (
        <div className="mt-3 text-sm">
          <strong>Excluded options</strong>
          {excluded.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </div>
      )}
    </section>
  );
}

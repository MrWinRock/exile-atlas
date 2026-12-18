"use client";
import { useState } from "react";
import Link from "next/link";
import type { Ascendancy } from "@/lib/planner-ascendancies";
import { compareIdeas, projectileMode, initialGoals, type Goals } from "@/lib/build-ideas";
import { skills, type Skill } from "@/lib/build-catalogue";
import { castOnCritical, checkSpirit, triggerDraft, type SpiritInput } from "@/lib/spirit-check";
import { useWorkspace } from "@/lib/workspace-store";
import { type PassivePlan } from "@/lib/passive-plan";
import { BuildPrompt } from "./build-prompt";
import { Badge, Button } from "./ui";

import { coverage, covered } from "@/lib/planner-coverage";
import { source } from "@/lib/blood-mage";

export function BuildIdeas({
  inspect,
  revision,
}: {
  revision: string;
  inspect: (plan: PassivePlan, skill: Skill, target: Ascendancy) => void;
}) {
  const [reset, setReset] = useState(0);
  const [goals, setGoals] = useState(initialGoals);
  const [saved, setSaved] = useState<{ id: string; name: string }>();
  const [spirit, setSpirit] = useState<SpiritInput>({ reserved: 0 });
  const [trigger, setTrigger] = useState(false);
  const reservation = checkSpirit(spirit, goals.character);
  const ranged = projectileMode(goals);
  const store = useWorkspace();
  const { ideas, excluded } = compareIdeas(goals);
  return (
    <section className="panel mb-5 p-5" aria-label="Compare Blood Mage ideas">
      <div className="eyebrow">
        {ranged
          ? "Ranger vs Huntress"
          : goals.compareAmazon
            ? "Witch vs Huntress"
            : "Witch / Blood Mage"}{" "}
        · 1.0.0 preview
      </div>
      <h2 className="text-2xl">Compare playstyles</h2>
      <p className="my-2">
        {ranged
          ? "Compare Lightning Arrow and Lightning Spear. A named skill takes priority over weapon preference. Lock the weapon to filter alternatives."
          : goals.compareAmazon
            ? "Same dagger, gems and support links. Blood Mage favours defence. Amazon rewards excess accuracy and elemental leech."
            : "Ranked by preferred skill, simplicity, goal, then weapon preference."}{" "}
        These examples use starting gem ranks and assume available sockets and support capacity.
        Check life costs in game.
      </p>
      <details className="my-3 rounded-lg border border-[var(--line)] p-3 text-sm">
        <summary className="cursor-pointer text-[var(--accent)]">
          Partial coverage · {covered} of {coverage.length} ascendancies reviewed · {revision}
        </summary>
        <p className="my-2">
          Only reviewed examples enter the comparison. Choose Bow or Spear to compare projectile
          builds. Counts include starts and connectors. Unreviewed interactions remain unknown.
        </p>
        <a className="underline" href={source} target="_blank" rel="noreferrer">
          GGG 1.0.0 preview export
        </a>
        <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
          {coverage.map((row) => (
            <li
              className="flex justify-between gap-2 border-t border-[var(--line)] py-1"
              key={row.id}
            >
              <span>
                {row.base} / {row.name}
              </span>
              <span className={row.reviewed ? "text-[var(--accent)]" : "text-[var(--muted)]"}>
                {row.count ? row.reviewed + " / " + row.count : "No direct nodes"}
              </span>
            </li>
          ))}
        </ul>
      </details>
      <BuildPrompt key={reset} goals={goals} change={setGoals} />
      {goals.preferredSkill && !ideas.some((idea) => idea.skillMatch) && (
        <p role="status">
          No eligible example uses {goals.preferredSkill}. Showing available alternatives.
        </p>
      )}
      {goals.simple && ideas.length > 0 && !ideas.some((idea) => idea.simpleMatch) && (
        <p role="status">All matching examples use two active skills.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 my-4">
        <label>
          Build goal
          <select
            className="w-full"
            disabled={goals.compareAmazon || ranged}
            value={
              ranged ? "Lightning projectiles" : goals.compareAmazon ? "Dagger combat" : goals.focus
            }
            onChange={(e) => setGoals({ ...goals, focus: e.target.value as Goals["focus"] })}
          >
            <option>Crit and recovery</option>
            <option>Dagger combat</option>
            <option>Hybrid</option>
            {ranged && <option>Lightning projectiles</option>}
          </select>
        </label>
        <label>
          Preferred weapon
          <select
            className="w-full"
            value={goals.preference}
            onChange={(e) =>
              setGoals({
                ...goals,
                preference: e.target.value as Goals["preference"],
                preferredSkill: undefined,
              })
            }
          >
            <option>Dagger</option>
            <option>Wand</option>
            <option>Bow</option>
            <option>Spear</option>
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
        <Button
          variant="ghost"
          onClick={() => {
            setGoals(initialGoals);
            setReset((n) => n + 1);
            setSpirit({ reserved: 0 });
            setTrigger(false);
          }}
        >
          Reset preferences
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap gap-5">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!goals.compareAmazon}
            onChange={(e) => setGoals({ ...goals, compareAmazon: e.target.checked })}
          />
          Compare Amazon with Blood Mage · Daggers
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            disabled={ranged}
            checked={!ranged && trigger}
            onChange={(e) => setTrigger(e.target.checked)}
          />
          Check Cast on Critical · {castOnCritical.reservation} Spirit
        </label>
      </div>
      {!ranged && trigger && (
        <div className="mb-4 rounded-lg border border-[var(--line)] p-4">
          <p>
            <a
              className="underline"
              href="https://poe2db.tw/us/Cast_on_Critical"
              target="_blank"
              rel="noreferrer"
            >
              Cast on Critical
            </a>{" "}
            · Gem level {castOnCritical.rank} · Level {castOnCritical.level} · {castOnCritical.int}{" "}
            Int
          </p>
          <p>
            Optional for dagger builds. Enter your total Spirit and existing reservations before
            adding the trigger. Base drafts stay available. Socket Spark manually and check trigger
            rate and resource costs in game.
          </p>
          <div className="grid gap-3 my-3 sm:grid-cols-2">
            {(["total", "reserved"] as const).map((key) => (
              <label key={key}>
                {key === "total" ? "Total Spirit" : "Already reserved"}
                <input
                  className="w-full"
                  type="number"
                  min={0}
                  value={spirit[key] ?? ""}
                  onChange={(e) =>
                    setSpirit({
                      ...spirit,
                      [key]: e.target.value === "" ? undefined : e.target.valueAsNumber,
                    })
                  }
                />
              </label>
            ))}
          </div>
          <div role="status">
            {reservation.errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
            {reservation.missing.length > 0 && (
              <p>Enter {reservation.missing.join(", ")} to finish checking.</p>
            )}
            {reservation.status === "ready" && (
              <p className="text-[var(--green)]">
                Trigger requirements met · {reservation.remaining} Spirit left
              </p>
            )}
          </div>
        </div>
      )}
      {saved && store.builds.some((b) => b.id === saved.id) && (
        <p role="status" className="mb-3 text-[var(--green)]">
          {saved.name} saved as a new draft. Open it in Your library to edit.{" "}
          <Link className="underline" href={"/compare?left=" + encodeURIComponent(saved.id)}>
            Compare saved draft
          </Link>
        </p>
      )}
      {ideas.length === 0 && <strong>No reviewed build meets these constraints.</strong>}
      <div
        className={goals.compareAmazon ? "grid gap-3 lg:grid-cols-2" : "grid gap-3 lg:grid-cols-3"}
      >
        {ideas.map((idea, i) => (
          <article
            className="rounded-lg border border-[var(--line)] p-4 flex flex-col gap-3 min-w-0"
            key={idea.name}
          >
            <div className="flex flex-wrap gap-2">
              <Badge tone={i === 0 ? "green" : "muted"}>
                {goals.compareAmazon || ranged
                  ? idea.label
                  : i === 0
                    ? "Best available fit"
                    : idea.focus}
              </Badge>
              {idea.skillMatch && <Badge>Preferred skill</Badge>}
              {idea.simpleMatch && <Badge>One active skill</Badge>}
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
            <div className="text-sm flex flex-wrap gap-2 text-[var(--accent)]">
              <a
                className="underline"
                target="_blank"
                rel="noreferrer"
                href={"https://poe2db.tw/us/" + idea.reader.replaceAll(" ", "_")}
              >
                Ascendancy effects
              </a>
              {idea.links.map(([skill]) => (
                <a
                  className="underline"
                  key={skill}
                  target="_blank"
                  rel="noreferrer"
                  href={"https://poe2db.tw/us/" + skill.replaceAll(" ", "_")}
                >
                  {skill}
                </a>
              ))}
            </div>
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
                <Button
                  variant="secondary"
                  onClick={() => inspect(idea.plan, idea.links[0][0], idea.reader)}
                >
                  {idea.reader === "Blood Mage"
                    ? "Preview allocations"
                    : "Preview " + idea.reader + " allocations"}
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
            {trigger && idea.weapon === "Crone Knife" && (
              <Button
                variant="secondary"
                aria-label={"Save " + idea.name + " with Cast on Critical"}
                disabled={reservation.status !== "ready"}
                onClick={() => {
                  const draft = triggerDraft(idea.build, spirit, goals.character);
                  if (draft) setSaved({ id: store.saveBuild(draft), name: draft.name });
                }}
              >
                Save with Cast on Critical
              </Button>
            )}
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

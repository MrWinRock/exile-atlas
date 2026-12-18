"use client";
import { useState } from "react";
import {
  assessSelection,
  skills,
  supports,
  weapons,
  catalogueVersion,
  type Skill,
  type Support,
  type Weapon,
} from "@/lib/build-catalogue";
import { Badge } from "./ui";

export function SkillCheck({ skill }: { skill: Skill }) {
  const data = skills[skill];
  const [weapon, setWeapon] = useState<Weapon>(
    skill === "Lightning Arrow"
      ? "Crude Bow"
      : skill === "Lightning Spear"
        ? "Hardwood Spear"
        : "Crone Knife",
  );
  const [support, setSupport] = useState<Support | undefined>();
  const [stats, setStats] = useState({ level: "", dex: "", int: "" });
  const [selection, setSelection] = useState({
    skill,
    rank: data.first as number,
    mode: data.modes[0] as string,
  });
  const current =
    selection.skill === skill ? selection : { skill, rank: data.first, mode: data.modes[0] };
  const report = assessSelection(
    { ...current, weapon, support },
    Object.fromEntries(
      Object.entries(stats)
        .filter(([, v]) => v !== "")
        .map(([k, v]) => [k, Number(v)]),
    ),
  );
  return (
    <details className="mt-4 rounded-lg border border-[var(--line)] p-4">
      <summary className="cursor-pointer text-[var(--accent)]">
        Check weapon and support · {skill}
      </summary>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          Weapon base
          <select
            className="w-full"
            value={weapon}
            onChange={(e) => setWeapon(e.target.value as Weapon)}
          >
            {Object.keys(weapons).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Gem level
          <select
            className="w-full"
            value={current.rank}
            onChange={(e) => setSelection({ ...current, rank: Number(e.target.value) })}
          >
            {Array.from({ length: 21 - data.first }, (_, i) => (
              <option key={i}>{i + data.first}</option>
            ))}
          </select>
        </label>
        <label>
          Skill mode
          <select
            className="w-full"
            value={current.mode}
            onChange={(e) => setSelection({ ...current, mode: e.target.value })}
          >
            {data.modes.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Support gem
          <select
            className="w-full"
            value={support ?? ""}
            onChange={(e) => setSupport((e.target.value || undefined) as Support | undefined)}
          >
            <option value="">None</option>
            {Object.keys(supports).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {(["level", "dex", "int"] as const).map((key) => (
          <label key={key}>
            {{ level: "Character level", dex: "Dexterity", int: "Intelligence" }[key]}
            <input
              className="w-full"
              type="number"
              min={key === "level" ? 1 : 0}
              max={key === "level" ? 100 : undefined}
              placeholder="Unknown"
              value={stats[key]}
              onChange={(e) => setStats({ ...stats, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="mt-4 space-y-2" aria-live="polite">
        {report.status === "unknown" ? (
          report.reason
        ) : (
          <>
            <Badge
              tone={
                report.status === "eligible"
                  ? "green"
                  : report.status === "incomplete"
                    ? "amber"
                    : "red"
              }
            >
              {
                {
                  eligible: "Requirements met",
                  incomplete: "Character stats needed",
                  incompatible: "Requirements failed",
                }[report.status]
              }
            </Badge>
            <p>
              Requires level {report.requirements.level} · {report.requirements.dex} Dex ·{" "}
              {report.requirements.int} Int
            </p>
            <p>
              {data.attack ? "Attack" : "Spell"}
              {report.crit !== null && " · " + report.crit + "% base crit"}
              {report.impale && " · " + report.impale}
            </p>
            {report.errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
            {report.effect && <p>{report.effect}</p>}
          </>
        )}
      </div>
      <p className="mt-3 text-xs text-[var(--muted)]">
        Checks the base item, active gem and support interaction only. Assumes a free socket and
        sufficient support capacity. Base crit excludes passives and gear modifiers.{" "}
        <a
          href={"https://poe2db.tw/us/" + skill.replaceAll(" ", "_")}
          className="underline"
          target="_blank"
          rel="noreferrer"
        >
          Skill reference
        </a>{" "}
        · PoE 2 {catalogueVersion.patch}
      </p>
    </details>
  );
}

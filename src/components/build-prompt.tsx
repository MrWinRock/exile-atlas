"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import type { Goals } from "@/lib/build-ideas";
import { skills, type Skill } from "@/lib/build-catalogue";
import {
  applyIntent,
  describeIntent,
  intentSchema,
  localIntent,
  type Intent,
} from "@/lib/build-intent";
import { Button } from "./ui";

export function BuildPrompt({ goals, change }: { goals: Goals; change: (goals: Goals) => void }) {
  const [text, setText] = useState("");
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<{ intent: Intent; source: string }>();
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  function clear() {
    job.current?.abort();
    job.current = null;
    setBusy(false);
    setProposal(undefined);
  }
  async function review() {
    clear();
    const prompt = text.trim();
    if (!prompt) return;
    if (!online) {
      setProposal({ intent: localIntent(prompt), source: "Local rules" });
      return;
    }
    setOnline(false);
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    try {
      const result = await api<{ intent?: unknown; reason?: string; provider?: string }>(
        "build-intent",
        {
          method: "POST",
          body: JSON.stringify({ prompt }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(36000)]),
        },
      );
      if (controller.signal.aborted) return;
      const parsed = intentSchema.safeParse(result.intent);
      if (parsed.success)
        setProposal({
          source: result.provider === "ollama" ? "Ollama" : "OpenAI",
          intent: parsed.data,
        });
      else
        setProposal({
          intent: localIntent(prompt),
          source:
            result.reason === "disabled"
              ? "AI not configured · Local rules"
              : result.reason === "budget"
                ? "AI quota unavailable · Local rules"
                : "AI unavailable · Local rules",
        });
    } catch {
      if (!controller.signal.aborted)
        setProposal({ source: "AI unavailable · Local rules", intent: localIntent(prompt) });
    } finally {
      if (job.current === controller) {
        job.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <div className="my-4 rounded-lg border border-[var(--line)] p-4">
      <label className="block">
        Describe your build or refine these choices
        <textarea
          rows={2}
          maxLength={500}
          className="mt-2 w-full"
          value={text}
          placeholder="Try a hybrid dagger build with Bonestorm and life leech"
          onChange={(e) => {
            clear();
            setText(e.target.value);
          }}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3 my-2">
        <Button variant="secondary" disabled={!text.trim() || busy} onClick={review}>
          {busy ? "Reviewing…" : "Review request"}
        </Button>
        {busy && (
          <Button variant="ghost" onClick={clear}>
            Cancel
          </Button>
        )}
        <label className="flex gap-2 items-center">
          <input
            type="checkbox"
            checked={online}
            onChange={(e) => {
              clear();
              setOnline(e.target.checked);
            }}
          />
          Use AI for this request
        </label>
      </div>
      <p className="text-sm text-[var(--muted)]">
        {online
          ? "Only the request text goes to the configured provider (Ollama or OpenAI). Leave out private information. Local rules take over if unavailable."
          : "Local rules run in your browser. Try a weapon, skill, playstyle or “fewer buttons”."}{" "}
        Locks and character stats stay under your control.
      </p>
      <div aria-live="polite">
        {proposal && (
          <div className="mt-3 flex flex-wrap gap-3 items-center">
            <span>
              {proposal.source} · {describeIntent(goals, proposal.intent)}
            </span>
            {Object.values(proposal.intent).some((value) => value !== null) && (
              <Button
                onClick={() => {
                  change(applyIntent(goals, proposal.intent));
                  setText("");
                  setOnline(false);
                  clear();
                }}
              >
                Apply preferences
              </Button>
            )}
            <Button variant="ghost" onClick={clear}>
              Discard
            </Button>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 items-center">
        <label>
          Preferred skill{" "}
          <select
            value={goals.preferredSkill ?? ""}
            onChange={(e) =>
              change({
                ...goals,
                preferredSkill: (e.target.value || undefined) as Skill | undefined,
              })
            }
          >
            <option value="">Any reviewed skill</option>
            {Object.keys(skills).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="flex gap-2 items-center">
          <input
            type="checkbox"
            checked={!!goals.simple}
            onChange={(e) => change({ ...goals, simple: e.target.checked })}
          />
          Prefer fewer active skills
        </label>
      </div>
    </div>
  );
}

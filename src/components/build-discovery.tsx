"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Compass, BookOpen, Check, GitBranch, ShieldQuestion, Sparkles } from "lucide-react";
import { buildSchema, type Build } from "@/lib/build";
import type { BuildGuide } from "@/lib/build-guide";
import { useWorkspace } from "@/lib/workspace-store";
import type { discover } from "@/server/game-data/planner-discovery";
import { BuildGuideView } from "./build-guide";
import { Button, Notice, Loading } from "./ui";
import styles from "./build-discovery.module.css";

type Report = Awaited<ReturnType<typeof discover>>;
type Idea = Report["candidates"][number];
type Options = {
  ascendancies: { base: string; name: string; id: string }[];
  weapons: string[];
  skills: string[];
};
const url = "/api/planner-discovery";
const guideUrl = "/api/planner-guide";
const numbers = [
  ["level", "Level", 65, 100],
  ["str", "Strength", 60],
  ["dex", "Dexterity", 100],
  ["int", "Intelligence", 100],
  ["points", "Passive points", 10, 256],
  ["ascendancyPoints", "Ascendancy points", 4, 256],
  ["sockets", "Main sockets", 2, 3],
  ["utilitySockets", "Utility sockets", 1, 3],
  ["spirit", "Total Spirit", 100],
  ["reserved", "Already reserved", 20],
] as const;

function Evidence({ idea }: { idea: Idea }) {
  return (
    <div className={styles.evidence}>
      {idea.evidence.map((g) => (
        <section key={g.id}>
          <h4>{g.name}</h4>
          <p>{g.description}</p>
          <code>{g.id}</code>
          {g.supports.map((s) => (
            <div key={s.id}>
              <strong>{s.name}</strong> {s.description}
              <code>{s.id}</code>
            </div>
          ))}
          <small>
            {g.source.file} · {g.source.revision.slice(0, 10)}
          </small>
        </section>
      ))}
      <section>
        <h4>Passive path</h4>
        {idea.path.length ? (
          <ol>
            {idea.path.map((n) => (
              <li key={n.hash}>
                <details>
                  <summary>
                    {n.name}
                    {n.free ? " · free" : ""}
                  </summary>
                  {n.stats.map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                  <code>
                    {n.id} · {n.hash}
                  </code>
                </details>
              </li>
            ))}
          </ol>
        ) : (
          <p>No points allocated. Enter a point budget to suggest a path.</p>
        )}
      </section>
      <section>
        <h4>Mechanics checks</h4>
        {[
          { skill: idea.skill, checks: idea.checks },
          ...(idea.companion ? [idea.companion] : []),
        ].map((group) => (
          <div key={group.skill}>
            <strong>{group.skill}</strong>
            <ul>
              {group.checks.map((c, i) => (
                <li key={i}>
                  {c.status === "unknown" ? "Unverified" : "Pass"} · {c.reason}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <code>{idea.request.weapon}</code>
      </section>
    </div>
  );
}
function statusMessage(report: Report, ai: boolean) {
  if (report.source === "ollama") return "AI-assisted selection. Ranked using game data.";
  if (!ai) return "Snapshot comparison. No AI request was sent.";
  if (report.reason === "budget") return "AI quota reached. Showing snapshot suggestions.";
  if (report.reason === "invalid-output")
    return "AI suggestions failed validation. Showing snapshot suggestions.";
  return "AI unavailable. Showing snapshot suggestions.";
}
export function BuildDiscovery({ onEdit }: { onEdit: (build: Build, id: string) => void }) {
  const [options, setOptions] = useState<Options>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState<Report>();
  const [lastBody, setLastBody] = useState<Record<string, unknown> | null>(null);
  const [activeGuide, setActiveGuide] = useState<BuildGuide | null>(null);
  const [guideLoading, setGuideLoading] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [weapon, setWeapon] = useState("Dagger"),
    [skill, setSkill] = useState("");
  const [ai, setAI] = useState(false);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [reload, retry] = useState(0);
  const running = useRef<AbortController | null>(null);
  const store = useWorkspace();
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const data: Options = await res.json();
        if (!data.ascendancies?.length) throw Error();
        if (!controller.signal.aborted) setOptions(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Game data is unavailable. Retry or use Explore builds for reviewed examples.");
      });
    return () => {
      controller.abort();
      running.current?.abort();
    };
  }, [reload]);
  function invalidate() {
    running.current?.abort();
    running.current = null;
    setPending(false);
    setReport(undefined);
    setActiveGuide(null);
    setGuideLoading(null);
    setError("");
    setSaved({});
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const selected = options?.ascendancies.find((a) => a.id === fields.get("branch"));
    if (!selected) return;
    invalidate();
    const controller = new AbortController();
    running.current = controller;
    setPending(true);
    const body: Record<string, unknown> = {
      class: selected.base,
      ascendancy: selected.name,
      goal: fields.get("goal"),
      useAI: ai,
      weapon: weapon.trim() || undefined,
      skill: skill.trim() || undefined,
      lockWeapon: fields.has("lockWeapon") ? weapon.trim() || undefined : undefined,
      lockSkill: fields.has("lockSkill") ? skill.trim() || undefined : undefined,
      leech: fields.get("leech") || undefined,
      damageType: fields.get("damageType") || undefined,
      playstyle: fields.get("playstyle") || undefined,
      priority: fields.get("priority") || undefined,
      defense: fields.get("defense") || undefined,
      budget: fields.get("budget") || undefined,
      complexity: fields.get("complexity") || undefined,
    };
    for (const [key] of numbers) if (fields.get(key) !== "") body[key] = Number(fields.get(key));
    setLastBody(body);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok)
        throw Error(
          res.status === 400
            ? "Check your goal, stats and skill or weapon names."
            : "Discovery is unavailable. Try again or open Explore builds.",
        );
      const data: Report = await res.json();
      if (!controller.signal.aborted) setReport(data);
    } catch (err) {
      if (!controller.signal.aborted)
        setError(
          err instanceof Error && err.message.startsWith("Check")
            ? err.message
            : "Discovery is unavailable. Try again or open Explore builds.",
        );
    } finally {
      if (running.current === controller) {
        running.current = null;
        setPending(false);
      }
    }
  }
  async function generateGuide(idea: Idea) {
    if (!lastBody) return;
    setError("");
    setGuideLoading(idea.request.skill);
    try {
      const { useAI: _ignoreAI, ...base } = lastBody;
      void _ignoreAI;
      const res = await fetch(guideUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...base,
          selectedSkillId: idea.request.skill,
          selectedWeaponId: idea.request.weapon,
        }),
      });
      if (!res.ok) throw Error("Guide generation is unavailable. Try again.");
      const guide: BuildGuide = await res.json();
      setActiveGuide(guide);
    } catch {
      setError("Could not generate the progression guide. You can still save the draft directly.");
    } finally {
      setGuideLoading(null);
    }
  }
  async function regenerateGuideSection(section: "rotations" | "equipment" | "troubleshooting") {
    if (!lastBody || !activeGuide) return;
    setError("");
    setRegenerating(section);
    try {
      const { useAI: _ignoreAI, ...base } = lastBody;
      void _ignoreAI;
      const res = await fetch(guideUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...base,
          selectedSkillId: activeGuide.overview.mainSkillId,
          selectedWeaponId: activeGuide.overview.weaponId,
          lockWeapon: activeGuide.overview.lockedPreferences.weapon,
          lockSkill: activeGuide.overview.lockedPreferences.skill,
          regenerateSection: section,
          existingGuideId: activeGuide.id,
          existingGuide: activeGuide,
        }),
      });
      if (!res.ok) throw Error();
      const updated: BuildGuide = await res.json();
      setActiveGuide(updated);
    } catch {
      setError("Could not regenerate that section. Your current guide was kept.");
    } finally {
      setRegenerating(null);
    }
  }
  function save(idea: Idea) {
    try {
      const id = store.saveBuild(buildSchema.parse(idea.draft));
      setSaved((prev) => ({ ...prev, [idea.request.skill]: id }));
    } catch {
      setError("Could not save the draft. Check browser storage and try again.");
    }
  }
  return (
    <section aria-label="Build discovery" className={"panel " + styles.planner}>
      <h2>
        <Compass size={23} /> Build discovery
      </h2>
      {error && <Notice error>{error}</Notice>}
      {!options ? (
        error ? (
          <Button
            onClick={() => {
              setError("");
              retry(reload + 1);
            }}
          >
            Retry
          </Button>
        ) : (
          <Loading label="Loading ascendancies" />
        )
      ) : (
        <form onSubmit={submit} onChange={invalidate}>
          <div className={styles.top}>
            <label>
              Class and ascendancy
              <select name="branch" defaultValue="Witch2">
                {options.ascendancies.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.base} · {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Build goal
              <input
                name="goal"
                required
                maxLength={400}
                pattern=".*\S.*"
                defaultValue="Physical attacks with life leech and critical hits"
              />
            </label>
          </div>
          <div className={styles.preferences}>
            <div>
              <label>
                Weapon preference
                <input
                  value={weapon}
                  onChange={(e) => setWeapon(e.target.value)}
                  placeholder="Any weapon"
                  list="discoveryWeapons"
                />
              </label>
              <datalist id="discoveryWeapons">
                {options.weapons.map((w) => (
                  <option key={w} value={w} />
                ))}
              </datalist>
              <label className={styles.check}>
                <input type="checkbox" name="lockWeapon" disabled={!weapon.trim()} />
                Lock weapon
              </label>
            </div>
            <div>
              <label>
                Main skill
                <input
                  value={skill}
                  onChange={(e) => setSkill(e.target.value)}
                  placeholder="Any main skill"
                  list="discoverySkills"
                />
              </label>
              <datalist id="discoverySkills">
                {options.skills.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <label className={styles.check}>
                <input type="checkbox" name="lockSkill" disabled={!skill.trim()} />
                Lock skill
              </label>
            </div>
            <label>
              Leech check
              <select name="leech">
                <option value="">Automatic</option>
                <option value="physical">Physical attack</option>
                <option value="spell">Spell hit</option>
              </select>
            </label>
          </div>
          <div className={styles.tuning}>
            <label>
              Damage type
              <select name="damageType">
                <option value="">Any</option>
                <option value="physical">Physical</option>
                <option value="lightning">Lightning</option>
                <option value="cold">Cold</option>
                <option value="fire">Fire</option>
                <option value="chaos">Chaos</option>
                <option value="poison">Poison</option>
              </select>
            </label>
            <label>
              Playstyle
              <select name="playstyle">
                <option value="">Any</option>
                <option value="melee">Melee</option>
                <option value="ranged">Ranged</option>
                <option value="caster">Caster</option>
                <option value="dot">Damage over time</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </label>
            <label>
              Content priority
              <select name="priority" defaultValue="balanced">
                <option value="balanced">Balanced</option>
                <option value="mapping">Mapping clear</option>
                <option value="bossing">Bossing &amp; single-target</option>
              </select>
            </label>
            <label>
              Defence preference
              <select name="defense" defaultValue="balanced">
                <option value="balanced">Balanced</option>
                <option value="life">Life</option>
                <option value="es">Energy Shield</option>
                <option value="evasion">Evasion</option>
                <option value="armour">Armour</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </label>
            <label>
              Equipment budget
              <select name="budget" defaultValue="mid">
                <option value="starter">Starter / League start</option>
                <option value="mid">Mid-budget</option>
                <option value="endgame">Endgame</option>
              </select>
            </label>
            <label>
              Build complexity
              <select name="complexity" defaultValue="moderate">
                <option value="simple">Simple (1-button)</option>
                <option value="moderate">Moderate (2-button)</option>
                <option value="complex">Complex (combo / setup)</option>
              </select>
            </label>
          </div>
          <details className={styles.stats}>
            <summary>Character and budgets · Edit example values</summary>
            <p>
              Change these starting values to match your character. Leave unknown stats blank. Each
              skill group supports up to three links.
            </p>
            <div>
              {numbers.map(([key, title, value, max]) => (
                <label key={key}>
                  {title}
                  <input
                    name={key}
                    type="number"
                    min={key === "level" ? 1 : 0}
                    max={max}
                    defaultValue={value}
                  />
                </label>
              ))}
            </div>
          </details>
          <div className={styles.actions}>
            <label className={styles.check}>
              <input type="checkbox" checked={ai} onChange={(e) => setAI(e.target.checked)} />
              Use AI for this comparison
            </label>
            <Button type="submit" disabled={pending}>
              {pending ? "Comparing…" : "Compare builds"}
            </Button>
            {pending && (
              <Button type="button" variant="secondary" onClick={invalidate}>
                Cancel
              </Button>
            )}
          </div>
          <p>
            {ai
              ? "Sends your goal and selected public game facts to the server’s AI provider. Keep personal information out of the goal."
              : "Uses the game snapshot and your entered constraints. No model call."}
          </p>
        </form>
      )}
      {pending && <div role="status">Checking skill links, passive paths and budgets…</div>}
      {activeGuide && (
        <div className={styles.results}>
          <BuildGuideView
            guide={activeGuide}
            onBack={() => setActiveGuide(null)}
            onEdit={onEdit}
            onRegenerateSection={regenerateGuideSection}
            regenerating={regenerating}
          />
        </div>
      )}
      {report && !activeGuide && (
        <div className={styles.results}>
          <p role="status">
            {statusMessage(report, ai)} Patch {report.patch} · {report.candidates.length} of 3 ideas
          </p>
          {!report.candidates.length && (
            <Notice>
              No match under these constraints. Check locks, socket counts and character
              requirements.
            </Notice>
          )}
          {report.candidates.length < 3 && report.exclusions.length > 0 && (
            <details>
              <summary>Why fewer choices?</summary>
              {report.exclusions.map((s) => (
                <p key={s}>{s}</p>
              ))}
            </details>
          )}
          {!!report.candidates.length && (
            <>
              <p>
                Checked combinations come first, then goal fit, fewer assumptions and lower costs. A
                weapon preference breaks close ties. Verify all drafts in game.
              </p>
              <div className={styles.compare}>
                {report.candidates.map((item, i) => {
                  const { budgets, companion } = item;
                  const savedBuild = store.builds.find((b) => b.id === saved[item.request.skill]);
                  return (
                    <article key={item.request.skill} aria-label={item.skill}>
                      <header>
                        <span>
                          {item.eligible ? <Check size={16} /> : <ShieldQuestion size={16} />}{" "}
                          {item.eligible ? "Checks passed" : "Needs verification"} ·{" "}
                          {item.confidence} confidence
                        </span>
                        <h3>
                          {i + 1}. {item.skill}
                        </h3>
                        <strong>{item.weapon}</strong> · {String(item.mode)} · Gem {item.rank}
                        <p className={styles.scoreStrip}>
                          Map {item.scores.mapping} · Boss {item.scores.bossing} · Surv{" "}
                          {item.scores.survivability} · Sust {item.scores.sustainability}
                        </p>
                      </header>
                      <div>
                        <h4>Skill links</h4>
                        <strong>{item.skill}</strong>
                        <p>{item.supports.join(" + ")}</p>
                        <p>{item.evidence[0].description?.split(/(?<=\.)\s/)[0]}</p>
                        {companion && (
                          <>
                            <strong>{companion.skill}</strong>
                            <p>{companion.supports.join(" + ") || "Unlinked"}</p>
                          </>
                        )}
                      </div>
                      <div>
                        <h4>Why it fits</h4>
                        {item.reasons.map((s) => (
                          <p key={s}>{s}</p>
                        ))}
                      </div>
                      <div>
                        <h4>Trade-offs</h4>
                        {item.tradeoffs.slice(0, 2).map((s) => (
                          <p key={s}>{s}</p>
                        ))}
                        {item.tradeoffs.length > 2 && (
                          <details>
                            <summary>All cautions</summary>
                            {item.tradeoffs.slice(2).map((s) => (
                              <p key={s}>{s}</p>
                            ))}
                          </details>
                        )}
                      </div>
                      <div>
                        <h4>
                          <GitBranch size={15} /> Point and resource costs
                        </h4>
                        <p>
                          {budgets.points ?? 0} passive · {budgets.ascendancyPoints ?? 0} ascendancy
                        </p>
                        <p>{budgets.spiritRemaining ?? "Unknown"} Spirit remaining</p>
                        <p>
                          Supports need {budgets.supportRequirements.str} Str,{" "}
                          {budgets.supportRequirements.dex} Dex, {budgets.supportRequirements.int}{" "}
                          Int
                        </p>
                        {item.passiveTargets.map((n) => (
                          <p key={n.hash}>{n.name}</p>
                        ))}
                      </div>
                      <details>
                        <summary>Inspect skills and passives</summary>
                        <Evidence idea={item} />
                      </details>
                      <footer className={styles.cardActions}>
                        <Button
                          type="button"
                          variant={i === 0 ? "primary" : "secondary"}
                          disabled={guideLoading !== null}
                          onClick={() => void generateGuide(item)}
                          aria-label={"Generate build guide for " + item.skill}
                        >
                          <Sparkles size={14} />
                          {guideLoading === item.request.skill
                            ? "Building progression guide…"
                            : "Generate full guide"}
                        </Button>
                        {savedBuild ? (
                          <>
                            <p role="status">Saved to your library.</p>
                            <Button
                              variant="secondary"
                              onClick={() => onEdit(savedBuild.build, savedBuild.id)}
                            >
                              <BookOpen size={15} />
                              Edit draft
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="secondary"
                            onClick={() => save(item)}
                            aria-label={"Save " + item.skill + " as new draft"}
                          >
                            Save new draft
                          </Button>
                        )}
                      </footer>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

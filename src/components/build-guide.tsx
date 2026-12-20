"use client";
import { useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  FileCode2,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Swords,
  Wrench,
} from "lucide-react";
import { buildSchema, downloadFile, exportBuild, type Build } from "@/lib/build";
import type { BuildGuide } from "@/lib/build-guide";
import { renderOfflineGuideHtml } from "@/lib/build-guide-html";
import { useWorkspace } from "@/lib/workspace-store";
import { GuidePassiveTree } from "./guide-passive-tree";
import { Button, Notice } from "./ui";
import styles from "./build-guide.module.css";

type RegenSection = "rotations" | "equipment" | "troubleshooting";

export function BuildGuideView({
  guide,
  onBack,
  onEdit,
  onRegenerateSection,
  regenerating,
}: {
  guide: BuildGuide;
  onBack?: () => void;
  onEdit: (build: Build, id: string) => void;
  onRegenerateSection?: (section: RegenSection) => Promise<void>;
  regenerating?: string | null;
}) {
  const [stageIndex, setStageIndex] = useState(0);
  const [rotationMode, setRotationMode] = useState<"mapping" | "bossing">("mapping");
  const [savedBuildId, setSavedBuildId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState("");
  const store = useWorkspace();

  const stage = guide.stages[stageIndex] ?? guide.stages[0];
  const checkedMap = store.guideChecklists[guide.id] ?? {};
  const doneCount = stage.checklist.filter((c) => !!checkedMap[c.id]).length;
  const spiritPct =
    stage.spiritPlan.available > 0
      ? Math.min(100, Math.round((stage.spiritPlan.reserved / stage.spiritPlan.available) * 100))
      : 0;

  function saveToLibrary() {
    try {
      const parsed = buildSchema.parse(guide.draft);
      const id = store.saveBuild(parsed, savedBuildId ?? undefined);
      store.saveGuide(id, guide);
      setSavedBuildId(id);
      setStatusNote("Saved build and progression guide to your library.");
    } catch {
      setStatusNote("Could not save guide to browser storage.");
    }
  }

  function editSavedBuild() {
    const parsed = buildSchema.parse(guide.draft);
    const id = savedBuildId ?? store.saveBuild(parsed);
    store.saveGuide(id, guide);
    setSavedBuildId(id);
    onEdit(parsed, id);
  }

  function downloadBuildFile() {
    const slug = guide.overview.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    downloadFile(`${slug || "exile-atlas-build"}.build`, exportBuild(guide.draft));
    setStatusNote("Exported PoE 2 .build file.");
  }

  function downloadOfflineHtml() {
    const slug = guide.overview.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const html = renderOfflineGuideHtml(guide);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug || "exile-atlas-guide"}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNote("Exported standalone offline HTML guide.");
  }

  const scoreEntries: [string, number][] = [
    ["Mapping", guide.overview.scores.mapping],
    ["Bossing", guide.overview.scores.bossing],
    ["Survivability", guide.overview.scores.survivability],
    ["Sustainability", guide.overview.scores.sustainability],
    ["Gear ease", guide.overview.scores.equipmentDependency],
    ["Complexity fit", guide.overview.scores.complexity],
    ["Progression", guide.overview.scores.progression],
    ["Confidence", guide.overview.scores.confidence],
  ];

  const renderSkillGroup = (grp: (typeof stage.mainSkills)[number]) => (
    <div key={`${grp.role}-${grp.id}`} className={styles.skillCard}>
      <div className={styles.skillHead}>
        <strong>
          <Sparkles size={13} /> {grp.name}
        </strong>
        <span className={styles.skillMeta}>
          Lv {grp.requiredLevel}+ · Gem {grp.gemLevel} · {grp.mode}
          {grp.spiritCost > 0 ? ` · ${grp.spiritCost} Spirit` : ""}
        </span>
      </div>
      <div className={styles.supportList}>
        {grp.supports.length ? (
          grp.supports.map((s) => (
            <span
              key={s.id}
              title={s.description ?? s.name}
              className={
                styles.supChip +
                " " +
                (s.attribute === "str"
                  ? styles.supStr
                  : s.attribute === "dex"
                    ? styles.supDex
                    : s.attribute === "int"
                      ? styles.supInt
                      : "")
              }
            >
              {s.priority}. {s.name}
            </span>
          ))
        ) : (
          <span className={styles.supChip}>No supports required yet</span>
        )}
      </div>
      <p>{grp.acquisitionNote}</p>
    </div>
  );

  return (
    <section className={styles.guide} aria-label={`${guide.overview.title} build guide`}>
      {statusNote && <Notice>{statusNote}</Notice>}

      <header className={styles.hero}>
        <div className={styles.rowBetween}>
          <div>
            <div className={styles.kicker}>
              {guide.overview.className} › {guide.overview.ascendancyName} ·{" "}
              {guide.overview.weaponFamily}
            </div>
            <h2>{guide.overview.title}</h2>
            {guide.overview.characterLevel && (
              <p>The .build uses your level {guide.overview.characterLevel} loadout. Later stages and the full tree show progression goals.</p>
            )}
            <p>{guide.overview.playstyleSummary}</p>
          </div>
          {onBack && (
            <Button type="button" variant="secondary" onClick={onBack}>
              <ArrowLeft size={14} /> Back to comparison
            </Button>
          )}
        </div>

        <div className={styles.pillRow}>
          <span className={styles.pill}>Main: {guide.overview.mainSkill}</span>
          <span className={styles.pill}>Base: {guide.overview.weaponBase}</span>
          <span className={styles.pill}>Priority: {guide.overview.priority}</span>
          <span className={styles.pill}>Budget: {guide.overview.budgetTier}</span>
          <span
            className={
              guide.overview.confidence === "high" ? styles.pillOk : styles.pillWarn
            }
          >
            Confidence: {guide.overview.confidence.toUpperCase()}
          </span>
          <span className={styles.pill}>
            Patch {guide.patch} · {guide.snapshotSha256.slice(0, 10)}
          </span>
        </div>

        <div className={styles.metricsGrid} aria-label="Eight-dimension build ratings">
          {scoreEntries.map(([label, val]) => (
            <div key={label} className={styles.metric}>
              <div className={styles.metricHead}>
                <span>{label}</span>
                <strong>{val}</strong>
              </div>
              <div className={styles.bar}>
                <div className={styles.barFill} style={{ width: `${val}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className={styles.actionBar}>
          <Button type="button" onClick={saveToLibrary}>
            <Save size={14} /> {savedBuildId ? "Saved to library" : "Save to library"}
          </Button>
          <Button type="button" variant="secondary" onClick={editSavedBuild}>
            <BookOpen size={14} /> Edit build
          </Button>
          <Button type="button" variant="secondary" onClick={downloadBuildFile}>
            <Download size={14} /> Export .build
          </Button>
          <Button type="button" variant="secondary" onClick={downloadOfflineHtml}>
            <FileCode2 size={14} /> Export offline HTML
          </Button>
          <Button type="button" variant="secondary" onClick={() => window.print()}>
            <Printer size={14} /> Print / PDF
          </Button>
        </div>

        {onRegenerateSection && (
          <div className={styles.regenBar}>
            <span>Regenerate section (keeps locked choices &amp; checklist):</span>
            {(
              [
                ["rotations", "Rotations"],
                ["equipment", "Equipment"],
                ["troubleshooting", "Troubleshooting"],
              ] as const
            ).map(([sec, label]) => (
              <Button
                key={sec}
                type="button"
                variant="secondary"
                disabled={!!regenerating}
                onClick={() => void onRegenerateSection(sec)}
              >
                <RefreshCw size={13} /> {regenerating === sec ? `Refreshing ${label}…` : label}
              </Button>
            ))}
          </div>
        )}
      </header>

      <div className={styles.grid2}>
        <article className={styles.box}>
          <h3>
            <Check size={15} /> Strengths &amp; synergies
          </h3>
          <ul>
            {[...guide.overview.strengths, ...guide.overview.synergies, ...guide.overview.combos]
              .slice(0, 6)
              .map((item, i) => (
                <li key={i}>{item}</li>
              ))}
          </ul>
        </article>
        <article className={styles.box}>
          <h3>
            <Shield size={15} /> Weaknesses, recovery &amp; cautions
          </h3>
          <ul>
            {[
              ...guide.overview.weaknesses,
              ...guide.overview.conflicts,
              ...guide.overview.uncertainties,
            ]
              .slice(0, 6)
              .map((item, i) => (
                <li key={i}>{item}</li>
              ))}
          </ul>
          <p>
            <strong>Pack recovery:</strong>{" "}
            {guide.overview.recovery.pack[0] ?? "Flasks and standard mapping drops."}
          </p>
          <p>
            <strong>Lone boss recovery:</strong>{" "}
            {guide.overview.recovery.boss[0] ??
              "No passive/support boss leech verified; rely on flasks and dodging."}
          </p>
        </article>
      </div>

      <div className={styles.stageNavWrap}>
        <nav className={styles.stageNav} aria-label="Progression stages">
          {guide.stages.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={i === stageIndex ? styles.stageBtnActive : styles.stageBtn}
              aria-current={i === stageIndex ? "step" : undefined}
              onClick={() => setStageIndex(i)}
            >
              {s.label}
              <small>
                Lv {s.levelRange} · {s.spiritBudget} Spirit
              </small>
            </button>
          ))}
        </nav>
      </div>

      <section className={styles.box} aria-label={`${stage.label} overview`}>
        <div className={styles.rowBetween}>
          <div>
            <h3>
              {stage.label} · Lv {stage.levelRange}
            </h3>
            <h4>{stage.headline}</h4>
            <p>{stage.summary}</p>
          </div>
          <div className={styles.pillRow}>
            <span className={styles.pill}>Str {stage.attributes.str}</span>
            <span className={styles.pill}>Dex {stage.attributes.dex}</span>
            <span className={styles.pill}>Int {stage.attributes.int}</span>
            <span className={styles.pill}>
              Spirit {stage.spiritPlan.reserved}/{stage.spiritPlan.available} (
              {stage.spiritPlan.remaining} free)
            </span>
          </div>
        </div>
      </section>

      <div className={styles.grid2}>
        <article className={styles.box}>
          <h3>
            <Swords size={15} /> Skills &amp; supports (socket priority)
          </h3>
          {stage.mainSkills.map(renderSkillGroup)}
          <h4>Utility &amp; Spirit skills</h4>
          {stage.utilitySkills.length ? (
            stage.utilitySkills.map(renderSkillGroup)
          ) : (
            <p>No utility skills required in this stage.</p>
          )}
          <h4>Spirit reservation plan</h4>
          <div className={styles.spiritBar}>
            <div className={styles.spiritFill} style={{ width: `${spiritPct}%` }} />
          </div>
          <p>
            Reserved {stage.spiritPlan.reserved} of {stage.spiritPlan.available} Spirit (
            {stage.spiritPlan.remaining} remaining).
          </p>
          {stage.spiritPlan.allocations.length > 0 && (
            <ul>
              {stage.spiritPlan.allocations.map((a) => (
                <li key={a.skill}>
                  <strong>{a.skill}</strong> ({a.spirit} Spirit) — {a.note}
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className={styles.box}>
          <div className={styles.rowBetween}>
            <h3>Combat rotation</h3>
            <div className={styles.toggleRow} role="group" aria-label="Rotation mode">
              <button
                type="button"
                className={rotationMode === "mapping" ? styles.toggleActive : styles.toggleBtn}
                onClick={() => setRotationMode("mapping")}
              >
                Mapping
              </button>
              <button
                type="button"
                className={rotationMode === "bossing" ? styles.toggleActive : styles.toggleBtn}
                onClick={() => setRotationMode("bossing")}
              >
                Bossing
              </button>
            </div>
          </div>
          <ol>
            {stage.rotations[rotationMode].map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>

          <h4 style={{ marginTop: 16 }}>Permanent campaign &amp; milestone rewards</h4>
          <ul>
            {stage.campaignRewards.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </article>
      </div>

      <GuidePassiveTree guide={guide} stageIndex={stageIndex} />

      <div className={styles.grid2}>
        <article className={styles.box}>
          <h3>Equipment priorities by slot</h3>
          {stage.equipment.map((eq) => (
            <div key={eq.slot} className={styles.skillCard}>
              <strong>{eq.slot}</strong>
              {eq.recommendedBases.length > 0 && (
                <p>
                  <strong>Bases:</strong> {eq.recommendedBases.join(" → ")}
                </p>
              )}
              <p>
                <strong>Look for:</strong> {eq.priorityMods.join(" · ")}
              </p>
              <p>{eq.note}</p>
            </div>
          ))}
        </article>

        <article className={styles.box}>
          <h3>
            <Wrench size={15} /> Troubleshooting
          </h3>
          {stage.troubleshooting.map((item, i) => (
            <div key={i} className={styles.skillCard}>
              <strong>{item.symptom}</strong>
              <p>{item.fix}</p>
            </div>
          ))}

          <div className={styles.rowBetween} style={{ marginTop: 14 }}>
            <h3>
              Stage checklist ({doneCount}/{stage.checklist.length})
            </h3>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                store.resetGuideChecklist(
                  guide.id,
                  stage.checklist.map((c) => c.id),
                )
              }
            >
              <RotateCcw size={13} /> Reset stage
            </Button>
          </div>
          <div>
            {stage.checklist.map((item) => {
              const done = !!checkedMap[item.id];
              return (
                <label key={item.id} className={styles.checkItem}>
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() => store.toggleGuideChecklist(guide.id, item.id)}
                  />
                  <span className={done ? styles.checkDone : undefined}>{item.text}</span>
                </label>
              );
            })}
          </div>
        </article>
      </div>

      <footer className={styles.box}>
        <h3>Evidence &amp; source references</h3>
        <p>
          Generated from verified snapshot Patch {guide.patch} ({guide.snapshotSha256}). No invented
          DPS or live trade prices. Verify imported IDs and lone-boss sustain in-game.
        </p>
        <div className={styles.evidenceList}>
          {guide.evidence.map((ev) =>
            ev.referenceUrl ? (
              <a
                key={`${ev.kind}-${ev.id}`}
                href={ev.referenceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.evidenceLink}
              >
                {ev.name} ({ev.file})
              </a>
            ) : (
              <span key={`${ev.kind}-${ev.id}`} className={styles.pill}>
                {ev.name} ({ev.file})
              </span>
            ),
          )}
        </div>
      </footer>
    </section>
  );
}

"use client";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Check, Compass, ExternalLink, GitBranch, Layers } from "lucide-react";
import type { BuildGuide, GuidePassiveNode } from "@/lib/build-guide";
import { useWorkspace } from "@/lib/workspace-store";
import { Button } from "./ui";
import styles from "./build-guide.module.css";

import { api } from "@/lib/client";
import type { Tree } from "@/lib/tree";
import { guidePassivePlan } from "@/lib/guide-passive-plan";

export function GuidePassiveTree({
  guide,
  stageIndex,
}: {
  guide: BuildGuide;
  stageIndex: number;
}) {
  const { passiveTree, stages, overview } = guide;
  const stage = stages[stageIndex];
  const maxRegular = Math.max(1, passiveTree.totalRegularPoints);
  const [sliderPoints, setSliderPoints] = useState<number>(stage.passiveStep.targetRegularPoints);
  const [lastStage, setLastStage] = useState(stageIndex);
  const [selectedHash, setSelectedHash] = useState<string | null>(null);
  const [weaponSetView, setWeaponSetView] = useState<"all" | "shared" | "set1" | "set2">("all");
  const [handoffError, setHandoffError] = useState(false);
  const router = useRouter();
  const client = useQueryClient();
  const store = useWorkspace();

  if (lastStage !== stageIndex) {
    setLastStage(stageIndex);
    setSliderPoints(Math.min(maxRegular, stage.passiveStep.targetRegularPoints));
  }

  const byHash = useMemo(
    () => new Map(passiveTree.nodes.map((n) => [n.hash, n])),
    [passiveTree.nodes],
  );

  const visibleNodes = useMemo(() => {
    return passiveTree.nodes.filter((n) => {
      if (weaponSetView !== "all" && n.weaponSet !== weaponSetView && n.weaponSet !== "shared" && !n.isStart) return false;
      if (n.ascendancy) return n.isStart ? n.stageIndex <= stageIndex : n.order <= stage.passiveStep.targetAscendancyPoints;
      return n.isStart || n.order <= sliderPoints;
    });
  }, [passiveTree.nodes, stageIndex, stage.passiveStep.targetAscendancyPoints, sliderPoints, weaponSetView]);

  const visibleSet = useMemo(() => new Set(visibleNodes.map((n) => n.hash)), [visibleNodes]);

  const viewBox = useMemo(() => {
    if (!passiveTree.nodes.length) return "0 0 800 400";
    const xs = passiveTree.nodes.map((n) => n.x);
    const ys = passiveTree.nodes.map((n) => n.y);
    const pad = 260;
    const minX = Math.min(...xs) - pad;
    const maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad;
    const maxY = Math.max(...ys) + pad;
    return `${minX} ${minY} ${Math.max(500, maxX - minX)} ${Math.max(400, maxY - minY)}`;
  }, [passiveTree.nodes]);

  const viewWidth = Number(viewBox.split(" ")[2]) || 2000;

  const edges = useMemo(() => {
    const drawn = new Set<string>();
    const list: { key: string; from: GuidePassiveNode; to: GuidePassiveNode; active: boolean }[] =
      [];
    for (const n of passiveTree.nodes) {
      for (const target of n.edges) {
        const key = n.hash < target ? `${n.hash}:${target}` : `${target}:${n.hash}`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        const other = byHash.get(target);
        if (!other) continue;
        list.push({
          key,
          from: n,
          to: other,
          active: visibleSet.has(n.hash) && visibleSet.has(target),
        });
      }
    }
    return list;
  }, [passiveTree.nodes, byHash, visibleSet]);

  const selectedNode =
    (selectedHash ? byHash.get(selectedHash) : undefined) ??
    visibleNodes.find((n) => n.isNotable && n.stageIndex === stageIndex) ??
    visibleNodes.find((n) => n.isNotable) ??
    passiveTree.nodes[0];

  async function openInPlanner() {
    try {
      const tree = await client.fetchQuery({
        queryKey: ["tree"], queryFn: () => api<Tree>("tree"), staleTime: 86400000,
      });
      const { classIndex, plan } = guidePassivePlan(tree, overview, passiveTree.nodes, stage.passiveStep.targetAscendancyPoints, sliderPoints);
      store.setClassIndex(classIndex);
      store.setAscendancy(overview.ascendancyId);
      store.setPassivePlan(plan);
      router.push("/planner");
    } catch {
      setHandoffError(true);
    }
  }

  return (
    <section className={styles.box} aria-label="Interactive passive tree">
      <div className={styles.rowBetween}>
        <div>
          <h3>
            <GitBranch size={15} /> Interactive passive tree
          </h3>
          <p>{stage.passiveStep.focusSummary}</p>
        </div>
        <div className={styles.pillRow}>
          <span className={passiveTree.connectivityValid ? styles.pillOk : styles.pillWarn}>
            <Check size={13} />
            {passiveTree.connectivityValid ? "Connected path" : "Check connectivity"}
          </span>
          <span className={passiveTree.budgetValid ? styles.pillOk : styles.pillWarn}>
            {passiveTree.totalRegularPoints}/{passiveTree.maxRegularBudget} reg ·{" "}
            {passiveTree.totalAscendancyPoints}/{passiveTree.maxAscendancyBudget} asc
          </span>
          {handoffError && <p role="alert">Could not verify this path against the planner tree. Your plan was kept.</p>}
          <Button type="button" variant="secondary" onClick={openInPlanner}>
            <ExternalLink size={14} /> Open in Passive Planner
          </Button>
        </div>
      </div>

      <div className={styles.sliderBar}>
        <label htmlFor="guide-point-slider">
          <strong>Point progression:</strong> {sliderPoints} / {maxRegular} regular points
        </label>
        <input
          id="guide-point-slider"
          type="range"
          min={0}
          max={maxRegular}
          value={sliderPoints}
          onChange={(e) => setSliderPoints(Number(e.target.value))}
          aria-label="Passive point progression slider"
        />
        <div className={styles.toggleRow} role="group" aria-label="Weapon set filter">
          {(
            [
              ["all", "All"],
              ["shared", "Shared"],
              ["set1", "Set 1"],
              ["set2", "Set 2"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={weaponSetView === val ? styles.toggleActive : styles.toggleBtn}
              onClick={() => setWeaponSetView(val)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.treeGrid}>
        <div className={styles.treeCanvasWrap}>
          <svg
            className={styles.treeSvg}
            viewBox={viewBox}
            role="img"
            aria-label={`${overview.title} passive tree with ${sliderPoints} allocated points`}
          >
            {edges.map((e) => (
              <line
                key={e.key}
                x1={e.from.x}
                y1={e.from.y}
                x2={e.to.x}
                y2={e.to.y}
                stroke={
                  e.active
                    ? e.from.ascendancy
                      ? "#dfb87d"
                      : "#90b6a1"
                    : "#2c353a"
                }
                strokeWidth={
                  e.active ? Math.max(12, viewWidth * 0.004) : Math.max(6, viewWidth * 0.002)
                }
                strokeOpacity={e.active ? 0.92 : 0.35}
              />
            ))}
            {passiveTree.nodes.map((n) => {
              const on = visibleSet.has(n.hash);
              const isNew = on && n.stageIndex === stageIndex && !n.isStart;
              const radius =
                n.isNotable || n.isStart
                  ? Math.max(28, viewWidth * 0.0115)
                  : Math.max(17, viewWidth * 0.0072);
              const fill = !on
                ? "#262e33"
                : n.ascendancy
                  ? "#dfb87d"
                  : isNew
                    ? "#8fd4db"
                    : "#90b6a1";
              return (
                <circle
                  key={n.hash}
                  cx={n.x}
                  cy={n.y}
                  r={radius}
                  fill={fill}
                  stroke={selectedNode?.hash === n.hash ? "#ffffff" : "#111517"}
                  strokeWidth={Math.max(4, radius * 0.22)}
                  className={styles.treeNode}
                  onClick={() => setSelectedHash(n.hash)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.name}${n.ascendancy ? " (Ascendancy)" : ""}`}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === " ") {
                      ev.preventDefault();
                      setSelectedHash(n.hash);
                    }
                  }}
                >
                  <title>{n.name}</title>
                </circle>
              );
            })}
          </svg>
          <div className={styles.legend}>
            <span>
              <i style={{ background: "#8fd4db" }} /> New in {stage.label}
            </span>
            <span>
              <i style={{ background: "#90b6a1" }} /> Prior regular path
            </span>
            <span>
              <i style={{ background: "#dfb87d" }} /> Ascendancy
            </span>
            <span>
              <i style={{ background: "#262e33" }} /> Future stages
            </span>
            <span>
              <Compass size={12} />{" "}
              {passiveTree.hasOfficialCoordinates
                ? "Official GGG tree coordinates"
                : "Fallback graph coordinates"}
            </span>
          </div>
        </div>

        <aside className={styles.nodeInspector}>
          {selectedNode && (
            <div className={styles.inspectorCard}>
              <h4>{selectedNode.name}</h4>
              <p className={styles.metaLine}>
                {selectedNode.ascendancy ? "Ascendancy" : "Regular"} ·{" "}
                {selectedNode.isFree
                  ? "Free connector"
                  : selectedNode.isStart
                    ? "Class/Ascendancy start"
                    : `Step #${selectedNode.order}`}{" "}
                · {stages[selectedNode.stageIndex]?.label} ·{" "}
                {selectedNode.weaponSet === "shared"
                  ? "Shared"
                  : selectedNode.weaponSet === "set1"
                    ? "Weapon Set 1"
                    : "Weapon Set 2"}
              </p>
              {selectedNode.stats.length > 0 ? (
                <ul>
                  {selectedNode.stats.map((st, i) => (
                    <li key={i}>{st}</li>
                  ))}
                </ul>
              ) : (
                <p>Path connector or starting anchor.</p>
              )}
              <code>
                {selectedNode.id} · hash {selectedNode.hash}
              </code>
            </div>
          )}

          <div className={styles.inspectorCard}>
            <h4>
              <Layers size={14} /> Ascendancy order
            </h4>
            {passiveTree.ascendancyOrder.length ? (
              <ol>
                {passiveTree.ascendancyOrder.map((a) => (
                  <li key={a.hash}>
                    <button
                      type="button"
                      className={styles.nodeLink}
                      onClick={() => setSelectedHash(a.hash)}
                    >
                      <strong>{a.name}</strong>
                      {a.free ? " (free)" : ""} ·{" "}
                      {stages.find((s) => s.id === a.stageId)?.label ?? a.stageId}
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p>No ascendancy nodes allocated.</p>
            )}
          </div>

          <div className={styles.inspectorCard}>
            <h4>Weapon-set allocation plan</h4>
            <p>{passiveTree.weaponSetNotes.set1}</p>
            <p>{passiveTree.weaponSetNotes.set2}</p>
          </div>
        </aside>
      </div>
    </section>
  );
}

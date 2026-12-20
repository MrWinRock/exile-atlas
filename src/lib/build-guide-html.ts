import type { BuildGuide } from "./build-guide";

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

function sanitizeHref(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export function renderOfflineGuideHtml(guide: BuildGuide): string {
  const { overview, stages, passiveTree, evidence, patch, snapshotSha256 } = guide;
  const storageKey = "exile-atlas-guide-" + guide.id.replace(/[^a-zA-Z0-9_-]/g, "");
  const payload = safeJsonForScript({
    storageKey,
    stages,
    passiveTree,
    overview: {
      title: overview.title,
      className: overview.className,
      ascendancyName: overview.ascendancyName,
      weaponBase: overview.weaponBase,
      mainSkill: overview.mainSkill,
    },
  });

  const evidenceLinks = evidence
    .slice(0, 20)
    .map((item) => {
      const href = sanitizeHref(item.referenceUrl);
      const label = escapeHtml(`${item.name} (${item.file})`);
      return href
        ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : `<span>${label}</span>`;
    })
    .join(" · ");

  const printSheets = stages
    .map(
      (s) => `<section class="sheet">
<h2>${escapeHtml(s.label)} · Lv ${escapeHtml(s.levelRange)} · ${escapeHtml(s.headline)}</h2>
<p>${escapeHtml(s.summary)}</p>
<p><strong>Attributes:</strong> ${s.attributes.str} Str / ${s.attributes.dex} Dex / ${s.attributes.int} Int · <strong>Spirit:</strong> ${s.spiritPlan.reserved}/${s.spiritPlan.available} (${s.spiritPlan.remaining} free) · <strong>Passives:</strong> ${s.passiveStep.targetRegularPoints} regular, ${s.passiveStep.targetAscendancyPoints} ascendancy</p>
<h3>Skills &amp; supports</h3>
<ul>${[...s.mainSkills, ...s.utilitySkills]
        .map(
          (g) =>
            `<li><strong>${escapeHtml(g.name)}</strong> (Lv ${g.requiredLevel}, Gem ${g.gemLevel}${g.spiritCost ? `, ${g.spiritCost} Spirit` : ""}): ${escapeHtml(g.supports.map((sup) => sup.name).join(" + ") || "Unlinked")} — ${escapeHtml(g.acquisitionNote)}</li>`,
        )
        .join("")}</ul>
<h3>Equipment priorities</h3>
<ul>${s.equipment
        .map(
          (eq) =>
            `<li><strong>${escapeHtml(eq.slot)}</strong>${eq.recommendedBases.length ? ` (${escapeHtml(eq.recommendedBases.join(" / "))})` : ""}: ${escapeHtml(eq.priorityMods.join(", "))}. ${escapeHtml(eq.note)}</li>`,
        )
        .join("")}</ul>
<h3>Mapping rotation</h3><ol>${s.rotations.mapping.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ol>
<h3>Boss rotation</h3><ol>${s.rotations.bossing.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ol>
<h3>Campaign &amp; milestone rewards</h3><ul>${s.campaignRewards.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>
<h3>Checklist</h3><ul>${s.checklist.map((c) => `<li>[ ] ${escapeHtml(c.text)}</li>`).join("")}</ul>
</section>`,
    )
    .join("\n");

  const scoreRows = [
    ["Mapping", overview.scores.mapping],
    ["Bossing", overview.scores.bossing],
    ["Survivability", overview.scores.survivability],
    ["Sustainability", overview.scores.sustainability],
    ["Gear ease", overview.scores.equipmentDependency],
    ["Complexity fit", overview.scores.complexity],
    ["Progression", overview.scores.progression],
    ["Confidence", overview.scores.confidence],
  ]
    .map(
      ([label, val]) =>
        `<div class="metric"><span>${escapeHtml(String(label))}</span><div class="bar"><i style="width:${Number(val)}%"></i></div><b>${Number(val)}</b></div>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(overview.title)} · Exile Atlas PoE 2 Guide</title>
<style>
:root{color-scheme:dark;--bg:#111517;--surface:#191e21;--surface2:#1f262a;--line:#2e363b;--ink:#eceeea;--muted:#a4b0b0;--gold:#dfb87d;--sage:#90b6a1;--cyan:#8fd4db;--warn:#e6a367}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(ellipse at 80% 0,#25221a,transparent 460px),var(--bg);color:var(--ink);font:15px/1.55 "Segoe UI",Arial,sans-serif}
a{color:var(--cyan);text-underline-offset:3px}
button,select,input{font:inherit;color:inherit}
button{cursor:pointer;background:var(--surface2);border:1px solid var(--line);border-radius:6px;padding:8px 13px}
button:hover{border-color:var(--gold)}
button.active{background:var(--gold);color:#111517;border-color:var(--gold);font-weight:600}
main,header,footer,.stage-wrap{width:min(1160px,94%);margin:auto}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:16px 0;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;font-size:14px;color:var(--muted)}
.brand b{color:var(--ink)}
.hero{margin:20px 0;padding:26px;background:linear-gradient(135deg,#1b2125,#15191c);border:1px solid var(--line);border-top:3px solid var(--gold);border-radius:10px}
.kicker{color:var(--gold);font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase}
h1{font:400 clamp(28px,4.5vw,44px)/1.12 Georgia,"Times New Roman",serif;margin:8px 0}
h2{font:400 24px/1.2 Georgia,"Times New Roman",serif;margin:0 0 12px;color:var(--ink)}
h3{font-size:14px;text-transform:uppercase;letter-spacing:.9px;color:var(--gold);margin:0 0 10px}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.pills span{background:var(--surface2);border:1px solid var(--line);padding:4px 10px;border-radius:999px;font-size:12px;color:var(--ink)}
.pills .conf-high{border-color:var(--sage);color:var(--sage)}
.pills .conf-medium{border-color:var(--gold);color:var(--gold)}
.pills .conf-low{border-color:var(--warn);color:var(--warn)}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:14px 0}
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:14px 0}
.box{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:18px}
.box p,.box li{color:var(--muted);margin:6px 0}
.box strong{color:var(--ink)}
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:14px}
.metric{display:grid;gap:4px;font-size:12px;color:var(--muted)}
.metric b{color:var(--ink)}
.bar{height:6px;background:#0d1012;border-radius:99px;overflow:hidden;border:1px solid var(--line)}
.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--sage),var(--gold))}
.sticky{position:sticky;top:0;z-index:10;background:rgba(17,21,23,.95);backdrop-filter:blur(6px);border-block:1px solid var(--line);padding:10px 0;margin:16px 0}
.stage-nav{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
.stage-nav button{white-space:nowrap;text-align:left;padding:8px 12px}
.stage-nav button small{display:block;font-size:11px;opacity:.8}
.skill-card{background:var(--surface2);border:1px solid var(--line);border-radius:6px;padding:12px;margin-bottom:10px}
.skill-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}
.supports{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.sup-chip{font-size:12px;padding:3px 8px;border-radius:4px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.sup-str{border-color:#c96c62}.sup-dex{border-color:#74b986}.sup-int{border-color:#6ca4d9}
.tree-svg{width:100%;height:380px;background:#0c1012;border:1px solid var(--line);border-radius:8px;display:block}
.slider-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:10px 0}
.slider-row input[type="range"]{flex:1;min-width:180px;accent-color:var(--gold)}
.check-item{display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);cursor:pointer}
.check-item input{width:17px;height:17px;margin-top:3px;accent-color:var(--sage)}
.check-item:has(:checked) span{color:var(--sage);text-decoration:line-through}
.toggle-row{display:flex;gap:8px;margin-bottom:10px}
.print-only{display:none}
footer{margin:28px auto 48px;color:var(--muted);font-size:13px}
@media(max-width:860px){.grid2,.grid3,.metrics{grid-template-columns:1fr 1fr}}
@media(max-width:600px){.grid2,.grid3,.metrics{grid-template-columns:1fr}.hero{padding:18px}.box{padding:14px}}
@media print{body{background:#fff;color:#111;font-size:10pt}*{color:#111!important;background:none!important;border-color:#bbb!important;box-shadow:none!important}header,.sticky,#stage-view,button{display:none!important}.print-only{display:block}.sheet{break-before:page}.sheet:first-child{break-before:auto}}
</style>
</head>
<body>
<header>
  <div class="brand"><b>Exile Atlas</b> / Path of Exile 2 · Patch ${escapeHtml(patch)} · Offline Guide</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap">
    <a href="#references">Sources</a>
    <button type="button" onclick="window.print()">Print / Save PDF</button>
  </div>
</header>
<main>
  <section class="hero">
    <div class="kicker">${escapeHtml(overview.className)} › ${escapeHtml(overview.ascendancyName)} · ${escapeHtml(overview.weaponFamily)}</div>
    <h1>${escapeHtml(overview.title)}</h1>
    <p>${escapeHtml(overview.playstyleSummary)}</p>
    <div class="pills">
      <span>Main: ${escapeHtml(overview.mainSkill)}</span>
      <span>Base: ${escapeHtml(overview.weaponBase)}</span>
      <span>Priority: ${escapeHtml(overview.priority)}</span>
      <span>Budget: ${escapeHtml(overview.budgetTier)}</span>
      <span class="conf-${escapeHtml(overview.confidence)}">Confidence: ${escapeHtml(overview.confidence.toUpperCase())}</span>
      <span>Patch ${escapeHtml(patch)}</span>
    </div>
    <div class="metrics">${scoreRows}</div>
  </section>

  <section class="grid2">
    <article class="box">
      <h3>Strengths &amp; Synergies</h3>
      <ul>${[...overview.strengths, ...overview.synergies].slice(0, 6).map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>
    </article>
    <article class="box">
      <h3>Weaknesses, Cautions &amp; Uncertainties</h3>
      <ul>${[...overview.weaknesses, ...overview.conflicts, ...overview.uncertainties].slice(0, 6).map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
    </article>
  </section>

  <section class="grid2">
    <article class="box">
      <h3>Pack / Mapping Recovery</h3>
      <ul>${(overview.recovery.pack.length ? overview.recovery.pack : ["Rely on Life/Mana flasks while clearing."]).map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>
    </article>
    <article class="box">
      <h3>Lone Boss Recovery</h3>
      <ul>${(overview.recovery.boss.length ? overview.recovery.boss : ["No passive/support on-hit recovery verified; rely on flasks and positioning."]).map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>
      ${overview.recovery.warnings.map((w) => `<p><small>Note: ${escapeHtml(w)}</small></p>`).join("")}
    </article>
  </section>
</main>

<div class="sticky"><div class="stage-wrap"><nav class="stage-nav" id="stage-nav" aria-label="Progression stages"></nav></div></div>

<main>
  <div id="stage-view"></div>
  <div class="print-only">${printSheets}</div>
</main>

<footer id="references">
  <div class="box">
    <h3>Evidence, Patch &amp; Offline Notes</h3>
    <p>Snapshot Patch ${escapeHtml(patch)} · SHA-256 <code>${escapeHtml(snapshotSha256)}</code> · Generated ${escapeHtml(guide.generatedAt)}.</p>
    <p>${evidenceLinks}</p>
    <p>All stages, passive coordinates, rotations, and checklists work completely offline in your browser. External reference links require internet access. Game data © Grinding Gear Games.</p>
  </div>
</footer>

<script>
const GUIDE=${payload};
let activeStage=0,rotationMode="mapping",sliderPoints=0,selectedNodeHash=null;
function esc(s){return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}
function loadChecks(){try{return JSON.parse(localStorage.getItem(GUIDE.storageKey)||"{}")||{}}catch{return {}}}
function saveChecks(m){try{localStorage.setItem(GUIDE.storageKey,JSON.stringify(m))}catch{}}
function renderNav(){
  const nav=document.getElementById("stage-nav");
  nav.innerHTML=GUIDE.stages.map((s,i)=>'<button type="button" class="'+(i===activeStage?'active':'')+'" data-stage="'+i+'">'+esc(s.label)+'<small>Lv '+esc(s.levelRange)+' · '+s.spiritBudget+' Spirit</small></button>').join("");
  nav.querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>{activeStage=Number(b.dataset.stage);sliderPoints=GUIDE.stages[activeStage].passiveStep.targetRegularPoints;render();}));
}
function renderTreeSvg(stageIdx,maxPts){
  const nodes=GUIDE.passiveTree.nodes;
  if(!nodes.length) return "<p>No passive path generated.</p>";
  const visible=nodes.filter(n=>n.ascendancy?(n.isStart?n.stageIndex<=stageIdx:n.order<=GUIDE.stages[stageIdx].passiveStep.targetAscendancyPoints):(n.isStart||n.order<=maxPts));
  const visSet=new Set(visible.map(n=>n.hash));
  const byHash=new Map(nodes.map(n=>[n.hash,n]));
  const xs=nodes.map(n=>n.x),ys=nodes.map(n=>n.y);
  const pad=220,minX=Math.min(...xs)-pad,maxX=Math.max(...xs)+pad,minY=Math.min(...ys)-pad,maxY=Math.max(...ys)+pad;
  const w=Math.max(400,maxX-minX),h=Math.max(400,maxY-minY);
  const drawn=new Set();
  let lines="";
  for(const n of nodes){
    for(const t of n.edges){
      const key=n.hash<t?n.hash+":"+t:t+":"+n.hash;
      if(drawn.has(key))continue;drawn.add(key);
      const other=byHash.get(t);if(!other)continue;
      const active=visSet.has(n.hash)&&visSet.has(t);
      lines+='<line x1="'+n.x+'" y1="'+n.y+'" x2="'+other.x+'" y2="'+other.y+'" stroke="'+(active?(n.ascendancy?"#dfb87d":"#90b6a1"):"#2c353a")+'" stroke-width="'+(active?Math.max(12,w*0.004):Math.max(6,w*0.002))+'" stroke-opacity="'+(active?0.9:0.35)+'"/>';
    }
  }
  let dots="";
  for(const n of nodes){
    const on=visSet.has(n.hash),isNew=on&&n.stageIndex===stageIdx&&!n.isStart;
    const r=(n.isNotable||n.isStart?Math.max(26,w*0.011):Math.max(16,w*0.007));
    const fill=!on?"#262e33":n.ascendancy?"#dfb87d":isNew?"#8fd4db":"#90b6a1";
    const stroke=selectedNodeHash===n.hash?"#ffffff":"#111517";
    dots+='<circle cx="'+n.x+'" cy="'+n.y+'" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+Math.max(4,r*0.22)+'" data-hash="'+esc(n.hash)+'" style="cursor:pointer"><title>'+esc(n.name)+'</title></circle>';
  }
  return '<svg class="tree-svg" viewBox="'+minX+' '+minY+' '+w+' '+h+'" role="img" aria-label="Passive tree progression">'+lines+dots+'</svg>';
}
function render(){
  renderNav();
  const s=GUIDE.stages[activeStage],checks=loadChecks();
  const doneCount=s.checklist.filter(c=>checks[c.id]).length;
  const maxReg=Math.max(1,GUIDE.passiveTree.totalRegularPoints);
  if(sliderPoints===0) sliderPoints=Math.min(maxReg,s.passiveStep.targetRegularPoints);
  const selNode=GUIDE.passiveTree.nodes.find(n=>n.hash===selectedNodeHash)||GUIDE.passiveTree.nodes.find(n=>n.isNotable&&n.stageIndex<=activeStage)||GUIDE.passiveTree.nodes[0];
  const renderSkill=(g)=>'<div class="skill-card"><div class="skill-head"><strong>'+esc(g.name)+'</strong><small>Lv '+g.requiredLevel+'+ · Gem '+g.gemLevel+' · '+esc(g.mode)+(g.spiritCost?' · '+g.spiritCost+' Spirit':'')+'</small></div><div class="supports">'+(g.supports.length?g.supports.map(sup=>'<span class="sup-chip sup-'+(sup.attribute||'')+'">'+sup.priority+'. '+esc(sup.name)+'</span>').join(""):'<span class="sup-chip">No supports required yet</span>')+'</div><p><small>'+esc(g.acquisitionNote)+'</small></p></div>';
  document.getElementById("stage-view").innerHTML=
    '<section class="box"><h2>'+esc(s.label)+' · Lv '+esc(s.levelRange)+' — '+esc(s.headline)+'</h2><p>'+esc(s.summary)+'</p>'+
    '<div class="pills"><span>Str '+s.attributes.str+'</span><span>Dex '+s.attributes.dex+'</span><span>Int '+s.attributes.int+'</span><span>Spirit '+s.spiritPlan.reserved+'/'+s.spiritPlan.available+' ('+s.spiritPlan.remaining+' free)</span><span>Passives '+s.passiveStep.targetRegularPoints+' reg / '+s.passiveStep.targetAscendancyPoints+' asc</span></div></section>'+
    '<section class="grid2"><article class="box"><h3>Main Skills (Socket Priority)</h3>'+s.mainSkills.map(renderSkill).join("")+'<h3>Utility &amp; Spirit Skills</h3>'+(s.utilitySkills.length?s.utilitySkills.map(renderSkill).join(""):'<p>No utility skill required in this stage.</p>')+'</article>'+
    '<article class="box"><h3>Combat Rotation</h3><div class="toggle-row"><button type="button" class="'+(rotationMode==="mapping"?"active":"")+'" id="rot-map">Mapping</button><button type="button" class="'+(rotationMode==="bossing"?"active":"")+'" id="rot-boss">Bossing</button></div><ol>'+(s.rotations[rotationMode]||[]).map(r=>'<li>'+esc(r)+'</li>').join("")+'</ol>'+
    '<h3>Spirit Reservation Plan</h3><ul>'+(s.spiritPlan.allocations.length?s.spiritPlan.allocations.map(a=>'<li><strong>'+esc(a.skill)+'</strong> ('+a.spirit+' Spirit) — '+esc(a.note)+'</li>').join(""):'<li>0 Spirit reserved in this stage.</li>')+'</ul>'+
    '<h3>Permanent Campaign Rewards</h3><ul>'+s.campaignRewards.map(r=>'<li>'+esc(r)+'</li>').join("")+'</ul></article></section>'+
    '<section class="box"><h3>Interactive Passive Tree ('+(GUIDE.passiveTree.hasOfficialCoordinates?'Official Coordinates':'Fallback layout')+')</h3><p>'+esc(s.passiveStep.focusSummary)+'</p><div class="slider-row"><label for="pt-slider"><strong>Points allocated:</strong> <span id="pt-val">'+sliderPoints+'</span> / '+maxReg+'</label><input id="pt-slider" type="range" min="0" max="'+maxReg+'" value="'+sliderPoints+'"></div>'+renderTreeSvg(activeStage,sliderPoints)+(selNode?'<p><strong>Selected node: '+esc(selNode.name)+'</strong> ('+esc(selNode.id)+') — '+esc((selNode.stats||[]).join(" · ")||"Travel/start connector")+'</p>':'')+'<p><small>Ascendancy order: '+esc(GUIDE.passiveTree.ascendancyOrder.map(a=>a.order+". "+a.name).join(" → ")||"None yet")+'</small></p></section>'+
    '<section class="grid2"><article class="box"><h3>Equipment Priorities by Slot</h3>'+s.equipment.map(eq=>'<p><strong>'+esc(eq.slot)+'</strong>'+(eq.recommendedBases.length?' ('+esc(eq.recommendedBases.join(" / "))+')':'')+': '+esc(eq.priorityMods.join(", "))+'. <small>'+esc(eq.note)+'</small></p>').join("")+'</article>'+
    '<article class="box"><h3>Troubleshooting</h3>'+s.troubleshooting.map(t=>'<p><strong>'+esc(t.symptom)+'</strong> — '+esc(t.fix)+'</p>').join("")+'<h3>Stage Checklist ('+doneCount+'/'+s.checklist.length+')</h3>'+s.checklist.map(c=>'<label class="check-item"><input type="checkbox" data-check="'+esc(c.id)+'" '+(checks[c.id]?'checked':'')+'><span>'+esc(c.text)+'</span></label>').join("")+'</article></section>';
  document.getElementById("rot-map").onclick=()=>{rotationMode="mapping";render();};
  document.getElementById("rot-boss").onclick=()=>{rotationMode="bossing";render();};
  document.getElementById("pt-slider").oninput=(e)=>{sliderPoints=Number(e.target.value);render();};
  document.querySelectorAll("[data-hash]").forEach(el=>el.addEventListener("click",()=>{selectedNodeHash=el.dataset.hash;render();}));
  document.querySelectorAll("[data-check]").forEach(el=>el.addEventListener("change",(e)=>{const m=loadChecks();m[e.target.dataset.check]=e.target.checked;saveChecks(m);render();}));
}
sliderPoints=Math.min(Math.max(1,GUIDE.passiveTree.totalRegularPoints),GUIDE.stages[0].passiveStep.targetRegularPoints);
render();
</script>
</body>
</html>`;
}

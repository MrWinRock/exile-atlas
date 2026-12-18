// Regenerate from the same GGG commit as Blood Mage. Review the diff before publishing.
import blood from "../src/lib/blood-mage.json";
type NodeRecord = {
  id: string;
  name: string;
  x: number;
  y: number;
  ascendancyId?: string;
  isAscendancyStart?: boolean;
  isNotable?: boolean;
  isFree?: boolean;
  stats?: string[];
  out?: string[];
  variantEffects?: { stats?: string[]; grantedSkill?: { typeLine: string } }[];
  grantedSkill?: { typeLine: string; secDescrText: string };
};
type Export = {
  nodes: Record<string, NodeRecord>;
  classes: { name: string; ascendancies?: { name?: string; id: string }[] }[];
};
const response = await fetch(
  "https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/" +
    blood.commit +
    "/data.json",
);
if (!response.ok) throw new Error("GGG export unavailable");
const data: Export = await response.json();
const entries = Object.entries(data.nodes);
const rows = data.classes.flatMap(({ name: base, ascendancies }) =>
  (ascendancies ?? [])
    .filter((a) => a.name)
    .map(({ id, name }) => ({
      base,
      id,
      name,
      count: entries.filter(([, n]) => n.ascendancyId === id).length,
    })),
);
const { commit, revision } = blood;
function extract(base: string, asc: string, label: string) {
  const classIndex = data.classes.findIndex((c) => c.name === base);
  if (
    classIndex < 0 ||
    !rows.some((r) => r.base === base && r.id === asc && r.name === label && r.count > 0)
  )
    throw new Error("Missing ascendancy " + label);
  const nodes = Object.fromEntries(
    entries
      .filter(([, n]) => n.ascendancyId === asc)
      .map(([hash, n]) => {
        const {
          id,
          name,
          x,
          y,
          ascendancyId,
          isAscendancyStart,
          isNotable,
          isFree,
          stats,
          out,
          grantedSkill,
        } = n;
        return [
          hash,
          {
            id,
            name,
            x,
            y,
            ascendancyId,
            isAscendancyStart,
            isNotable,
            isFree,
            stats:
              n.variantEffects?.map(
                (v, i) =>
                  "Choice " +
                  (i + 1) +
                  " · " +
                  [v.grantedSkill?.typeLine, ...(v.stats ?? [])].filter(Boolean).join(" "),
              ) ??
              stats ??
              [],
            out: out ?? [],
            grantedSkill: grantedSkill
              ? { typeLine: grantedSkill.typeLine, secDescrText: grantedSkill.secDescrText }
              : undefined,
          },
        ];
      }),
  );
  return { commit, revision, classIndex, nodes };
}
if (rows.find((r) => r.id === "Witch2")?.count !== Object.keys(blood.nodes).length)
  throw new Error("Review changed ascendancy data before refreshing");
for (const [file, value] of Object.entries({
  "amazon-reference": extract("Huntress", "Huntress1", "Amazon"),
  "deadeye-reference": extract("Ranger", "Ranger1", "Deadeye"),
  "pathfinder-reference": extract("Ranger", "Ranger3", "Pathfinder"),
  "ascendancy-coverage": { commit, revision, rows },
})) {
  await Bun.write(
    new URL("../src/lib/" + file + ".json", import.meta.url),
    JSON.stringify(value, null, 2) + "\n",
  );
}
console.log(
  rows.length,
  rows.filter((r) => !r.count),
);

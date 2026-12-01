export const GROUPS = { real: "real change", alarm: "false alarm", rest: "sample of the rest" };
export const FLAGGED = `${GROUPS.real} and ${GROUPS.alarm}`;

export function kappa(pairs) {
  const n = pairs.length;
  const agreed = pairs.filter(([a, b]) => a === b).length / n;
  const yesA = pairs.filter(([a]) => a === "yes").length / n, yesB = pairs.filter(([, b]) => b === "yes").length / n;
  const chance = yesA * yesB + (1 - yesA) * (1 - yesB);
  return chance === 1 ? null : (agreed - chance) / (1 - chance);
}

export function agreement(key, marks) {
  const said = new Map();
  const problems = [];
  for (const m of marks) {
    if (said.has(m.id)) problems.push(`${m.id} is marked twice`);
    if (m.changed !== "yes" && m.changed !== "no") problems.push(`${m.id}: changed is ${JSON.stringify(m.changed)}, not "yes" or "no"`);
    said.set(m.id, m);
  }
  const known = new Set(key.map((k) => k.id));
  for (const k of key) if (!said.has(k.id)) problems.push(`${k.id} is not marked`);
  for (const id of said.keys()) if (!known.has(id)) problems.push(`${id} is not an item`);
  if (problems.length) throw new Error(`the marks don't cover the items:\n${problems.join("\n")}`);

  const rows = key.map((k) => ({ ...k, marker: said.get(k.id).changed, reason: said.get(k.id).reason }));
  const summary = (name, part) => {
    const both = (a, b) => part.filter((r) => r.label === a && r.marker === b).length;
    const k = kappa(part.map((r) => [r.label, r.marker]));
    const oneValue = new Set(part.map((r) => r.label)).size === 1;
    return {
      group: name, items: part.length, agreed: both("yes", "yes") + both("no", "no"),
      bothChanged: both("yes", "yes"), bothSame: both("no", "no"), onlyCurrentChanged: both("yes", "no"), onlyMarkerChanged: both("no", "yes"),
      kappa: oneValue || k === null ? null : Math.round(k * 1000) / 1000,
      ...(oneValue ? { kappaNote: `every current mark here is "${part[0].label}", so kappa can't be read; the agreed count is the measure` } : {}),
    };
  };
  const groups = Object.values(GROUPS).map((g) => summary(g, rows.filter((r) => r.group === g)));
  const flagged = summary(FLAGGED, rows.filter((r) => r.group !== GROUPS.rest));
  return {
    groups: [...groups, flagged, summary("all", rows)],
    disagreements: rows.filter((r) => r.label !== r.marker).map(({ id, group, label, marker, reason, run, section, checker }) => ({ id, group, current: label, marker, reason, run, section, checker })),
  };
}

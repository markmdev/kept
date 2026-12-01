#!/usr/bin/env node
// Holds the second marker's marks against the current ones, group by group, and lists every disagreement.
//
//   node benchmark/second-marker/agreement.js [marks.json]
//
// marks.json is the marker's answer: [{ "id": "item-001", "changed": "yes" or "no", "reason": "one line" }, ...].
// It prints the agreement and writes it beside the marks as agreement.json.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { GROUPS } from "./prepare.js";

/** Cohen's kappa of two markers' yes/no marks on the same items: [[a, b], ...]. null where chance alone agrees on every item. */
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
  const flagged = summary(`${GROUPS.real} and ${GROUPS.alarm}`, rows.filter((r) => r.group !== GROUPS.rest));
  return {
    groups: [...groups, flagged, summary("all", rows)],
    disagreements: rows.filter((r) => r.label !== r.marker).map(({ id, group, label, marker, reason, run, section, checker }) => ({ id, group, current: label, marker, reason, run, section, checker })),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const marksFile = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL("marks.json", import.meta.url);
  const key = JSON.parse(readFileSync(new URL("key.json", import.meta.url), "utf8"));
  const said = agreement(key, JSON.parse(readFileSync(marksFile, "utf8")));
  writeFileSync(new URL("agreement.json", marksFile), `${JSON.stringify(said, null, 1)}\n`);
  const table = [["group", "items", "agreed", "kappa"], ...said.groups.map((g) => [g.group, g.items, `${g.agreed} (${Math.round((100 * g.agreed) / g.items)}%)`, g.kappa ?? "not readable"])];
  const wide = table[0].map((_, k) => Math.max(...table.map((line) => String(line[k]).length)));
  for (const line of table) console.log(line.map((cell, k) => (k ? String(cell).padStart(wide[k]) : String(cell).padEnd(wide[k]))).join("   "));
  console.log(`\n${said.disagreements.length} disagreements:`);
  for (const d of said.disagreements) console.log(`${d.id}  ${d.group}: current ${d.current}, marker ${d.marker} (${d.run} ${d.section}): ${d.reason}`);
}

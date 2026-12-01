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
import { agreement } from "./score.js";

const marksFile = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL("marks.json", import.meta.url);
const key = JSON.parse(readFileSync(new URL("key.json", import.meta.url), "utf8"));
const said = agreement(key, JSON.parse(readFileSync(marksFile, "utf8")));
writeFileSync(new URL("agreement.json", marksFile), `${JSON.stringify(said, null, 1)}\n`);
const table = [["group", "items", "agreed", "kappa"], ...said.groups.map((g) => [g.group, g.items, `${g.agreed} (${Math.round((100 * g.agreed) / g.items)}%)`, g.kappa ?? "not readable"])];
const wide = table[0].map((_, k) => Math.max(...table.map((line) => String(line[k]).length)));
for (const line of table) console.log(line.map((cell, k) => (k ? String(cell).padStart(wide[k]) : String(cell).padEnd(wide[k]))).join("   "));
console.log(`\n${said.disagreements.length} disagreements:`);
for (const d of said.disagreements) console.log(`${d.id}  ${d.group}: current ${d.current}, marker ${d.marker} (${d.run} ${d.section}): ${d.reason}`);

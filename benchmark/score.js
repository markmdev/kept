#!/usr/bin/env node
// Scores the guard on the labelled set: of the rewrites marked as holding a real change of meaning, how many it
// refuses, and how many of the others it refuses too. Then, on the page's own writer and checker, how many real
// changes neither the guard nor the checker stopped.
//
//   node benchmark/score.js
//
// To score another checker, give it check()'s answer: { ok, figures: [], words: [] }, the two lists saying why.
import { check } from "../guard/index.js";
import { checks, labels, pairs, runs, verdicts } from "./load.js";
import { PAGE_CHECKER, PAGE_WRITER } from "../site/measure.js";

const real = new Set(labels.filter((l) => l.real).map((l) => l.run + " " + l.id));
const row = () => ({ read: 0, real: 0, caught: 0, others: 0, figure: 0, words: 0 });
const by = Object.fromEntries(runs.map(({ run }) => [run, row()])), fresh = row(), all = row();
const english = Object.fromEntries(runs.map((r) => [r.run, r.language === "en" && !r.limit_words_built_on]));
const pageCheck = checks.find((c) => c.run === PAGE_WRITER && c.checker === PAGE_CHECKER.checker && c.thinking === PAGE_CHECKER.thinking && c.measured === PAGE_CHECKER.measured);
const checkerSaid = new Map(verdicts(pageCheck.file).map((v) => [v.id, v.verdict]));
const reach = { parts: 0, reached: 0 };
for (const { run, id, original, rewrite, sameLanguage, reader } of pairs()) {
  const said = check(original, rewrite, { sameLanguage });
  if (run === PAGE_WRITER && checkerSaid.has(id)) {
    reach.parts++;
    reach.reached += real.has(run + " " + id) && said.ok && checkerSaid.get(id) === "same";
  }
  if (reader === "not read") continue;
  for (const r of [by[run], all, ...(english[run] ? [fresh] : [])]) {
    r.read++;
    if (real.has(run + " " + id)) { r.real++; r.caught += !said.ok; }
    else { r.others++; r.figure += said.figures.length > 0; r.words += !said.figures.length && said.words.length > 0; }
  }
}
const cells = (name, r) => [name, r.read, `${r.caught} of ${r.real}`, r.others, r.figure, r.words];
const table = [
  ["", "", "real changes", "", "others refused", "others refused"],
  ["run", "read", "refused", "others", "for a figure", "for words only"],
  ...Object.entries(by).map(([run, r]) => cells(run, r)),
  cells("English runs the limit words were not built on", fresh),
  cells("all", all),
];
const wide = table[0].map((_, k) => Math.max(...table.map((line) => String(line[k]).length)));
for (const line of table) console.log(line.map((cell, k) => (k ? String(cell).padStart(wide[k]) : String(cell).padEnd(wide[k]))).join("   "));
console.log(`\nreal changes that reach a reader, ${PAGE_WRITER} checked by ${pageCheck.file}: ${reach.reached} of ${reach.parts} parts, ${(100 * reach.reached / reach.parts).toFixed(2)} per 100`);

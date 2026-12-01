#!/usr/bin/env node
// Scores the guard on the labelled set: of the rewrites marked as holding a real change of meaning, how many it
// refuses, and how many of the others it refuses too. Then, on the page's own writer and checker, how many real
// changes neither the guard nor the checker stopped.
//
//   node benchmark/score.js
//
// It also writes benchmark/reading.json: the reading level of every original, rewrite and shown version, and prints
// the medians.
//
// To score another checker, give it check()'s answer: { ok, figures: [], words: [] }, the two lists saying why.
import { check } from "../guard/index.js";
import { checks, labels, pairs, rewritesOf, runs, sections, verdicts } from "./load.js";
import { PAGE_CHECKER, PAGE_WRITER, PAGE_WRITER_ES } from "../site/measure.js";
import { writeFileSync } from "node:fs";
import { asFile, reading } from "./reading.js";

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

const isPageChecker = (c) => c.checker === PAGE_CHECKER.checker && c.thinking === PAGE_CHECKER.thinking && c.measured === PAGE_CHECKER.measured;
const spanishRuns = new Set(runs.filter((r) => r.language === "es").map((r) => r.run));
const spanishChecks = checks.filter((c) => spanishRuns.has(c.run) && isPageChecker(c));
const esCaught = { caught: 0, real: 0, alarms: 0, others: 0 };
for (const c of spanishChecks) for (const v of verdicts(c.file)) {
  if (real.has(c.run + " " + v.id)) { esCaught.real++; esCaught.caught += v.verdict === "changed"; }
  else { esCaught.others++; esCaught.alarms += v.verdict === "changed"; }
}
console.log(`spanish rewrites, the page's checker on ${spanishChecks.length} marked runs: caught ${esCaught.caught} of ${esCaught.real} real changes, refused ${esCaught.alarms} of ${esCaught.others} others`);
const esCheck = checks.find((c) => c.run === PAGE_WRITER_ES && isPageChecker(c));
const esSaid = new Map(verdicts(esCheck.file).map((v) => [v.id, v.verdict]));
const esSetup = { parts: 0, shown: 0, code: 0, checker: 0, none: 0 };
for (const r of rewritesOf(PAGE_WRITER_ES)) {
  const s = sections[r.id];
  esSetup.parts++;
  if (!check(`${s.heading}\n${s.text}`, r.text, { sameLanguage: false }).ok) esSetup.code++;
  else if (!esSaid.get(r.id)) esSetup.none++;
  else if (esSaid.get(r.id) === "changed") esSetup.checker++;
  else esSetup.shown++;
}
console.log(`spanish set-up, ${PAGE_WRITER_ES} checked by ${esCheck.file} (not marked): ${esSetup.shown} of ${esSetup.parts} parts shown, ${esSetup.code} refused by the code, ${esSetup.checker} by the checker, ${esSetup.none} with no verdict`);

const level = reading();
writeFileSync(new URL("reading.json", import.meta.url), asFile(level));
const levels = [
  ["", "", "original", "original", "rewrite", "shown", "shown"],
  ["run", "parts", "FK grade", "reading ease", "FK grade or FH", "FK grade or FH", "parts rewritten"],
  ...level.medians.map((m) => [m.run, m.parts, m.original.grade, m.original.ease, m.rewrite.grade ?? m.rewrite.fernandezHuerta, m.shown?.grade ?? m.shown?.fernandezHuerta ?? "", m.shown?.rewritten ?? ""]),
];
const across = levels[0].map((_, k) => Math.max(...levels.map((line) => String(line[k]).length)));
console.log("\nreading level, medians: Flesch-Kincaid grade for English (lower is easier), Fernández Huerta for Spanish and Flesch reading ease for the English originals (0 to 100, higher is easier); every part is in benchmark/reading.json\n");
for (const line of levels) console.log(line.map((cell, k) => (k ? String(cell).padStart(across[k]) : String(cell).padEnd(across[k]))).join("   "));

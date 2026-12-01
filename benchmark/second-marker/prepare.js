#!/usr/bin/env node
// Picks the items of the blind second marking from the 441 rewrites the page's checker read, and writes items.json
// (for the marker) and key.json (never for the marker).
//
//   node benchmark/second-marker/prepare.js
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { PAGE_CHECKER } from "../../site/measure.js";
import { checks, labels, runs, sections, verdicts } from "../load.js";

export const SEED = 20261201;
export const SAMPLE = 100;
export const GROUPS = { real: "real change", alarm: "false alarm", rest: "sample of the rest" };

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, next) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const rewriteOf = (run, id) => JSON.parse(readFileSync(new URL(`../rewrites/${run}.json`, import.meta.url), "utf8")).find((r) => r.id === id).text;

export function prepare() {
  const real = new Set(labels.filter((l) => l.real).map((l) => `${l.run} ${l.id}`));
  const english = new Set(runs.filter((r) => r.language === "en").map((r) => r.run));
  const read = checks.filter((c) => english.has(c.run) && c.checker === PAGE_CHECKER.checker && c.thinking === PAGE_CHECKER.thinking && c.measured === PAGE_CHECKER.measured);
  const all = read.flatMap((c) => verdicts(c.file).map((v) => {
    const isReal = real.has(`${c.run} ${v.id}`);
    return { run: c.run, section: v.id, checker: v.verdict, group: isReal ? GROUPS.real : v.verdict === "changed" ? GROUPS.alarm : GROUPS.rest, label: isReal ? "yes" : "no" };
  }));
  const next = random(SEED);
  const chosen = [
    ...all.filter((p) => p.group !== GROUPS.rest),
    ...shuffle(all.filter((p) => p.group === GROUPS.rest), next).slice(0, SAMPLE),
  ];
  const order = shuffle(chosen, next).map((p, n) => ({ id: `item-${String(n + 1).padStart(3, "0")}`, ...p }));
  const originalOf = ({ heading, text }) => (heading ? `## ${heading}\n\n${text}` : text);
  return {
    items: order.map(({ id, run, section }) => ({ id, original: originalOf(sections[section]), rewrite: rewriteOf(run, section) })),
    key: order.map(({ id, group, label, run, section, checker }) => ({ id, group, label, run, section, checker })),
  };
}

export const asFile = (rows) => `[\n${rows.map((r) => "  " + JSON.stringify(r)).join(",\n")}\n]\n`;

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { items, key } = prepare();
  writeFileSync(new URL("items.json", import.meta.url), asFile(items));
  writeFileSync(new URL("key.json", import.meta.url), asFile(key));
  const count = (g) => key.filter((k) => k.group === g).length;
  console.log(`${items.length} items: ${Object.values(GROUPS).map((g) => `${count(g)} ${g}`).join(", ")}. Seed ${SEED}.`);
  console.log("Give the marker benchmark/second-marker/INSTRUCTIONS.md and items.json only.");
}

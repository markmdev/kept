import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asFile, prepare } from "../benchmark/second-marker/prepare.js";
import { GROUPS, agreement, kappa } from "../benchmark/second-marker/score.js";
import { render } from "../site/results.js";
import { measure } from "../site/measure.js";

const committed = (name) => readFileSync(new URL(`../benchmark/second-marker/${name}`, import.meta.url), "utf8");

test("the marker's items are the seeded selection and carry nothing but the two texts", () => {
  const { items, key } = prepare();
  assert.equal(committed("items.json"), asFile(items));
  assert.equal(committed("key.json"), asFile(key));
  for (const item of items) assert.deepEqual(Object.keys(item), ["id", "original", "rewrite"]);
  assert.deepEqual(items.map((i) => i.id), key.map((k) => k.id));
  assert.deepEqual(Object.values(GROUPS).map((g) => key.filter((k) => k.group === g).length), [53, 66, 100]);
});

test("Cohen's kappa of a table counted by hand", () => {
  const pairs = [...Array(8).fill(["yes", "yes"]), ...Array(7).fill(["no", "no"]), ...Array(2).fill(["yes", "no"]), ...Array(3).fill(["no", "yes"])];
  assert.equal(kappa(pairs), 0.5);
  assert.equal(kappa(Array(5).fill(["yes", "yes"])), null);
});

test("every disagreement is listed, and marks that miss an item are refused", () => {
  const key = [
    { id: "item-001", group: GROUPS.real, label: "yes" },
    { id: "item-002", group: GROUPS.alarm, label: "no" },
    { id: "item-003", group: GROUPS.rest, label: "no" },
  ];
  const marks = [{ id: "item-001", changed: "yes", reason: "a" }, { id: "item-002", changed: "yes", reason: "b" }, { id: "item-003", changed: "no", reason: "c" }];
  assert.deepEqual(agreement(key, marks).disagreements.map((d) => [d.id, d.current, d.marker, d.reason]), [["item-002", "no", "yes", "b"]]);
  assert.throws(() => agreement(key, marks.slice(1)), /item-001 is not marked/);
});

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const said = () => agreement(json("benchmark/second-marker/key.json"), json("benchmark/second-marker/marks.json"));

test("the committed marks cover all 219 items, and agreement.json is what the command writes from them", () => {
  const marks = json("benchmark/second-marker/marks.json");
  assert.equal(marks.length, 219);
  assert.deepEqual(said(), json("benchmark/second-marker/agreement.json"));
  const folder = mkdtempSync(join(tmpdir(), "second-marker-"));
  copyFileSync(new URL("../benchmark/second-marker/marks.json", import.meta.url), join(folder, "marks.json"));
  execFileSync(process.execPath, [new URL("../benchmark/second-marker/agreement.js", import.meta.url).pathname, join(folder, "marks.json")]);
  assert.equal(readFileSync(join(folder, "agreement.json"), "utf8"), committed("agreement.json"));
});

test("the results page shows the second marking's table and the counts behind its reading", () => {
  const runs = json("benchmark/runs.json"), unmarked = json("benchmark/unmarked.json"), checks = json("benchmark/checks.json"), sections = json("benchmark/sections.json");
  const m = measure({
    sections, runs, unmarked, labels: json("benchmark/labels.json"), checks,
    rewrites: Object.fromEntries([...runs, ...unmarked].map((r) => [r.run, json(`benchmark/rewrites/${r.run}.json`)])),
    verdicts: Object.fromEntries(checks.map((c) => [c.file, json(`benchmark/checks/${c.file}.json`)])),
  });
  const html = render(m, sections, json("benchmark/reading.json"), said());
  const part = html.slice(html.indexOf('id="second-marking"'), html.indexOf("Check them yourself"));
  const rows = [...part.matchAll(/<tr[^>]*><td>([^<]+)<\/td><td class="n">(\d+)<\/td><td class="n">([^<]+)<\/td><td class="n">(\d+)<\/td><td class="n">([^<]+)<\/td><\/tr>/g)].map((r) => r.slice(1));
  assert.deepEqual(rows, [
    ["Real changes", "53", "52 of 53 · 98%", "52", "not readable"],
    ["False alarms", "66", "15 of 66 · 23%", "51", "not readable"],
    ["Sample of the rest", "100", "88 of 100 · 88%", "12", "not readable"],
    ["Real changes and false alarms", "119", "67 of 119 · 56%", "103", "0.191"],
    ["All", "219", "155 of 219 · 71%", "115", "0.43"],
  ]);
  assert.match(part, /confirmed 52 of 53/);
  assert.match(part, /it called 51 real changes of meaning/);
});

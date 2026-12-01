import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { agreement, kappa } from "../benchmark/second-marker/agreement.js";
import { GROUPS, asFile, prepare } from "../benchmark/second-marker/prepare.js";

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

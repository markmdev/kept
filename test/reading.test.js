import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { asFile, reading } from "../benchmark/reading.js";
import { english, spanish } from "../reading/level.js";

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.0001, `${actual} is not ${expected}`);
const byHand = (sentences) => {
  const words = sentences.flatMap((s) => s.split(" "));
  return [sentences.length, words.length, words.reduce((n, w) => n + w.split("-").length, 0)];
};

test("Flesch-Kincaid grade of an English passage, counted by hand", () => {
  const said = english("You can get Carer’s Allowance if you care for someone.\nYou must spend at least 35 hours a week caring for them.");
  const counted = byHand(["You can get Car-er's Al-low-ance if you care for some-one", "You must spend at least hours a week car-ing for them"]);
  assert.deepEqual(counted, [2, 21, 26]);
  assert.deepEqual([said.sentences, said.words, said.syllables], counted);
  near(said.grade, 3.1145);
});

test("Fernández Huerta of a Spanish passage, counted by hand", () => {
  const said = spanish("Puede recibir dinero si cuida a otra persona. Debe cuidarla al menos 35 horas a la semana.");
  const counted = byHand(["Pue-de re-ci-bir di-ne-ro si cui-da a o-tra per-so-na", "De-be cui-dar-la al me-nos ho-ras a la se-ma-na"]);
  assert.deepEqual(counted, [2, 16, 32]);
  assert.deepEqual([said.sentences, said.words, said.syllables], counted);
  near(said.fernandezHuerta, 78.68);
});

test("benchmark/reading.json holds the reading level the scoring command computes now", () => {
  assert.equal(readFileSync(new URL("../benchmark/reading.json", import.meta.url), "utf8"), asFile(reading()));
});

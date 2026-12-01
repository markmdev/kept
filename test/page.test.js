import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reading } from "../site/reading.js";
import { claro, claroPage } from "../site/claro.js";
import { guideOf, kept } from "../site/main.js";
import { startPage } from "../site/page.js";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

// WHY: the page renders into a browser document; a few named elements that keep what the page writes are all it touches here.
function fakeDocument() {
  const elements = new Map();
  const clicks = [];
  const element = () => ({ innerHTML: "", textContent: "", lang: "", dataset: {}, open: false, showModal() { this.open = true; }, close() { this.open = false; }, querySelector: () => null });
  globalThis.document = {
    title: "",
    body: { className: "" },
    querySelector: (selector) => elements.get(selector) ?? elements.set(selector, element()).get(selector),
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: (type, listener) => { if (type === "click") clicks.push(listener); },
  };
  globalThis.location = { search: "" };
  globalThis.matchMedia = () => ({ matches: true });
  const click = (dataset) => clicks.forEach((listener) => listener({ target: { closest: () => ({ id: "", disabled: false, classList: { contains: () => false }, dataset }) }, preventDefault() {} }));
  return { $: (selector) => globalThis.document.querySelector(selector), click };
}

const langs = (html, open) => [...html.matchAll(new RegExp(`${open}(?=[ >])([^>]*)>`, "g"))].map((m) => /lang="(\w+)"/.exec(m[1])?.[1] ?? null);

test("Claro's English guidance is marked as English under its Spanish controls, before a read and in a held part", async () => {
  const { $ } = fakeDocument();
  await startPage({ ...claro, load: async () => claroPage(read("second/irs-simple-ira.json")) });
  assert.deepEqual([$("#guide").lang, $("#title").lang], ["en", "en"]);
  const before = $("#parts").innerHTML;
  assert.deepEqual(new Set(langs(before, '<div class="words"')), new Set(["en"]));
  assert.deepEqual(new Set(langs(before, "<h2")), new Set(["en"]));
  const run = reading.start("es", ["s1"]);
  reading.hold("s1", "No hay respuesta a tiempo.", run);
  const held = /<section class="part held[^"]*" id="s1">[\s\S]*?<\/section>/.exec($("#parts").innerHTML)[0];
  assert.deepEqual(langs(held, '<div class="words"'), ["en"]);
  assert.doesNotMatch($("#way").innerHTML, /lang="en"/);
});

test("Kept's Compare marks the original column English and a Spanish rewrite's column Spanish, and leaves its labels in the page's language", async () => {
  const { $, click } = fakeDocument();
  const carers = guideOf(read("benchmark/pages.json").find((g) => g.path === "carers-allowance/eligibility"), true);
  await startPage({ ...kept, load: async () => carers, wire: undefined });
  const run = reading.start("es", ["s5"]);
  assert.equal(reading.proposeRewrite("s5", "Si su State Pension es de más de £86.45 a la semana, no recibirá ningún pago de Carer's Allowance. Sus pagos de Pension Credit aumentarán.", run).ok, true);
  assert.equal(reading.getRewrite("s5", "checker", run).ok, true);
  assert.equal(reading.recordCheck("s5", "same", [], "checker").ok, true);
  click({ compare: "s5" });
  const compared = /<section class="part plain open" id="s5">[\s\S]*?<\/section>/.exec($("#parts").innerHTML)[0];
  const rows = compared.split('<div class="row').slice(1);
  assert.deepEqual([langs(rows[0], '<div class="o"'), langs(rows[0], '<div class="p"')], [[null], [null]]);
  for (const row of rows.slice(1)) assert.deepEqual([langs(row, '<div class="o"'), langs(row, '<div class="p"')], [["en"], ["es"]]);
});

test("a rewrite that returns Claro's English unchanged, with or without its heading, shows the same reading grade as the original", async () => {
  const { $ } = fakeDocument();
  await startPage({ ...claro, load: async () => claroPage(read("second/irs-simple-ira.json")) });
  const s0 = reading.sections.get("s0");
  assert.equal(s0.heading, "Withdrawals from SIMPLE IRAs");
  for (const rewrite of [s0.text, `${s0.heading}\n${s0.text}`, `## ${s0.heading}\n\n${s0.text}`]) {
    const run = reading.start("plain", ["s0"]);
    assert.equal(reading.proposeRewrite("s0", rewrite, run).ok, true);
    assert.equal(reading.getRewrite("s0", "checker", run).ok, true);
    assert.equal(reading.recordCheck("s0", "same", [], "checker").ok, true);
    const [, before, after] = /<p class="level">[^<]*<b>([\d.]+) → ([\d.]+)<\/b>/.exec($("#parts").innerHTML);
    assert.equal(after, before, rewrite.slice(0, 40));
  }
});

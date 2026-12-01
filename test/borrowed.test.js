import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AgentNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { reading } from "../site/reading.js";
import { BorrowedReplay, handBack, requestFor } from "../site/borrowed.js";
import { medicarePage } from "../site/medicare.js";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const borrowed = new AgentNetwork(read("plain_words.network.json"), "plain_words");
const page = medicarePage(read("benchmark/sections.json"));

const call = (name, args) => ({ content: "", toolCalls: [{ id: `t-${Math.random()}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const between = (text, tag) => new RegExp(`<${tag}>\\n?([\\s\\S]*?)\\n?</${tag}>`).exec(text)[1];

class Scripted {
  constructor({ rewrite, verdict = { verdict: "same", problems: [] }, original = (o) => o, checks = 1 }) {
    Object.assign(this, { rewrite, verdict, original, checks });
  }

  async chat({ messages, tools = [] }) {
    const request = String(messages.find((m) => m.role === "user").content);
    const asked = messages.filter((m) => m.role === "assistant").length;
    if (!tools.length) return { content: JSON.stringify(this.verdict), toolCalls: [] };
    if (asked >= this.checks) return { content: "done", toolCalls: [] };
    const id = /Section (s\d+)/.exec(request)[1];
    return call("condition_checker", { request: `Section ${id}.\n<original>\n${this.original(between(request, "original"))}\n</original>\n<rewrite>\n${this.rewrite}\n</rewrite>` });
  }
}

async function borrow(id, model, style = "es") {
  const trace = new TraceBus();
  const ctx = { network: borrowed, manifest: read("agent-manifest.json"), baseOrigin: "https://kept.test", displayOrigin: "kept.test", trace, isTop: false, frontMan: "plain_writer", history: [], llm: model };
  const run = reading.start(style, [id]);
  await runAgent(ctx, "plain_writer", requestFor(reading, id, style), null, []);
  handBack(reading, id, trace.events, run);
  return reading.sections.get(id);
}

const S3_SPANISH = "- En general, no tendrá que pagar una multa de la Part D si:\n\n- Tiene cobertura acreditable de medicamentos (cobertura similar en valor a la Part D) O\n- Califica para Extra Help\n\n- Pagará un 1% adicional por cada mes (eso es 12% al año) si:\n\n- No se une a un plan de medicamentos de Medicare cuando obtiene Medicare por primera vez.\n- Pasa 63 días o más sin cobertura acreditable de medicamentos.\n\n- También puede pagar una prima más alta según sus ingresos.\n- Después de unirse a un plan de medicamentos de Medicare, el plan le dirá si tiene que pagar una multa y cuál será su prima.\n¿Qué pasa si no estoy de acuerdo con la multa de la Part D?\n\nEjemplo:\nSi esperó 14 meses después de ser elegible para Medicare para unirse a un plan de medicamentos de Medicare, y no tenía cobertura acreditable de medicamentos, tendrá que pagar una multa del 14% además de la prima mensual de su plan.\n\n- La multa proviene de la \"prima base nacional del beneficiario\" ($38.99 en 2026).\n- La prima base nacional del beneficiario cambia cada año, por lo que su multa también puede cambiar cada año. Esta multa mensual se agrega mientras tenga cobertura de medicamentos de Medicare, incluso si cambia de plan.\n\nEn 2026:\n\n$38.99 (prima base nacional del beneficiario de 2026)\nX   0.14 (multa del 14%)\n\n$5.46 (redondeado a los $0.10 más cercanos = $5.50)\n$5.50 será su multa mensual para 2026. Esta cantidad se agrega a la prima mensual de su plan para 2026.";

test("a borrowed rewrite reaches the page only after this page's own guard and the borrowed checker's 'same'", async () => {
  reading.load(page);
  const s3 = await borrow("s3", new Scripted({ rewrite: S3_SPANISH }));
  assert.deepEqual([s3.state, s3.rewrite], ["plain", S3_SPANISH]);
});

test("this page's guard refuses a borrowed rewrite that loses a limit, even when the borrowed checker says 'same'", async () => {
  reading.load(page);
  const s3 = await borrow("s3", new Scripted({ rewrite: S3_SPANISH.replace("63 días o más", "63 días") }));
  assert.deepEqual([s3.state, s3.held.by], ["held", "code"]);
  assert.match(s3.held.reasons.join(" "), /beside 63d is gone/);
});

test("a borrowed checker's 'changed' keeps the original words and its quoted differences", async () => {
  reading.load(page);
  const problems = [{ original: "Go 63 days or more without creditable drug coverage.", rewrite: "Pasa 63 días o más sin cobertura." }];
  const s3 = await borrow("s3", new Scripted({ rewrite: S3_SPANISH, verdict: { verdict: "changed", problems } }));
  assert.deepEqual([s3.state, s3.held.by, s3.held.problems], ["held", "checker", problems]);
});

test("a verdict on words that aren't this page's doesn't count", async () => {
  reading.load(page);
  const s3 = await borrow("s3", new Scripted({ rewrite: S3_SPANISH, original: (o) => o.replace("63 days or more", "63 days") }));
  assert.deepEqual([s3.state, s3.held.by], ["held", "code"]);
  assert.match(s3.held.reasons[0], /aren’t this page’s/);
});

test("a borrowed writer that asks for two checks, or none, gets nothing onto the page", async () => {
  reading.load(page);
  assert.equal((await borrow("s3", new Scripted({ rewrite: S3_SPANISH, checks: 2 }))).state, "held");
  reading.load(page);
  assert.equal((await borrow("s3", new Scripted({ rewrite: S3_SPANISH, checks: 0 }))).state, "held");
});

test("an unreadable verdict leaves the part unchecked, in its original words", async () => {
  reading.load(page);
  const model = new Scripted({ rewrite: S3_SPANISH });
  model.verdict = "looks fine to me";
  const s3 = await borrow("s3", model);
  assert.deepEqual([s3.state, s3.held.by], ["held", "unchecked"]);
});

test("a recorded borrowed run replays through the same agents and this page's checks", async () => {
  reading.load(page);
  const recording = new Map([["s3", { text: S3_SPANISH, writeSeconds: 0, verdict: "same", problems: [], checkSeconds: 0 }]]);
  const s3 = await borrow("s3", new BorrowedReplay(recording, { speed: 0 }));
  assert.equal(s3.state, "plain");
});

test("Claro's recorded live Spanish run shows the three parts its checker passed and keeps the one it never checked", async () => {
  const live = read("benchmark/live/claro-es-2026-12-01.json");
  const recording = new Map(live.sections.map((s) => [s.id, s]));
  const states = {};
  for (const id of recording.keys()) {
    reading.load(page);
    const part = await borrow(id, new BorrowedReplay(recording, { speed: 0 }));
    states[id] = part.state === "held" ? `held/${part.held.by}` : part.state;
  }
  assert.deepEqual(states, { s0: "plain", s1: "plain", s2: "plain", s3: "held/unchecked" });
});

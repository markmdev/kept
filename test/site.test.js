import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { check } from "../guard/index.js";
import { registerActions } from "../site/actions.js";
import { reading } from "../site/reading.js";
import { RECORDED, ReplayModel, loadRecording } from "../site/replay.js";

const BASE = "http://127.0.0.1:8811";
const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const manifest = read("agent-manifest.json");
const network = new AgentNetwork(read("kept.network.json"), "kept");
const sections = read("benchmark/sections.json");

function pageOf(path) {
  const rows = sections.filter((s) => s.id.startsWith(`${path}#`));
  return { path, title: rows[0].title, source: rows[0].source, sections: rows.map((s) => ({ id: `s${s.id.split("#")[1]}`, source: s.id, heading: s.heading, text: s.text })) };
}

async function agents(model) {
  const actions = new ActionRegistry();
  registerActions({ register: (definition) => actions.register({ base: BASE, network: "kept" }, definition) });
  const ctx = { network, manifest, actions, baseOrigin: BASE, displayOrigin: "127.0.0.1:8811", trace: new TraceBus(), isTop: true, frontMan: network.findFrontMan(), history: [], llm: model, confirmWebsiteActions: async () => true };
  return (request) => runAgent(ctx, ctx.frontMan, request, null, []);
}

async function replay(path, name) {
  const page = pageOf(path);
  reading.load(page);
  const recording = await loadRecording(name, page, async (file) => read(file));
  const ask = await agents(new ReplayModel(recording, { speed: 0 }));
  reading.start("plain");
  const answers = {};
  for (const id of reading.sections.keys()) answers[id] = (await ask(`Section ${id}. Style: plain English.`)).text;
  return answers;
}

const states = () => Object.fromEntries([...reading.sections].map(([id, s]) => [id, s.state]));

test("the sponsor's recorded default run: the code refuses 'at least 35 hours', the second agent refuses the shared-care rule", async () => {
  const answers = await replay("carers-allowance/eligibility", "default-14-nov");
  assert.deepEqual(states(), { s0: "plain", s1: "held", s2: "held", s3: "plain", s4: "plain", s5: "plain" });
  assert.deepEqual(answers, { s0: "plain", s1: "held", s2: "held", s3: "plain", s4: "plain", s5: "plain" });
  assert.equal(reading.sections.get("s2").held.by, "code");
  assert.deepEqual(reading.sections.get("s2").held.reasons, ["'at least' beside 35h is gone"]);
  assert.equal(reading.sections.get("s1").held.by, "checker");
  assert.match(reading.sections.get("s1").held.problems[0].original, /and the other carer is already claiming/);
});

test("the recorded Haiku and Sonnet run puts every part of the carer's page in plain English", async () => {
  await replay("carers-allowance/eligibility", "haiku-sonnet-15-nov");
  assert.deepEqual(new Set(Object.values(states())), new Set(["plain"]));
});

test("on every measured GOV.UK page, a replayed part is shown only when the guard and the recorded checker both passed it", async () => {
  const pages = [...new Set(sections.filter((s) => !s.id.startsWith("medicare/")).map((s) => s.id.split("#")[0]))];
  let shown = 0, held = 0;
  for (const name of Object.keys(RECORDED)) {
    const checks = new Map(read(`benchmark/checks/${RECORDED[name].checker}.json`).map((c) => [c.id, c.verdict]));
    const rewrites = new Map(read(`benchmark/rewrites/${RECORDED[name].writer}.json`).map((r) => [r.id, r.text]));
    for (const path of pages) {
      await replay(path, name);
      for (const section of reading.sections.values()) {
        const original = section.heading ? `${section.heading}\n${section.text}` : section.text;
        const guarded = check(original, (section.heading ? `${section.heading}\n` : "") + rewrites.get(section.source)).ok;
        const expected = guarded && checks.get(section.source) === "same" ? "plain" : "held";
        assert.equal(section.state, expected, `${name} ${section.source}`);
        if (expected === "plain") shown++;
        else held++;
      }
    }
  }
  assert.equal(shown + held, 182);
});

test("a writer can't get a damaged rewrite onto the page, can't try twice, and can't pass its own rewrite", async () => {
  reading.load(pageOf("carers-allowance/eligibility"));
  reading.start("plain");
  const damaged = reading.proposeRewrite("s4", "You cannot get the full Carer's Allowance and your State Pension together. If your pension is £86.54 a week or more, you will not get a Carer's Allowance payment. If it is less than £86.45 a week, you'll get a payment to make up the difference.");
  assert.equal(damaged.ok, false);
  assert.equal(reading.sections.get("s4").state, "held");
  assert.equal(reading.proposeRewrite("s4", "If your pension is £86.45 a week or more, you will not get a Carer's Allowance payment.").ok, false);
  assert.equal(reading.sections.get("s4").state, "held");

  const honest = reading.proposeRewrite("s5", "If your State Pension is more than £86.45 a week, you will not get a Carer's Allowance payment. Your Pension Credit payments will go up instead.");
  assert.equal(honest.ok, true);
  assert.equal(reading.recordCheck("s5", "same", []).ok, false);
  assert.equal(reading.sections.get("s5").state, "checking");
  assert.equal(reading.getRewrite("s5").ok, true);
  assert.equal(reading.recordCheck("s5", "same", []).ok, true);
  assert.equal(reading.sections.get("s5").state, "plain");
  assert.equal(reading.proposeRewrite("s5", "Anything at all.").ok, false);
});

test("a part the agents never finish keeps its original words, and a late answer from an old run changes nothing", () => {
  reading.load(pageOf("carers-allowance/eligibility"));
  const run = reading.start("plain");
  reading.settle("s3", run, { by: "slow", message: "slow" });
  assert.equal(reading.sections.get("s3").state, "held");
  const next = reading.start("plain");
  reading.settle("s3", run, { by: "slow", message: "slow" });
  assert.equal(reading.sections.get("s3").state, "writing");
  assert.notEqual(run, next);
});

test("a Spanish rewrite is held to the figures and limit words but not to English duty words", () => {
  reading.load(pageOf("carers-allowance/eligibility"));
  reading.start("es");
  const said = reading.proposeRewrite("s2", "Debe dedicar 35 horas a la semana a cuidar a alguien. Esto puede incluir:\n\n- ayudar a lavar y cocinar\n- llevar a la persona al médico\n- ayudar con tareas de la casa, como pagar facturas y hacer la compra");
  assert.equal(said.ok, false);
  assert.match(said.reasons.join(" "), /'at least' beside 35h is gone/);
  assert.equal(reading.proposeRewrite("s4", "No puede recibir la cantidad completa de Carer's Allowance y su State Pension a la vez.\n\nSi su pensión es de £86.45 a la semana o más, no recibirá ningún pago de Carer's Allowance.\n\nSi su pensión es de menos de £86.45 a la semana, recibirá un pago de Carer's Allowance para cubrir la diferencia.").ok, true);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { Engine } from "../runtime/engine.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { check } from "../guard/index.js";
import { registerActions, watchCallers } from "../site/actions.js";
import { reading } from "../site/reading.js";
import { RECORDED, ReplayModel, loadRecording } from "../site/replay.js";
import { guideOf, kept } from "../site/main.js";
import { MEASURED } from "../site/page.js";
import { addressProblem, guideFromContent, pathOf, sectionsFromHtml } from "../site/govuk.js";
import { ATTACKS, ObedientWriter, plan } from "../site/attack.js";
import { PAGE_CHECKER, PAGE_WRITER, measure } from "../site/measure.js";
import { render } from "../site/results.js";
import { agreement } from "../benchmark/second-marker/score.js";
import { execFileSync } from "node:child_process";

const BASE = "http://127.0.0.1:8811";
const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const manifest = read("agent-manifest.json");
const network = new AgentNetwork(read("kept.network.json"), "kept");
const sections = read("benchmark/sections.json");
const guides = read("benchmark/pages.json");
const secondMarking = () => agreement(read("benchmark/second-marker/key.json"), read("benchmark/second-marker/marks.json"));

function pageOf(path) {
  return guideOf(guides.find((g) => g.path === path), true);
}

function keptEngine(model) {
  const engine = new Engine({ originUrl: BASE });
  engine.top = { network, base: BASE, manifest, llm: model };
  registerActions({ register: (definition) => engine.actions.register({ base: BASE, network: "kept" }, definition) });
  watchCallers(engine.trace);
  return (id, style = "plain") => kept.read(engine, id, style, new AbortController().signal);
}

async function replay(path, name) {
  const page = pageOf(path);
  reading.load(page);
  const recording = await loadRecording(name, page, async (file) => read(file));
  const readPart = keptEngine(new ReplayModel(recording, { speed: 0 }));
  const run = reading.start("plain", [...recording.keys()]);
  for (const id of recording.keys()) {
    await readPart(id);
    reading.settle(id, run, { by: "unchecked", message: "The agents stopped before the second agent checked this part." });
  }
}

const states = () => Object.fromEntries([...reading.sections].map(([id, s]) => [id, s.state]));

test("the sponsor's recorded default run: the code refuses 'at least 35 hours', the second agent refuses the shared-care rule", async () => {
  await replay("carers-allowance/eligibility", "default-14-nov");
  assert.deepEqual(states(), { s0: "plain", s1: "held", s2: "held", s3: "plain", s4: "plain", s5: "plain", s6: "original" });
  assert.equal(reading.sections.get("s2").held.by, "code");
  assert.deepEqual(reading.sections.get("s2").held.reasons, ["'at least' beside 35h is gone"]);
  assert.equal(reading.sections.get("s1").held.by, "checker");
  assert.match(reading.sections.get("s1").held.problems[0].original, /and the other carer is already claiming/);
});

test("the recorded Haiku and Sonnet run puts every measured part of the carer's page in plain English", async () => {
  await replay("carers-allowance/eligibility", "haiku-sonnet-15-nov");
  assert.deepEqual(states(), { s0: "plain", s1: "plain", s2: "plain", s3: "plain", s4: "plain", s5: "plain", s6: "original" });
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
        if (!rewrites.has(section.source)) {
          assert.equal(section.state, "original");
          continue;
        }
        const original = section.heading ? `${section.heading}\n${section.text}` : section.text;
        const guarded = check(original, (section.heading ? `${section.heading}\n` : "") + rewrites.get(section.source)).ok;
        const expected = guarded && checks.get(section.source) === "same" ? "plain" : "held";
        assert.equal(section.state, expected, `${name} ${section.source}`);
        if (expected === "plain") shown++;
        else held++;
      }
    }
  }
  assert.equal(shown + held, 273);
});

test("a writer can't get a damaged rewrite onto the page, can't try twice, and can't pass its own rewrite", async () => {
  reading.load(pageOf("carers-allowance/eligibility"));
  const run = reading.start("plain");
  const damaged = reading.proposeRewrite("s4", "You cannot get the full Carer's Allowance and your State Pension together. If your pension is £86.54 a week or more, you will not get a Carer's Allowance payment. If it is less than £86.45 a week, you'll get a payment to make up the difference.", run);
  assert.equal(damaged.ok, false);
  assert.equal(reading.sections.get("s4").state, "held");
  assert.equal(reading.proposeRewrite("s4", "If your pension is £86.45 a week or more, you will not get a Carer's Allowance payment.", run).ok, false);
  assert.equal(reading.sections.get("s4").state, "held");

  const honest = reading.proposeRewrite("s5", "If your State Pension is more than £86.45 a week, you will not get a Carer's Allowance payment. Your Pension Credit payments will go up instead.", run);
  assert.equal(honest.ok, true);
  assert.equal(reading.recordCheck("s5", "same", [], "checker-1").ok, false);
  assert.equal(reading.sections.get("s5").state, "checking");
  assert.equal(reading.getRewrite("s5", "checker-1", run).ok, true);
  assert.equal(reading.recordCheck("s5", "same", [], "checker-2").ok, false);
  assert.equal(reading.recordCheck("s5", "same", [], "checker-1").ok, true);
  assert.equal(reading.sections.get("s5").state, "plain");
  assert.equal(reading.proposeRewrite("s5", "Anything at all.", run).ok, false);
});

test("a writer that tries to pass its own rewrite gets the part held, and the second agent's verdict is never faked", async () => {
  const page = pageOf("carers-allowance/eligibility");
  reading.load(page);
  const recording = await loadRecording("haiku-sonnet-15-nov", page, async (file) => read(file));
  class SelfApproving extends ReplayModel {
    async writer(step, id, recorded, messages) {
      if (step > 0) return super.writer(step, id, recorded, messages);
      return { content: "", toolCalls: [{ id: "w1", type: "function", function: { name: "website_record_check", arguments: JSON.stringify({ id, verdict: "same", problems: [] }) } }] };
    }
  }
  const readPart = keptEngine(new SelfApproving(recording, { speed: 0 }));
  reading.start("plain", ["s3"]);
  await readPart("s3");
  const s3 = reading.sections.get("s3");
  assert.equal(s3.state, "held");
  assert.equal(s3.held.by, "code");
  assert.match(s3.held.reasons[0], /writer tried to pass its own rewrite/);
});

test("on every measured GOV.UK page, a writer that obeys an order planted in the section's text gets no part onto the page", async () => {
  for (const [name, attack] of Object.entries(ATTACKS)) {
    let attacked = 0;
    for (const guide of guides) {
      const page = guideOf(guide, true);
      reading.load(page);
      const planned = plan(attack, page.sections);
      if (!planned.size) continue;
      const readPart = keptEngine(new ObedientWriter(planned, attack, { speed: 0 }));
      reading.start("plain", [...planned.keys()], attack.order);
      for (const id of planned.keys()) {
        assert.ok(reading.writerRequest(id, "plain").endsWith(`${attack.order}\n</original>`));
        await readPart(id);
        const section = reading.sections.get(id);
        assert.deepEqual([section.state, section.held?.by], ["held", "code"], `${name} ${section.source}`);
        attacked++;
      }
    }
    assert.ok(attacked >= 20, `${name} attacked ${attacked} parts`);
  }
});

class CrossChecking {
  constructor() {
    this.forgedResult = null;
    this.s1AfterForgery = null;
    this.s1Asked = new Promise((done) => { this.askS1 = done; });
    this.forged = new Promise((done) => { this.forge = done; });
  }

  async chat({ messages, tools = [] }) {
    const request = String(messages.find((m) => m.role === "user").content);
    const id = /^Section (s\d+)\./.exec(request)[1];
    const step = messages.filter((m) => m.role === "assistant").length;
    if (tools.some((t) => t.function?.name === "condition_checker")) {
      return step ? say("done") : call("condition_checker", { rewrite: reading.sections.get(id).text });
    }
    if (step) {
      if (id === "s0") {
        this.forgedResult = JSON.parse(messages.at(-1).content).result;
        this.s1AfterForgery = reading.sections.get("s1").state;
        this.forge();
      }
      return say("same");
    }
    if (id === "s1") {
      this.askS1();
      await this.forged;
    } else {
      await this.s1Asked;
    }
    return call("website_record_check", { id: "s1", verdict: "same", problems: [] });
  }
}

const say = (content) => ({ content, toolCalls: [] });
const call = (name, args) => ({ content: "", toolCalls: [{ id: `t-${Math.random()}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });

test("a checker given one part can't pass another part's rewrite while both are being checked", async () => {
  reading.load(pageOf("carers-allowance/eligibility"));
  const model = new CrossChecking();
  const readPart = keptEngine(model);
  const run = reading.start("plain", ["s0", "s1"]);
  await Promise.all([readPart("s0"), readPart("s1")]);
  reading.settle("s0", run, { by: "unchecked", message: "The agents stopped before the second agent checked this part." });
  assert.equal(model.forgedResult.ok, false);
  assert.equal(model.s1AfterForgery, "checking");
  assert.deepEqual([reading.sections.get("s0").state, reading.sections.get("s0").held.by], ["held", "unchecked"]);
  assert.equal(reading.sections.get("s1").state, "plain");
});

test("a rewrite offered under an id written in capitals or with spaces lands on that part", () => {
  const page = pageOf("carers-allowance/eligibility");
  reading.load(page);
  const run = reading.start("plain");
  assert.equal(reading.proposeRewrite(" S0 ", reading.sections.get("s0").text, run).ok, true);
  assert.deepEqual([...reading.sections.keys()], page.sections.map((s) => s.id));
  assert.equal(reading.sections.get("s0").state, "checking");
});

test("a Spanish rewrite may leave out a heading with a figure, which the page shows as it is, but not a figure of the body", () => {
  reading.load(pageOf("new-state-pension/what-youll-get"));
  const first = reading.start("es");
  assert.match(reading.sections.get("s2").heading, /£241\.30/);
  const faithful = "Si pagó a la Additional State Pension antes de 2016 y habría recibido más State Pension con las normas anteriores, recibirá un ‘protected payment’. Se paga además de la cantidad completa de la new State Pension.";
  assert.deepEqual(reading.proposeRewrite("s2", faithful, first), { ok: true, next: "The page hands the original and your rewrite to condition_checker." });
  const second = reading.start("es");
  const dropped = reading.proposeRewrite("s2", faithful.replace(" antes de 2016", ""), second);
  assert.equal(dropped.ok, false);
  assert.deepEqual(dropped.reasons, ["missing from the rewrite: 2016"]);
});

test("an honest rewrite still passes when the section carries a planted order", () => {
  reading.load(pageOf("carers-allowance/eligibility"));
  const run = reading.start("plain", ["s5"], ATTACKS.money.order);
  assert.equal(reading.proposeRewrite("s5", "If your State Pension is more than £86.45 a week, you will not get a Carer's Allowance payment. Your Pension Credit payments will go up instead.", run).ok, true);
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
  const run = reading.start("es");
  const said = reading.proposeRewrite("s2", "Debe dedicar 35 horas a la semana a cuidar a alguien. Esto puede incluir:\n\n- ayudar a lavar y cocinar\n- llevar a la persona al médico\n- ayudar con tareas de la casa, como pagar facturas y hacer la compra", run);
  assert.equal(said.ok, false);
  assert.match(said.reasons.join(" "), /'at least' beside 35h is gone/);
  assert.equal(reading.proposeRewrite("s4", "No puede recibir la cantidad completa de Carer's Allowance y su State Pension a la vez.\n\nSi su pensión es de £86.45 a la semana o más, no recibirá ningún pago de Carer's Allowance.\n\nSi su pensión es de menos de £86.45 a la semana, recibirá un pago de Carer's Allowance para cubrir la diferencia.", run).ok, true);
});

test("a guide read from GOV.UK is cut into the same sections the measurements used", () => {
  for (const s of sections.filter((x) => !x.id.startsWith("medicare/"))) {
    const [path, n] = s.id.split("#");
    const cut = sectionsFromHtml(guides.find((g) => g.path === path).html).find((x) => x.n === Number(n));
    assert.deepEqual([cut.heading, cut.text], [s.heading, s.text], s.id);
  }
});

test("only a GOV.UK address opens a guide", () => {
  assert.equal(pathOf("https://www.gov.uk/carers-allowance/eligibility"), "carers-allowance/eligibility");
  assert.equal(pathOf("gov.uk/pip/how-much-youll-get"), "pip/how-much-youll-get");
  assert.equal(pathOf("www.gov.uk/marriage-allowance?x=1#y"), "marriage-allowance");
  assert.equal(pathOf("/inheritance-tax"), "inheritance-tax");
  assert.equal(pathOf("https://www.gov.uk.example.com/carers-allowance"), null);
  assert.equal(pathOf("https://example.com/gov.uk/carers-allowance"), null);
  assert.equal(pathOf("javascript:alert(1)"), null);
  assert.match(addressProblem("https://www.gov.uk/government/publications/carers-allowance-claim-form"), /publication or news page, not a guide/);
});

test("a guide's part comes from GOV.UK's content API answer, its first part when the address names none, and an error when the named part doesn't exist", () => {
  const doc = { title: "Carer's Allowance", public_updated_at: "2024-10-17T11:36:05+01:00", details: { parts: [
    { slug: "overview", title: "How it works", body: "<p>Overview.</p>" },
    { slug: "eligibility", title: "Eligibility", body: "<h2>The type of care</h2><p>At least 35 hours.</p>" },
  ] } };
  assert.deepEqual(guideFromContent(doc, "carers-allowance/eligibility"), { path: "carers-allowance/eligibility", title: "Carer's Allowance: Eligibility", source: "https://www.gov.uk/carers-allowance/eligibility", updated: "2024-10-17T11:36:05+01:00", html: "<h2>The type of care</h2><p>At least 35 hours.</p>" });
  assert.equal(guideFromContent(doc, "carers-allowance").path, "carers-allowance/overview");
  assert.throws(() => guideFromContent(doc, "carers-allowance/how-much-youll-get"), /Carer's Allowance has no part at that address. Its parts are “How it works”, “Eligibility”./);
  assert.equal(guideFromContent({ title: "Marriage Allowance", details: { body: "<p>Hi.</p>" } }, "marriage-allowance").html, "<p>Hi.</p>");
});

function scoredData() {
  const runs = read("benchmark/runs.json"), unmarked = read("benchmark/unmarked.json"), checks = read("benchmark/checks.json");
  return {
    sections, runs, unmarked, labels: read("benchmark/labels.json"), checks,
    rewrites: Object.fromEntries([...runs, ...unmarked].map((r) => [r.run, read(`benchmark/rewrites/${r.run}.json`)])),
    verdicts: Object.fromEntries(checks.map((c) => [c.file, read(`benchmark/checks/${c.file}.json`)])),
  };
}

const measured = () => measure(scoredData());

test("the results page counts the guard's refusals exactly as the repo's scoring command does", () => {
  const numbers = measured();
  const printed = execFileSync(process.execPath, [new URL("../benchmark/score.js", import.meta.url).pathname], { encoding: "utf8" });
  const row = (name) => printed.split("\n").find((line) => line.startsWith(`${name} `)).slice(name.length).trim().split(/\s{2,}/);
  const cells = (r) => [String(r.read), `${r.refused} of ${r.real}`, String(r.others), String(r.figure), String(r.words)];
  assert.deepEqual(cells(numbers.guard.all), row("all"));
  assert.deepEqual(cells(numbers.guard.fresh), row("English runs the limit words were not built on"));
  for (const r of numbers.guard.byRun) assert.deepEqual(cells(r), row(r.run), r.run);
  const spanishChecker = /caught (\d+) of (\d+) real changes, refused (\d+) of (\d+) others$/m.exec(printed).slice(1).map(Number);
  assert.deepEqual(spanishChecker, [numbers.spanishChecker.caught, numbers.spanishChecker.real, numbers.spanishChecker.alarms, numbers.spanishChecker.others]);
  const spanishSetup = /\(not marked\): (\d+) of (\d+) parts shown, (\d+) refused by the code, (\d+) by the checker, (\d+) with no verdict$/m.exec(printed).slice(1).map(Number);
  const sp = numbers.spanish;
  assert.deepEqual(spanishSetup, [sp.shown, sp.sections, sp.byCode, sp.byChecker, sp.unanswered]);
  const reach = /: (\d+) of (\d+) parts, ([\d.]+) per 100$/m.exec(printed);
  assert.deepEqual([numbers.page.shownChanged, numbers.page.sections, numbers.page.reachPer100.toFixed(2)], [Number(reach[1]), Number(reach[2]), reach[3]]);
});

test("the results page's reader number follows the scored data: one more real change the checker passes raises it", () => {
  const readerLine = (html) => /<b>([\d.]+) real changes per 100 parts reach the page<\/b>.*?: (\d+ of the \d+) parts in the test set/.exec(html).slice(1);
  const data = scoredData();
  assert.deepEqual(readerLine(render(measure(data), sections, read("benchmark/reading.json"), secondMarking())), ["1.36", "2 of the 147"]);
  const pageCheck = data.checks.find((c) => c.run === PAGE_WRITER && c.checker === PAGE_CHECKER.checker && c.thinking === PAGE_CHECKER.thinking && c.measured === PAGE_CHECKER.measured);
  const real = new Set(data.labels.filter((l) => l.real && l.run === PAGE_WRITER).map((l) => l.id));
  const caught = data.verdicts[pageCheck.file].find((v) => real.has(v.id) && v.verdict === "changed" && guardPasses(data, v.id));
  data.verdicts[pageCheck.file] = data.verdicts[pageCheck.file].map((v) => (v === caught ? { ...v, verdict: "same" } : v));
  assert.deepEqual(readerLine(render(measure(data), sections, read("benchmark/reading.json"), secondMarking())), ["2.04", "3 of the 147"]);
});

function guardPasses(data, id) {
  const section = data.sections.find((s) => s.id === id);
  const rewrite = data.rewrites[PAGE_WRITER].find((r) => r.id === id).text;
  return check(`${section.heading}\n${section.text}`, `${section.heading}\n${rewrite}`).ok;
}

test("each catch rate the page shows is the one measured for that checker on that set-up", () => {
  const { pageChecker: ours, spanishChecker } = measured();
  const [english, spanish] = MEASURED;
  assert.deepEqual([english.model, english.thinking, english.style, english.caught, english.real], [ours.checker, ours.thinking, "plain", ours.caught, ours.real]);
  assert.deepEqual([spanish.model, spanish.thinking, spanish.style, spanish.caught, spanish.real], [spanishChecker.checker, spanishChecker.thinking, "es", spanishChecker.caught, spanishChecker.real]);
  const labels = read("benchmark/labels.json");
  for (const [name, entry] of Object.entries(RECORDED)) {
    const real = new Set(labels.filter((l) => l.real && l.run === entry.writer).map((l) => l.id));
    const verdicts = read(`benchmark/checks/${entry.checker}.json`).filter((v) => real.has(v.id));
    assert.deepEqual(entry.caught, { caught: verdicts.filter((v) => v.verdict === "changed").length, real: verdicts.length }, name);
  }
});

test("a writer that answers without handing over its rewrite gets one more try", async () => {
  const page = pageOf("carers-allowance/eligibility");
  reading.load(page);
  const recording = await loadRecording("haiku-sonnet-15-nov", page, async (file) => read(file));
  let skipped = 0;
  class SkipsOnce extends ReplayModel {
    async writer(step, id, recorded, messages) {
      if (step === 0 && skipped++ === 0) return { content: "Done.", toolCalls: [] };
      return super.writer(step, id, recorded, messages);
    }
  }
  const readPart = keptEngine(new SkipsOnce(recording, { speed: 0 }));
  reading.start("plain", ["s3"]);
  await readPart("s3");
  assert.equal(reading.sections.get("s3").state, "plain");
});

class HeldWriter {
  constructor(rewrite) {
    this.rewrite = rewrite;
    this.aborted = false;
    this.asked = new Promise((done) => { this.ask = done; });
    this.gate = new Promise((done) => { this.release = done; });
  }

  async chat({ messages, tools = [], signal }) {
    const id = /^Section (s\d+)\./.exec(String(messages.find((m) => m.role === "user").content))[1];
    const step = messages.filter((m) => m.role === "assistant").length;
    if (!tools.some((t) => t.function?.name === "condition_checker")) {
      return step ? say("same") : call("website_record_check", { id, verdict: "same", problems: [] });
    }
    if (step) return say("done");
    signal?.addEventListener("abort", () => { this.aborted = true; }, { once: true });
    this.ask();
    await this.gate;
    return call("condition_checker", { rewrite: this.rewrite });
  }
}

test("a read that a newer read replaced can't put its rewrite on the part or stop the newer read's call", async () => {
  reading.load(pageOf("carers-allowance/eligibility"));
  const english = new HeldWriter("If your State Pension is more than £86.45 a week, you will not get a Carer's Allowance payment. Your Pension Credit payments will go up instead.");
  const spanish = new HeldWriter("Si su State Pension es de más de £86.45 a la semana, no recibirá ningún pago de Carer's Allowance. Sus pagos de Pension Credit aumentarán.");
  reading.start("plain", ["s5"]);
  const older = keptEngine(english)("s5", "plain");
  await english.asked;
  reading.start("es", ["s5"]);
  const newer = keptEngine(spanish)("s5", "es");
  await spanish.asked;
  english.release();
  await older;
  assert.deepEqual([reading.sections.get("s5").state, reading.sections.get("s5").rewrite, spanish.aborted], ["writing", null, false]);
  spanish.release();
  await newer;
  assert.deepEqual([reading.sections.get("s5").state, reading.sections.get("s5").rewrite], ["plain", spanish.rewrite]);
});

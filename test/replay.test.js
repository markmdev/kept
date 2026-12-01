import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Engine } from "../runtime/engine.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { check } from "../guard/index.js";
import { registerActions, watchCallers } from "../site/actions.js";
import { reading } from "../site/reading.js";
import { guideOf, kept } from "../site/main.js";
import { RECORDED, ReplayModel, loadRecording, replaySeconds } from "../site/replay.js";
import { readWithin } from "../site/run.js";

const BASE = "http://127.0.0.1:8811";
const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

function keptEngine(model) {
  const engine = new Engine({ originUrl: BASE });
  engine.top = { network: new AgentNetwork(read("kept.network.json"), "kept"), base: BASE, manifest: read("agent-manifest.json"), llm: model };
  registerActions({ register: (definition) => engine.actions.register({ base: BASE, network: "kept" }, definition) });
  watchCallers(engine.trace);
  return engine;
}

async function untilDone(t, work) {
  let done = false;
  const all = work.finally(() => { done = true; });
  for (let second = 0; !done && second < 600; second++) {
    t.mock.timers.tick(1000);
    for (let flush = 0; flush < 20 && !done; flush++) await new Promise((resolve) => setImmediate(resolve));
  }
  await all;
}

test("a recorded run replays at its recorded pace and every part ends as the guard and the recorded checker decided, even past a live part's 60 seconds", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const name = "qwen-low-1-dec";
  const verdicts = new Map(read(`benchmark/checks/${RECORDED[name].checker}.json`).map((c) => [c.id, c.verdict]));
  let past = 0;
  for (const guide of read("benchmark/pages.json")) {
    const page = guideOf(guide, true);
    reading.load(page);
    const recording = await loadRecording(name, page, async (file) => read(file));
    if (!recording.size) continue;
    const seconds = replaySeconds(recording, kept.sectionSeconds);
    past += [...recording.values()].filter((r) => r.writeSeconds + r.checkSeconds > kept.sectionSeconds).length;
    const engine = keptEngine(new ReplayModel(recording));
    const run = reading.start(RECORDED[name].style, [...recording.keys()]);
    await untilDone(t, Promise.all([...recording.keys()].map((id) => readWithin(engine, reading, id, RECORDED[name].style, run, { seconds, read: kept.read }))));
    for (const id of recording.keys()) {
      const section = reading.sections.get(id);
      const original = section.heading ? `${section.heading}\n${section.text}` : section.text;
      const guarded = check(original, (section.heading ? `${section.heading}\n` : "") + recording.get(id).text).ok;
      const verdict = verdicts.get(section.source);
      const expected = !guarded ? "held/code" : verdict === "same" ? "plain" : verdict === "changed" ? "held/checker" : "held/unchecked";
      assert.equal(section.state === "plain" ? "plain" : `held/${section.held.by}`, expected, section.source);
    }
  }
  assert.equal(past, 4);
});

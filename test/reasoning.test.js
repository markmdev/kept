import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { Engine } from "../runtime/engine.js";
import { parseHocon } from "../runtime/hocon.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { LlmClient } from "../runtime/llm.js";
import { runAgent } from "../runtime/runner.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const kept = new AgentNetwork(JSON.parse(read("kept.network.json")), "kept");
const plainWords = new AgentNetwork(JSON.parse(read("plain_words.network.json")), "plain_words");
const caller = new AgentNetwork({ ...parseHocon(read("second/medicare_reader.hocon")), llm_config: { model_name: "google/gemini-3.7-flash", reasoning_effort: "high" } }, "medicare_reader");

let provider, router;
const sent = [];

before(async () => {
  provider = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    sent.push(JSON.parse(body));
    const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: "m", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end(chunk({ role: "assistant", content: "held" }) + chunk({}, "stop") + "data: [DONE]\n\n");
  });
  await new Promise((done) => provider.listen(0, "127.0.0.1", done));
  router = `http://127.0.0.1:${provider.address().port}/v1`;
});

after(() => provider.close());

async function oneTurn({ network, top = network, modelOverride = "", langchain }) {
  const engine = new Engine({ originUrl: "https://claro.test", byokKey: "sk-test", modelOverride });
  if (langchain) await engine.enableLangChain();
  engine.top = { network: top };
  const llm = new LlmClient({ baseUrl: router, apiKey: "sk-test", mock: false });
  const ctx = engine._makeCtx({ network, base: "https://kept.test/", manifest: {}, llm, isTop: network === top, composition: {} });
  sent.length = 0;
  await runAgent(ctx, network.findFrontMan(), "Section s1. Style: plain English.", null, []);
  return sent.map((body) => [body.model, body.reasoning_effort]);
}

for (const langchain of [false, true]) {
  const runner = langchain ? "the LangChain runner" : "the reference runner";

  test(`${runner} asks the provider for the model and the thinking the network names`, async () => {
    assert.deepEqual(await oneTurn({ network: kept, langchain }), [["alibaba/qwen3.8-flash", "low"]]);
  });

  test(`${runner} runs a borrowed network on the calling site's model and thinking`, async () => {
    assert.deepEqual(await oneTurn({ network: plainWords, top: caller, langchain }), [["google/gemini-3.7-flash", "high"]]);
  });

  test(`${runner} sends no thinking setting with a model the visitor chose`, async () => {
    assert.deepEqual(await oneTurn({ network: kept, modelOverride: "google/gemini-3.7-flash", langchain }), [["google/gemini-3.7-flash", undefined]]);
  });

  test(`${runner} keeps the network's thinking when the visitor picks the network's own model, as Connect with Otari does`, async () => {
    assert.deepEqual(await oneTurn({ network: kept, modelOverride: "alibaba/qwen3.8-flash", langchain }), [["alibaba/qwen3.8-flash", "low"]]);
  });
}

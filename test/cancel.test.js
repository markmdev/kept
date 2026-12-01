import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { Engine } from "../runtime/engine.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { LlmClient } from "../runtime/llm.js";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
let provider, router, asked, closed;

before(async () => {
  provider = createServer((req, res) => {
    req.resume();
    res.on("close", () => closed.done());
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: "m", choices: [{ index: 0, delta: { role: "assistant", content: "Thinking" }, finish_reason: null }] })}\n\n`);
    asked.done();
  });
  await new Promise((done) => provider.listen(0, "127.0.0.1", done));
  router = `http://127.0.0.1:${provider.address().port}/v1`;
});

after(() => {
  provider.closeAllConnections();
  provider.close();
});

const signal = () => { let done; const promise = new Promise((resolve) => { done = resolve; }); return { promise, done }; };

for (const langchain of [false, true]) {
  test(`a part that runs out of time stops its model call at the provider, with the ${langchain ? "LangChain" : "reference"} runner`, { timeout: 5000 }, async () => {
    asked = signal();
    closed = signal();
    const engine = new Engine({ originUrl: "https://kept.test/", byokKey: "sk-test" });
    if (langchain) await engine.enableLangChain();
    engine.top = { network: new AgentNetwork(read("kept.network.json"), "kept"), base: "https://kept.test/", manifest: read("agent-manifest.json"), llm: new LlmClient({ baseUrl: router, apiKey: "sk-test", mock: false }) };
    const stop = new AbortController();
    const run = engine.run("Section s1. Style: plain English.\n<original>\nYou must claim.\n</original>", { alone: true, signal: stop.signal });
    await asked.promise;
    stop.abort(new Error("slow"));
    await assert.rejects(run);
    await closed.promise;
  });
}

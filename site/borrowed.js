import { BORROWED, CHECKER, readPart } from "./run.js";

const idOf = (request) => /^\s*Section (s\d+)\b/i.exec(request)?.[1].toLowerCase() ?? null;

export function standIn(engine, model) {
  const compile = engine._compile.bind(engine);
  // WHY: the runtime builds a borrowed network's model client from the caller's router when it loads it;
  // a stand-in run has to hand that network the same recorded model as the page's own agents.
  engine._compile = async (...args) => ({ ...(await compile(...args)), llm: model });
  return engine;
}

export function readBorrowed(engine, reading, id, style, signal, run) {
  return readPart(engine, reading, id, style, signal, { borrowed: true, run });
}

let sequence = 0;
const call = (name, args) => ({ content: "", toolCalls: [{ id: `borrowed-${++sequence}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const say = (text) => ({ content: text, toolCalls: [] });
const lastTool = (messages) => String([...messages].reverse().find((m) => m.role === "tool")?.content ?? "");

export class BorrowedReplay {
  constructor(recording, { speed = 1, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
    this.recording = recording;
    this.speed = speed;
    this.wait = wait;
  }

  async chat({ messages, tools = [] }) {
    const names = tools.map((t) => t.function?.name);
    const request = String(messages.find((m) => m.role === "user")?.content ?? "");
    const step = messages.filter((m) => m.role === "assistant").length;
    const id = idOf(request);
    const recorded = this.recording.get(id);
    if (names.includes(BORROWED)) return step === 0 ? call(BORROWED, { request }) : say(lastTool(messages));
    if (names.includes(CHECKER)) {
      if (step > 0) return say(lastTool(messages));
      await this.wait(recorded.writeSeconds * 1000 * this.speed);
      return call(CHECKER, { rewrite: recorded.text });
    }
    await this.wait(recorded.checkSeconds * 1000 * this.speed);
    return say(recorded.verdict ? JSON.stringify({ verdict: recorded.verdict, problems: recorded.problems }) : "");
  }
}

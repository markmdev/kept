import { STYLES } from "./reading.js";

const CHECKER = "condition_checker";
const between = (text, tag) => new RegExp(`<${tag}>\\n?([\\s\\S]*?)\\n?</${tag}>`).exec(text)?.[1] ?? null;
const flat = (text) => text.replace(/\s+/g, " ").trim();
const idOf = (request) => /^\s*Section (s\d+)\b/i.exec(request)?.[1].toLowerCase() ?? null;

export function requestFor(reading, id, style) {
  const section = reading.find(id);
  return `Section ${section.id}. Style: ${STYLES[style].name}.${section.heading ? " The first line is its heading." : ""}\n<original>\n${reading.original(section)}\n</original>`;
}

export function checksOf(events, id) {
  const asked = events.filter((e) => e.phase === "start" && e.kind === "tool" && e.tool === CHECKER && idOf(String(e.args?.request ?? "")) === id);
  return asked.map((e) => ({
    request: String(e.args.request),
    answer: events.find((n) => n.phase === "note" && n.kind === "agent_result" && n.agent === CHECKER && n.parent === e.id)?.text ?? null,
  }));
}

export function verdictOf(answer) {
  const json = /\{[\s\S]*\}/.exec(String(answer ?? ""))?.[0];
  let said;
  try { said = JSON.parse(json); } catch { return null; }
  if (said?.verdict !== "same" && said?.verdict !== "changed") return null;
  const problems = (Array.isArray(said.problems) ? said.problems : [])
    .filter((p) => p && typeof p === "object")
    .map((p) => ({ original: String(p.original ?? ""), rewrite: String(p.rewrite ?? "") }));
  return { verdict: said.verdict, problems };
}

export function handBack(reading, id, events, run) {
  const section = reading.find(id);
  const checks = checksOf(events, id);
  if (!checks.length) return reading.hold(id, "The borrowed agents handed back no rewrite that their second agent had read.");
  if (checks.length > 1) return reading.hold(id, "The borrowed writer asked for more than one check, so none of them counts.");
  const [{ request, answer }] = checks;
  const original = between(request, "original"), rewrite = between(request, "rewrite");
  if (original === null || flat(original) !== flat(reading.original(section))) return reading.hold(id, "The second agent was shown words that aren’t this page’s, so its verdict doesn’t count.");
  if (!rewrite?.trim()) return reading.hold(id, "The borrowed agents handed back an empty rewrite.");
  if (!reading.proposeRewrite(id, rewrite).ok) return;
  const said = verdictOf(answer);
  if (!said) return reading.settle(id, run, { by: "unchecked", message: `The second agent’s answer couldn’t be read, so this part keeps ${reading.page.publisher}’s words.` });
  reading.getRewrite(id);
  reading.recordCheck(id, said.verdict, said.problems);
}

export function standIn(engine, model) {
  const compile = engine._compile.bind(engine);
  // WHY: the runtime builds a borrowed network's model client from the caller's router when it loads it;
  // a stand-in run has to hand that network the same recorded model as the page's own agents.
  engine._compile = async (...args) => ({ ...(await compile(...args)), llm: model });
  return engine;
}

export async function readBorrowed(engine, reading, id, style) {
  const since = engine.trace.events.length;
  const run = reading.run;
  await engine.run(requestFor(reading, id, style));
  handBack(reading, id, engine.trace.events.slice(since), run);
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
    if (names.includes("plain_words")) return step === 0 ? call("plain_words", { request }) : say(lastTool(messages));
    if (names.includes(CHECKER)) {
      if (step > 0) return say(lastTool(messages));
      await this.wait(recorded.writeSeconds * 1000 * this.speed);
      return call(CHECKER, { request: `Section ${id}.\n<original>\n${between(request, "original")}\n</original>\n<rewrite>\n${recorded.text}\n</rewrite>` });
    }
    await this.wait(recorded.checkSeconds * 1000 * this.speed);
    return say(recorded.verdict ? JSON.stringify({ verdict: recorded.verdict, problems: recorded.problems }) : "");
  }
}

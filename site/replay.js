import { sectionIdOf, styleOf } from "./reading.js";

export const RECORDED = {
  "qwen-low-1-dec": {
    label: "Qwen 3.8 Flash writes and checks, thinking low, 1 December",
    style: "plain",
    detail: "The set-up this page uses with your own key, with the instruction it uses.",
    writer: "alibaba_qwen3.8-flash-low-plain3",
    checker: "alibaba_qwen3.8-flash-low-retest-on-alibaba_qwen3.8-flash-low-plain3",
  },
  "default-14-nov": {
    label: "The sponsor's default model, 14 November",
    style: "plain",
    detail: "Qwen 3.5 35B writes and checks, thinking off, with the day-one instruction. The sponsor's default until 13 November.",
    writer: "alibaba_qwen-3.5-35b-a3b-nothinking-plain",
    checker: "alibaba_qwen-3.5-35b-a3b-nothinking-on-alibaba_qwen-3.5-35b-a3b-nothinking-plain",
  },
  "haiku-sonnet-15-nov": {
    label: "Claude Haiku 4.5 writes, Claude Sonnet 5.5 checks, 15 November",
    style: "plain",
    detail: "The page’s set-up until 1 December, with the instruction it uses.",
    writer: "anthropic_claude-haiku-4.5-latest-plain3",
    checker: "anthropic_claude-sonnet-5.5-on-anthropic_claude-haiku-4.5-latest-plain3",
  },
};

export async function loadRecording(name, page, fetchJson) {
  const run = RECORDED[name];
  const [rewrites, checks] = await Promise.all([
    fetchJson(`benchmark/rewrites/${run.writer}.json`),
    fetchJson(`benchmark/checks/${run.checker}.json`),
  ]);
  const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
  const written = byId(rewrites), checked = byId(checks);
  const out = new Map();
  for (const section of page.sections) {
    const w = written.get(section.source), c = checked.get(section.source);
    if (w && c) out.set(section.id, { text: w.text, writeSeconds: w.seconds ?? 0, verdict: c.verdict, problems: c.problems, checkSeconds: c.seconds ?? 0 });
  }
  return out;
}

const toolResult = (messages) => {
  const last = [...messages].reverse().find((m) => m.role === "tool");
  return last ? String(last.content) : "";
};

const refused = (content) => /"ok"\s*:\s*false/.test(content);

export class ReplayModel {
  constructor(recording, { speed = 1, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
    this.recording = recording;
    this.speed = speed;
    this.wait = wait;
    this.calls = [];
  }

  async chat({ messages, tools = [] }) {
    const names = tools.map((t) => t.function?.name);
    const system = String(messages[0]?.content ?? "");
    const request = String(messages.find((m) => m.role === "user")?.content ?? "");
    const id = sectionIdOf(request);
    const step = messages.filter((m) => m.role === "assistant").length;
    const agent = names.includes("section_writer") ? "front" : system.startsWith("You rewrite") ? "writer" : "checker";
    this.calls.push({ agent, id, step });
    const recorded = this.recording.get(id);
    if (!recorded) return { content: agent === "checker" ? "changed" : "held", toolCalls: [] };
    if (agent === "front") return this.front(step, id, request, messages);
    if (agent === "writer") return this.writer(step, id, recorded, messages);
    return this.checker(step, id, recorded, messages);
  }

  async front(step, id, request, messages) {
    if (step === 0) return call("section_writer", { request: `${id}. Style: ${styleOf(request) === "es" ? "Spanish" : "plain English"}.` });
    if (step === 1) return toolResult(messages).includes("accepted") ? call("condition_checker", { request: id }) : say("held");
    return say(toolResult(messages).includes("same") ? "plain" : "held");
  }

  async writer(step, id, recorded, messages) {
    if (step === 0) return call("website_get_section", { id });
    if (step === 1) {
      await this.wait(recorded.writeSeconds * 1000 * this.speed);
      return call("website_propose_rewrite", { id, text: recorded.text });
    }
    return say(refused(toolResult(messages)) ? "refused" : "accepted");
  }

  async checker(step, id, recorded, messages) {
    if (step === 0) return call("website_get_rewrite", { id });
    if (step === 1) {
      await this.wait(recorded.checkSeconds * 1000 * this.speed);
      if (!recorded.verdict) return say("");
      const problems = recorded.problems.map((p) => ({ original: p.original ?? "", rewrite: p.rewrite ?? "" }));
      return call("website_record_check", { id, verdict: recorded.verdict, problems });
    }
    return say(recorded.verdict);
  }
}

let sequence = 0;
function call(name, args) {
  sequence += 1;
  return { content: "", toolCalls: [{ id: `replay-${sequence}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] };
}

function say(text) {
  return { content: text, toolCalls: [] };
}

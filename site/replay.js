import { sectionIdOf } from "./reading.js";

export const RECORDED = {
  "default-14-nov": {
    label: "The sponsor's default model, 14 November",
    style: "plain",
    detail: "Qwen 3.5 35B writes and checks, thinking off, with the day-one instruction. The sponsor's default until 13 November.",
    writer: "alibaba_qwen-3.5-35b-a3b-nothinking-plain",
    caught: { caught: 21, real: 26 },
    checker: "alibaba_qwen-3.5-35b-a3b-nothinking-on-alibaba_qwen-3.5-35b-a3b-nothinking-plain",
  },
  "qwen-low-1-dec": {
    label: "Qwen 3.8 Flash writes and checks, thinking low, 1 December",
    style: "plain",
    detail: "The set-up this page uses with your own key, with the instruction it uses.",
    writer: "alibaba_qwen3.8-flash-low-plain3",
    caught: { caught: 8, real: 11 },
    checker: "alibaba_qwen3.8-flash-low-retest-on-alibaba_qwen3.8-flash-low-plain3",
  },
  "haiku-sonnet-15-nov": {
    label: "Claude Haiku 4.5 writes, Claude Sonnet 5.5 checks, 15 November",
    style: "plain",
    detail: "The page’s set-up until 1 December, with the instruction it uses.",
    writer: "anthropic_claude-haiku-4.5-latest-plain3",
    caught: { caught: 7, real: 9 },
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

export class ReplayModel {
  constructor(recording, { speed = 1, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
    this.recording = recording;
    this.speed = speed;
    this.wait = wait;
  }

  async chat({ messages, tools = [] }) {
    const names = tools.map((t) => t.function?.name);
    const request = String(messages.find((m) => m.role === "user")?.content ?? "");
    const id = sectionIdOf(request);
    const step = messages.filter((m) => m.role === "assistant").length;
    const recorded = this.recording.get(id);
    const writer = names.includes("condition_checker");
    if (!recorded) return say("held");
    return writer ? this.writer(step, id, recorded, messages) : this.checker(step, id, recorded);
  }

  async writer(step, id, recorded, messages) {
    if (step > 0) return say(toolResult(messages));
    await this.wait(recorded.writeSeconds * 1000 * this.speed);
    return call("condition_checker", { rewrite: recorded.text });
  }

  async checker(step, id, recorded) {
    if (step > 0) return say(recorded.verdict);
    await this.wait(recorded.checkSeconds * 1000 * this.speed);
    if (!recorded.verdict) return say("");
    const problems = recorded.problems.map((p) => ({ original: p.original ?? "", rewrite: p.rewrite ?? "" }));
    return call("website_record_check", { id, verdict: recorded.verdict, problems });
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

/** A replayed part waits as long as it took when it was recorded, so it gets that time on top of a live part's limit:
 *  a recorded verdict always lands as recorded. */
export const replaySeconds = (recording, seconds) => seconds + Math.max(0, ...[...recording.values()].map((r) => r.writeSeconds + r.checkSeconds));

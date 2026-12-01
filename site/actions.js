import { reading } from "./reading.js";

const id = { type: "string", description: "The section id, such as s2." };

const WRITER = "section_writer", CHECKER = "condition_checker";
const traces = new Set();

export function watchCallers(trace) {
  traces.add(trace);
}

// WHY: the runtime offers every website_* tool to every agent and doesn't tell an action who called it;
// the running tool span's parent in the trace is the calling agent's span.
function callersOf(action, sectionId) {
  const wanted = String(sectionId ?? "").trim().toLowerCase();
  const out = [];
  for (const trace of traces) {
    for (const span of trace.spans.values()) {
      if (span.kind !== "tool" || span.status !== "running" || span.tool !== `website_${action}`) continue;
      if (String(span.args?.id ?? "").trim().toLowerCase() !== wanted) continue;
      out.push(trace.spans.get(span.parent)?.agent ?? null);
    }
  }
  return out;
}

function onlyBy(agent, action, args, run, refusal) {
  const callers = callersOf(action, args.id);
  if (callers.length && callers.every((caller) => caller === agent)) return run();
  if (refusal) reading.hold(args.id, refusal(callers));
  return { ok: false, reason: `Only ${agent} may call website_${action}.` };
}

const notWriter = () => "An agent other than the writer tried to put words on the page.";
const notChecker = (callers) => callers.includes(WRITER)
  ? "The writer tried to pass its own rewrite, so the second agent never checked it."
  : "An agent other than the second agent tried to pass the rewrite.";

export function registerActions(actions) {
  actions.register({
    name: "get_section",
    description: "Read one section of this official guide in its original words: its heading and its text.",
    effect: "read",
    inputSchema: { type: "object", properties: { id }, required: ["id"], additionalProperties: false },
    execute: (args) => onlyBy(WRITER, "get_section", args, () => reading.getSection(args.id)),
  });
  actions.register({
    name: "propose_rewrite",
    description: "Offer a rewrite of one section. The page's own code first checks that every date, time, amount, percentage, period and number of the original is in it as often as in the original, that none was added, that each keeps its limit word (at least, up to, by, before, after, within) and that must, will and may keep their strength. If it refuses, the section keeps its original words and the answer is final. If it accepts, the page holds the rewrite until the condition checker has read it.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: { id, text: { type: "string", description: "The rewrite in Markdown, without the section's heading." } },
      required: ["id", "text"],
      additionalProperties: false,
    },
    execute: (args) => onlyBy(WRITER, "propose_rewrite", args, () => reading.proposeRewrite(args.id, args.text), notWriter),
  });
  actions.register({
    name: "get_rewrite",
    description: "Read a rewrite the page's code accepted, beside the section's original words, to check it.",
    effect: "read",
    inputSchema: { type: "object", properties: { id }, required: ["id"], additionalProperties: false },
    execute: (args) => onlyBy(CHECKER, "get_rewrite", args, () => reading.getRewrite(args.id), notChecker),
  });
  actions.register({
    name: "record_check",
    description: "Say whether the rewrite changed what a reader does or believes. With 'same' the page shows the rewrite; with 'changed' the section keeps its original words and the page shows the reader each difference.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: {
        id,
        verdict: { type: "string", enum: ["same", "changed"] },
        problems: {
          type: "array",
          description: "Each difference, with the words quoted exactly. Empty when the verdict is 'same'.",
          items: {
            type: "object",
            properties: {
              original: { type: "string", description: "The original's words." },
              rewrite: { type: "string", description: "The rewrite's words, or empty when they were dropped." },
            },
            required: ["original", "rewrite"],
            additionalProperties: false,
          },
        },
      },
      required: ["id", "verdict", "problems"],
      additionalProperties: false,
    },
    execute: (args) => onlyBy(CHECKER, "record_check", args, () => reading.recordCheck(args.id, args.verdict, args.problems), notChecker),
  });
}

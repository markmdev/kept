import { reading } from "./reading.js";

const id = { type: "string", description: "The section id, such as s2." };

const WRITER = "section_writer", CHECKER = "condition_checker";
const traces = new Set();

export function watchCallers(trace) {
  traces.add(trace);
}

// WHY: the runtime offers every website_* tool to every agent and doesn't tell an action who called it; the running
// tool span's parent is the calling agent's span, and that span's parent is the call that gave the agent its request.
function callersOf(action, sectionId) {
  const wanted = String(sectionId ?? "").trim().toLowerCase();
  const out = [];
  for (const trace of traces) {
    for (const span of trace.spans.values()) {
      if (span.kind !== "tool" || span.status !== "running" || span.tool !== `website_${action}`) continue;
      if (String(span.args?.id ?? "").trim().toLowerCase() !== wanted) continue;
      const caller = trace.spans.get(span.parent);
      out.push({ agent: caller?.agent ?? null, call: caller?.parent ?? null });
    }
  }
  return out;
}

function onlyBy(agent, action, args, run, refusal) {
  const callers = callersOf(action, args.id);
  if (callers.length && callers.every((caller) => caller.agent === agent)) {
    const [call, ...others] = new Set(callers.map((caller) => caller.call));
    return run(others.length ? null : call);
  }
  if (refusal) reading.hold(args.id, refusal(callers.map((caller) => caller.agent)), reading.run);
  return { ok: false, reason: `Only ${agent} may call website_${action}.` };
}

const notChecker = (callers) => callers.includes(WRITER)
  ? "The writer tried to pass its own rewrite, so the second agent’s check doesn’t count."
  : "An agent other than the second agent tried to pass the rewrite.";

export function registerActions(actions) {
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
    execute: (args) => onlyBy(CHECKER, "record_check", args, (call) => reading.recordCheck(args.id, args.verdict, args.problems, call), notChecker),
  });
}

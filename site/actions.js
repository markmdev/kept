import { reading } from "./reading.js";

const id = { type: "string", description: "The section id, such as s2." };

export function registerActions(actions) {
  actions.register({
    name: "get_section",
    description: "Read one section of this official guide in its original words: its heading and its text.",
    effect: "read",
    inputSchema: { type: "object", properties: { id }, required: ["id"], additionalProperties: false },
    execute: (args) => reading.getSection(args.id),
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
    execute: (args) => reading.proposeRewrite(args.id, args.text),
  });
  actions.register({
    name: "get_rewrite",
    description: "Read a rewrite the page's code accepted, beside the section's original words, to check it.",
    effect: "read",
    inputSchema: { type: "object", properties: { id }, required: ["id"], additionalProperties: false },
    execute: (args) => reading.getRewrite(args.id),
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
    execute: (args) => reading.recordCheck(args.id, args.verdict, args.problems),
  });
}

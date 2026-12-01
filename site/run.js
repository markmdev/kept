import { settled } from "./reading.js";

export const CHECKER = "condition_checker";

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

export function checkerInput(reading, id, { verdictInAnswer = false } = {}) {
  const run = reading.run;
  let asked = false;
  return ({ agent, args }) => {
    if (agent !== CHECKER) return null;
    if (asked) return { answer: "The page takes one check per section. Reply with the first check's answer." };
    asked = true;
    const rewrite = String(args?.rewrite ?? "").trim();
    if (!rewrite) {
      reading.hold(id, "The writer handed over an empty rewrite.");
      return { answer: "held" };
    }
    const offered = reading.proposeRewrite(id, rewrite);
    if (!offered.ok) return { answer: JSON.stringify(offered) };
    const answered = (text) => {
      const said = verdictOf(text);
      if (said) reading.recordCheck(id, said.verdict, said.problems);
      else reading.settle(id, run, { by: "unchecked", message: `The second agent’s answer couldn’t be read, so this part keeps ${reading.page.publisher}’s words.` });
    };
    return { request: reading.checkerRequest(id), answered: verdictInAnswer ? answered : undefined };
  };
}

async function runOnce(engine, reading, id, style, signal, options) {
  const stop = new AbortController();
  const run = engine.run(reading.writerRequest(id, style), { alone: true, signal: AbortSignal.any([signal, stop.signal]), onAgentCall: checkerInput(reading, id, options) });
  try {
    await Promise.race([run, reading.until(id, settled)]);
  } finally {
    stop.abort();
  }
}

export async function readPart(engine, reading, id, style, signal, options) {
  await runOnce(engine, reading, id, style, signal, options);
  if (reading.find(id)?.state === "writing") await runOnce(engine, reading, id, style, signal, options);
}

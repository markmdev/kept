import { settled } from "./reading.js";
import { words } from "./words.js";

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

export function checkerInput(reading, id, run, { verdictInAnswer = false } = {}) {
  let asked = false;
  return ({ agent, args, span }) => {
    if (agent !== CHECKER) return null;
    if (asked) return { answer: "The page takes one check per section. Reply with the first check's answer." };
    asked = true;
    const rewrite = String(args?.rewrite ?? "").trim();
    if (!rewrite) {
      reading.hold(id, words(reading.page.lang).emptyRewrite, run);
      return { answer: "held" };
    }
    const offered = reading.proposeRewrite(id, rewrite, run);
    if (!offered.ok) return { answer: JSON.stringify(offered) };
    const answered = (text) => {
      const said = verdictOf(text);
      if (said) reading.recordCheck(id, said.verdict, said.problems, span);
      else reading.settle(id, run, { by: "unchecked", message: words(reading.page.lang).unreadable(reading.page.publisher) });
    };
    return { request: reading.checkerRequest(id, span, run), answered: verdictInAnswer ? answered : undefined };
  };
}

export const BORROWED = "plain_words";

export function borrowedInput(reading, id, style, run) {
  const checker = checkerInput(reading, id, run, { verdictInAnswer: true });
  return (call) => (call.agent === BORROWED ? { request: reading.writerRequest(id, style) } : checker(call));
}

async function runOnce(engine, reading, id, style, signal, borrowed, run) {
  const stop = new AbortController();
  const call = engine.run(borrowed ? reading.partLine(id, style) : reading.writerRequest(id, style), {
    alone: true,
    signal: AbortSignal.any([signal, stop.signal]),
    onAgentCall: borrowed ? borrowedInput(reading, id, style, run) : checkerInput(reading, id, run),
  });
  try {
    await Promise.race([call, reading.until(id, settled)]);
  } finally {
    stop.abort();
  }
}

export async function readPart(engine, reading, id, style, signal, { borrowed = false, run = reading.run } = {}) {
  await runOnce(engine, reading, id, style, signal, borrowed, run);
  if (run === reading.run && reading.find(id)?.state === "writing") await runOnce(engine, reading, id, style, signal, borrowed, run);
}

const asking = new WeakMap();

function consentOf(engine) {
  if (asking.has(engine)) return asking.get(engine);
  const consent = { open: 0, listeners: new Set() };
  const ask = engine.requestConsent.bind(engine);
  const tell = () => consent.listeners.forEach((listener) => listener(consent.open > 0));
  engine.requestConsent = async (info) => {
    if (consent.open++ === 0) tell();
    try {
      return await ask(info);
    } finally {
      if (--consent.open === 0) tell();
    }
  };
  asking.set(engine, consent);
  return consent;
}

function timeLimit(seconds, consent) {
  const stop = new AbortController();
  let left = seconds * 1000;
  let since = 0;
  let timer = null;
  const count = () => {
    since = Date.now();
    timer = setTimeout(() => stop.abort(Object.assign(new Error("slow"), { slow: true })), left);
  };
  const pause = () => {
    clearTimeout(timer);
    left -= Date.now() - since;
  };
  const asked = (open) => (open ? pause() : count());
  consent.listeners.add(asked);
  if (!consent.open) count();
  return {
    signal: stop.signal,
    over: new Promise((_, fail) => stop.signal.addEventListener("abort", () => fail(stop.signal.reason), { once: true })),
    clear: () => {
      clearTimeout(timer);
      consent.listeners.delete(asked);
    },
  };
}

export async function readWithin(engine, reading, id, style, run, { seconds, read }) {
  const say = words(reading.page.lang);
  const publisher = reading.page.publisher;
  const limit = timeLimit(seconds, consentOf(engine));
  try {
    await Promise.race([read(engine, id, style, limit.signal, run), limit.over]);
    reading.settle(id, run, { by: "unchecked", message: say.stopped(say.keeps(publisher)) });
  } catch (error) {
    reading.settle(id, run, error.slow
      ? { by: "slow", message: say.slow(seconds, say.keeps(publisher)) }
      : { by: "error", message: say.failed(String(error.message || error).slice(0, 200), publisher) });
  } finally {
    limit.clear();
  }
}

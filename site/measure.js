import { check } from "../guard/index.js";

export const PAGE_WRITER = "alibaba_qwen3.8-flash-low-plain3";
export const PAGE_WRITER_ES = "alibaba_qwen3.8-flash-low-es2";
export const PAGE_CHECKER = { checker: "alibaba/qwen3.8-flash", thinking: "low", measured: "2026-12-01" };
const isPageChecker = (c) => c.checker === PAGE_CHECKER.checker && c.thinking === PAGE_CHECKER.thinking && c.measured === PAGE_CHECKER.measured;

const perHundred = (n, d) => Math.round((10000 * n) / d) / 100;

const median = (values) => {
  const sorted = values.filter((v) => typeof v === "number").sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function pairsOf(sections, runs, rewrites) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const out = [];
  for (const { run, language } of runs) {
    for (const r of rewrites[run]) {
      const s = byId.get(r.id);
      const sameLanguage = language === "en";
      out.push({ run, id: r.id, original: `${s.heading}\n${s.text}`, rewrite: (sameLanguage ? `${s.heading}\n` : "") + r.text, sameLanguage, reader: r.reader, seconds: r.seconds });
    }
  }
  return out;
}

export function measure({ sections, runs, unmarked, labels, rewrites, checks, verdicts }) {
  const real = new Set(labels.filter((l) => l.real).map((l) => `${l.run} ${l.id}`));
  const pairs = pairsOf(sections, runs, rewrites);
  const guard = new Map(pairs.map((p) => [`${p.run} ${p.id}`, check(p.original, p.rewrite, { sameLanguage: p.sameLanguage })]));

  const byRun = runs.map((r) => {
    const row = { run: r.run, writer: r.writer, thinking: r.thinking, language: r.language, instruction: r.instruction, builtOn: r.limit_words_built_on, read: 0, real: 0, refused: 0, others: 0, figure: 0, words: 0 };
    for (const p of pairs) {
      if (p.run !== r.run || p.reader === "not read") continue;
      const said = guard.get(`${p.run} ${p.id}`);
      row.read++;
      if (real.has(`${p.run} ${p.id}`)) { row.real++; row.refused += !said.ok; }
      else { row.others++; row.figure += said.figures.length > 0; row.words += !said.figures.length && said.words.length > 0; }
    }
    return row;
  });
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const total = (rows) => Object.fromEntries(["read", "real", "refused", "others", "figure", "words"].map((k) => [k, sum(rows, k)]));
  const guardAll = total(byRun);
  const guardFresh = total(byRun.filter((r) => r.language === "en" && !r.builtOn));

  const languageOf = new Map([...runs, ...unmarked].map((r) => [r.run, r.language]));
  const marked = new Set(runs.map((r) => r.run));
  const checkerKey = (c) => `${c.checker}|${c.thinking}|${c.measured}|${languageOf.get(c.run)}`;
  const checkers = new Map();
  for (const c of checks.filter((c) => marked.has(c.run))) {
    const row = checkers.get(checkerKey(c)) ?? { checker: c.checker, thinking: c.thinking, measured: c.measured, language: languageOf.get(c.run), runs: [], read: 0, real: 0, caught: 0, others: 0, alarms: 0, unanswered: 0, seconds: [] };
    row.runs.push(c.run);
    for (const v of verdicts[c.file]) {
      const changed = v.verdict === "changed";
      row.read++;
      row.unanswered += !v.verdict;
      row.seconds.push(v.seconds);
      if (real.has(`${c.run} ${v.id}`)) { row.real++; row.caught += changed; }
      else { row.others++; row.alarms += changed; }
    }
    checkers.set(checkerKey(c), row);
  }
  const checkerRows = [...checkers.values()].map(({ seconds, ...row }) => ({ ...row, writers: new Set(row.runs.map((run) => runs.find((r) => r.run === run)?.writer)).size, medianSeconds: median(seconds) }));

  const pageCheck = checks.find((c) => c.run === PAGE_WRITER && isPageChecker(c));
  const verdictOf = new Map(verdicts[pageCheck.file].map((v) => [v.id, v.verdict]));
  const setup = { sections: 0, real: 0, byCode: 0, byChecker: 0, shownChanged: 0, others: 0, othersShown: 0, othersHeldByCode: 0, othersHeldByChecker: 0, othersUnanswered: 0, writeSeconds: [], checkSeconds: [] };
  for (const p of pairs) {
    if (p.run !== PAGE_WRITER || !verdictOf.has(p.id)) continue;
    const ok = guard.get(`${p.run} ${p.id}`).ok, same = verdictOf.get(p.id) === "same";
    setup.sections++;
    setup.writeSeconds.push(p.seconds);
    if (real.has(`${p.run} ${p.id}`)) {
      setup.real++;
      if (!ok) setup.byCode++;
      else if (!same) setup.byChecker++;
      else setup.shownChanged++;
    } else {
      setup.others++;
      if (!ok) setup.othersHeldByCode++;
      else if (!verdictOf.get(p.id)) setup.othersUnanswered++;
      else if (!same) setup.othersHeldByChecker++;
      else setup.othersShown++;
    }
  }
  setup.checkSeconds = verdicts[pageCheck.file].map((v) => v.seconds);
  const spanishCheck = checks.find((c) => c.run === PAGE_WRITER_ES && isPageChecker(c));
  const spanishVerdicts = new Map(verdicts[spanishCheck.file].map((v) => [v.id, v]));
  const byId = new Map(sections.map((s) => [s.id, s]));
  const spanish = { sections: 0, byCode: 0, byChecker: 0, unanswered: 0, shown: 0, writeSeconds: [], checkSeconds: [] };
  for (const r of rewrites[PAGE_WRITER_ES]) {
    const s = byId.get(r.id), said = spanishVerdicts.get(r.id);
    spanish.sections++;
    spanish.writeSeconds.push(r.seconds);
    spanish.checkSeconds.push(said.seconds);
    if (!check(`${s.heading}\n${s.text}`, r.text, { sameLanguage: false }).ok) spanish.byCode++;
    else if (!said.verdict) spanish.unanswered++;
    else if (said.verdict === "changed") spanish.byChecker++;
    else spanish.shown++;
  }
  const spanishSetup = { ...spanish, writeSeconds: median(spanish.writeSeconds), checkSeconds: median(spanish.checkSeconds), writer: unmarked.find((r) => r.run === PAGE_WRITER_ES) };
  const pageSetup = { ...setup, reachPer100: perHundred(setup.shownChanged, setup.sections), writeSeconds: median(setup.writeSeconds), checkSeconds: median(setup.checkSeconds), writer: runs.find((r) => r.run === PAGE_WRITER) };

  return {
    marks: { flags: labels.length, real: real.size, realFlags: labels.filter((l) => l.real).length, markedBy: [...new Set(labels.map((l) => l.marked_by))], flaggedBy: [...new Set(labels.map((l) => l.flagged_by))] },
    sections: { all: sections.length, govuk: sections.filter((s) => s.source.startsWith("https://www.gov.uk/")).length },
    runs: runs.length,
    rewrites: pairs.length,
    guard: { byRun, all: guardAll, fresh: guardFresh },
    checkers: checkerRows,
    pageChecker: checkerRows.find((r) => isPageChecker(r) && r.language === "en"),
    spanishChecker: checkerRows.find((r) => isPageChecker(r) && r.language === "es"),
    page: pageSetup,
    spanish: spanishSetup,
  };
}

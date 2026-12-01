import { readFileSync } from "node:fs";
import { check } from "../guard/index.js";
import { FORMULAS, body, english, level } from "../reading/level.js";
import { PAGE_CHECKER } from "../site/measure.js";
import { claroPage } from "../site/claro.js";
import { checks, pairs, runs, sections, verdicts } from "./load.js";

const CLARO = "claro-irs-es-2026-12-01";
const round = (x) => (x === null ? null : Math.round(x * 100) / 100);
const figures = (said) => Object.fromEntries(Object.entries(said).map(([k, v]) => [k, ["grade", "ease", "fernandezHuerta"].includes(k) ? round(v) : v]));
const median = (values) => {
  const sorted = values.filter((v) => v !== null).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = sorted.length >> 1;
  return round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
};
const scoreOf = (said) => said.grade ?? said.fernandezHuerta;

/** Reading level of every original, every rewrite and, where a page checker read it, the version a reader is shown. */
export function reading() {
  const claro = claroPage(JSON.parse(readFileSync(new URL("../second/irs-simple-ira.json", import.meta.url), "utf8")));
  const claroId = (id) => `${claro.path}#${id.slice(1)}`;
  const original = new Map([...Object.values(sections), ...claro.sections.map((s) => ({ ...s, id: claroId(s.id) }))].map((s) => [s.id, english(s.text)]));
  const pageVerdicts = new Map(checks.filter((c) => c.checker === PAGE_CHECKER.checker && c.thinking === PAGE_CHECKER.thinking && c.measured === PAGE_CHECKER.measured)
    .map((c) => [c.run, new Map(verdicts(c.file).map((v) => [v.id, v.verdict]))]));
  const shownOf = (ok, verdict) => (ok && verdict === "same" ? "rewrite" : "original");

  const parts = [];
  for (const { run, id, original: text, rewrite, sameLanguage } of pairs()) {
    const language = sameLanguage ? "en" : "es";
    const part = { run, id, language, rewrite: level(body(rewrite, sections[id].heading), language) };
    const said = pageVerdicts.get(run);
    if (said?.has(id)) part.shown = shownOf(check(text, rewrite, { sameLanguage }).ok, said.get(id));
    parts.push(part);
  }
  const live = JSON.parse(readFileSync(new URL(`live/${CLARO}.json`, import.meta.url), "utf8"));
  for (const s of live.sections) {
    const id = claroId(s.id), section = claro.sections.find((c) => c.id === s.id);
    const ok = check(`${section.heading}\n${section.text}`, s.text, { sameLanguage: false }).ok;
    parts.push({ run: CLARO, id, language: "es", rewrite: level(body(s.text, section.heading), "es"), shown: shownOf(ok, s.verdict) });
  }

  const medians = [...new Set(parts.map((p) => p.run))].map((run) => {
    const own = parts.filter((p) => p.run === run);
    const language = own[0].language;
    const before = own.map((p) => original.get(p.id));
    const row = {
      run, language, parts: own.length,
      original: { grade: median(before.map((o) => o.grade)), ease: median(before.map((o) => o.ease)) },
      rewrite: language === "en" ? { grade: median(own.map((p) => p.rewrite.grade)) } : { fernandezHuerta: median(own.map((p) => p.rewrite.fernandezHuerta)) },
    };
    if (own.every((p) => p.shown)) {
      const shown = own.map((p) => (p.shown === "rewrite" ? scoreOf(p.rewrite) : language === "en" ? original.get(p.id).grade : null));
      row.shown = language === "en" ? { grade: median(shown) } : { fernandezHuerta: median(shown), rewritten: own.filter((p) => p.shown === "rewrite").length };
      if (language === "en") row.shown.rewritten = own.filter((p) => p.shown === "rewrite").length;
    }
    return row;
  });

  return {
    formulas: FORMULAS,
    scales: { en: "grade: Flesch-Kincaid grade, lower is easier", es: "fernandezHuerta: 0 to 100, higher is easier; an English original's Flesch reading ease is on the same scale" },
    originals: Object.fromEntries([...original].map(([id, said]) => [id, figures(said)])),
    medians,
    parts: parts.map((p) => ({ ...p, rewrite: figures(p.rewrite) })),
  };
}

/** reading() as the file benchmark/reading.json holds it: one part to a line. */
export function asFile(data) {
  const { parts, ...rest } = data;
  return JSON.stringify(rest, null, 1).replace(/\n}$/, `,\n "parts": [\n${parts.map((p) => "  " + JSON.stringify(p)).join(",\n")}\n ]\n}\n`);
}

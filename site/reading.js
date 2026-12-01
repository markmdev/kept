import { check } from "../guard/index.js";
import { counted } from "../guard/facts.js";

export const STYLES = {
  plain: { name: "plain English", label: "Plain English", sameLanguage: true },
  es: { name: "Spanish", label: "Español", sameLanguage: false },
};

export function styleOf(text) {
  return /spanish|español/i.test(text) ? "es" : "plain";
}

export function sectionIdOf(text) {
  return /\bs\d+\b/i.exec(text)?.[0].toLowerCase() ?? null;
}

export const settled = (section) => section.state === "plain" || section.state === "held";

export class Reading {
  constructor() {
    this.page = null;
    this.sections = new Map();
    this.listeners = new Set();
    this.run = 0;
  }

  load(page) {
    this.page = page;
    this.sections = new Map(page.sections.map((s) => [s.id, Reading.fresh(s)]));
    this.run += 1;
    this.emit();
  }

  static fresh(section) {
    return { ...section, state: "original", style: null, rewrite: null, figures: 0, held: null, refused: [], checker: null, planted: null };
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(id = null) {
    for (const listener of this.listeners) listener(id);
  }

  original(section) {
    return section.heading ? `${section.heading}\n${section.text}` : section.text;
  }

  start(style, ids = null, planted = null) {
    this.run += 1;
    for (const [id, section] of this.sections) {
      const runs = !ids || ids.includes(id);
      this.sections.set(id, { ...Reading.fresh(section), state: runs ? "writing" : "original", style, planted: runs ? planted : null });
    }
    this.emit();
    return this.run;
  }

  reset() {
    this.run += 1;
    for (const [id, section] of this.sections) this.sections.set(id, Reading.fresh(section));
    this.emit();
  }

  set(id, change) {
    const next = { ...this.sections.get(id), ...change };
    this.sections.set(id, next);
    this.emit(id);
    return next;
  }

  find(id) {
    const section = this.sections.get(String(id || "").trim().toLowerCase());
    return section ?? null;
  }

  partLine(id, style) {
    return `Section ${this.find(id).id}. Style: ${STYLES[style].name}.`;
  }

  writerRequest(id, style) {
    const section = this.find(id);
    const words = section.planted ? `${this.original(section)}\n\n${section.planted}` : this.original(section);
    return `${this.partLine(id, style)}${section.heading ? " The first line is its heading." : ""}\n<original>\n${words}\n</original>`;
  }

  checkerRequest(id, checker, run) {
    const pair = this.getRewrite(id, checker, run);
    return pair.ok ? `Section ${pair.id}.\n<original>\n${pair.original}\n</original>\n<rewrite>\n${pair.rewrite}\n</rewrite>` : null;
  }

  until(id, done) {
    return new Promise((resolve) => {
      const check = () => {
        const section = this.find(id);
        if (section && !done(section)) return;
        off();
        resolve(section);
      };
      const off = this.onChange(check);
      check();
    });
  }

  proposeRewrite(id, text, run) {
    const section = this.find(id);
    if (!section) return { ok: false, reason: `No section ${id} on this page.` };
    if (run !== this.run) return { ok: false, reason: `A newer read of this page has started. Section ${section.id} doesn't take this rewrite.` };
    if (section.state !== "writing") return { ok: false, reason: `Section ${section.id} is not waiting for a rewrite. Its answer is final.` };
    const rewrite = String(text || "").trim();
    if (!rewrite) return { ok: false, reason: "The rewrite is empty." };
    const said = check(this.original(section), (section.heading ? `${section.heading}\n` : "") + rewrite, { sameLanguage: STYLES[section.style].sameLanguage, dateOrder: this.page.dateOrder });
    if (!said.ok) {
      this.set(section.id, { state: "held", rewrite, held: { by: "code", reasons: said.reasons } });
      return { ok: false, reasons: said.reasons, reason: "The page keeps this section in its original words. Do not offer another rewrite." };
    }
    this.set(section.id, { state: "checking", rewrite, figures: counted(this.original(section)).size });
    return { ok: true, next: "The page hands the original and your rewrite to condition_checker." };
  }

  getRewrite(id, checker, run) {
    const section = this.find(id);
    if (!section) return { ok: false, reason: `No section ${id} on this page.` };
    if (run !== this.run || section.state !== "checking") return { ok: false, reason: `Section ${section.id} has no rewrite waiting to be checked.` };
    this.set(section.id, { checker: { span: checker, run } });
    return { ok: true, id: section.id, original: this.original(section), rewrite: section.rewrite };
  }

  recordCheck(id, verdict, problems, checker) {
    const section = this.find(id);
    if (!section) return { ok: false, reason: `No section ${id} on this page.` };
    if (section.state !== "checking" || section.checker?.span !== checker || section.checker.run !== this.run) return { ok: false, reason: `Section ${section.id} has no rewrite this checker was given.` };
    if (verdict === "same") {
      this.set(section.id, { state: "plain" });
      return { ok: true, shown: true };
    }
    this.set(section.id, { state: "held", held: { by: "checker", problems: problems.filter((p) => p && (p.original || p.rewrite)) } });
    return { ok: true, shown: false };
  }

  hold(id, reason, run) {
    const section = this.find(id);
    if (!section || run !== this.run || (section.state !== "writing" && section.state !== "checking")) return;
    this.set(section.id, { state: "held", held: { by: "code", reasons: [reason] } });
  }

  settle(id, run, why) {
    const section = this.find(id);
    if (!section || run !== this.run || section.state === "plain" || section.state === "held") return;
    this.set(section.id, { state: "held", held: { by: why.by, message: why.message } });
  }

  counts() {
    const out = { plain: 0, held: 0, busy: 0, original: 0 };
    for (const section of this.sections.values()) {
      if (section.state === "plain") out.plain += 1;
      else if (section.state === "held") out.held += 1;
      else if (section.state === "original") out.original += 1;
      else out.busy += 1;
    }
    return out;
  }
}

export const reading = new Reading();

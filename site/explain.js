import { counted } from "../guard/facts.js";
import { FIGURE } from "../guard/limits.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const UNITS = { d: ["day", "days"], w: ["week", "weeks"], mo: ["month", "months"], y: ["year", "years"], h: ["hour", "hours"], min: ["minute", "minutes"] };

export function figureWords(f) {
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f))) return `${Number(m[3])} ${MONTHS[m[2] - 1]} ${m[1]}`;
  if ((m = /^(\d{4})-(\d{2})$/.exec(f))) return `${MONTHS[m[2] - 1]} ${m[1]}`;
  if ((m = /^(\d{2})-(\d{2})$/.exec(f))) return `${Number(m[2])} ${MONTHS[m[1] - 1]}`;
  if ((m = /^(\d{2}):(\d{2})$/.exec(f))) {
    const h = Number(m[1]);
    return `${h % 12 || 12}${m[2] === "00" ? "" : ":" + m[2]}${h < 12 ? "am" : "pm"}`;
  }
  if ((m = /^(-?[\d.]+)(d|w|mo|y|h|min)$/.exec(f))) return `${m[1]} ${UNITS[m[2]][m[1] === "1" ? 0 : 1]}`;
  if ((m = /^p(\d+)$/.exec(f))) return `${m[1]}p`;
  return f;
}

const sentences = (text) => text.replaceAll("’", "'").split(/(?<=[.!?:])\s+|\n+/).map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)]|#{1,4})\s+/, "").trim()).filter(Boolean);
const shown = (key) => key.slice(key.indexOf(":") + 1);
const tokens = (s) => s.match(/[\p{L}\p{N}£$%.,:'’-]+/gu) ?? [];
const bare = (t) => t.toLowerCase().replaceAll("’", "'").replace(/[.,:;]+$/, "");

export function lostWords(original, rewrite) {
  const a = tokens(original), b = tokens(rewrite).map(bare);
  const n = a.length, m = b.length;
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) table[i][j] = bare(a[i]) === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const kept = new Array(n).fill(false);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (bare(a[i]) === b[j]) { kept[i] = true; i++; j++; }
    else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  const runs = [];
  for (let i = 0; i < n; i++) {
    if (kept[i]) continue;
    const last = runs.at(-1);
    if (last && i - last.to <= 3) last.to = i + 1;
    else runs.push({ from: i, to: i + 1 });
  }
  return runs.map((r) => a.slice(r.from, r.to).join(" ").replace(/[.,:;]+$/, "")).filter((w) => /[\p{L}\p{N}]/u.test(w));
}

function figureAt(text, figure) {
  for (const s of sentences(text)) {
    for (const m of s.matchAll(FIGURE)) {
      if ([...counted(m[0]).keys()].some((k) => shown(k) === figure)) return { sentence: s, at: m.index, end: m.index + m[0].length };
    }
  }
  return null;
}

function window(found, before, after) {
  const head = found.sentence.slice(0, found.at).trim().split(/\s+/).filter(Boolean);
  const tail = found.sentence.slice(found.end).trim().split(/\s+/).filter(Boolean);
  const pre = head.slice(Math.max(0, head.length - before));
  const post = [];
  for (const word of tail.slice(0, after)) {
    if (word.startsWith("(")) break;
    post.push(word);
    if (/[.,;:]$/.test(word)) break;
  }
  return [...pre, found.sentence.slice(found.at, found.end).trim(), ...post].filter(Boolean).join(" ").replace(/\s+/g, " ").trim().replace(/[.,;:]$/, "");
}

const LIMIT_WORDS = /\b(?:at least|no less than|a minimum of|up to|no more than|a maximum of|more than|over|less than|under|below|by|no later than|until|before|after|within|from|since|al menos|como mínimo|hasta|más de|menos de|a más tardar el|antes de|después de|dentro de|desde|a partir de)\b/giu;

function limitWindow(original, rewrite, figure) {
  const o = figureAt(original, figure), r = figureAt(rewrite, figure);
  if (!o) return null;
  const head = o.sentence.slice(0, o.at);
  const limits = [...head.matchAll(LIMIT_WORDS)].filter((m) => o.at - (m.index + m[0].length) < 30);
  const start = limits.length ? limits.at(-1).index : o.at;
  const said = [o.sentence.slice(start, o.end), window({ ...o, at: o.end, end: o.end }, 0, 2)].join(" ").replace(/\s+/g, " ");
  return { original: said.trim().replace(/[.,;:]$/, ""), rewrite: r ? window(r, 2, 2) : "", limit: limits.length ? limits.at(-1)[0] : null };
}

function bestSentence(text, said) {
  const words = new Set(tokens(said).map(bare));
  let best = null, score = -1;
  for (const s of sentences(text)) {
    const shared = tokens(s).map(bare).filter((t) => words.has(t)).length;
    if (shared > score) { best = s; score = shared; }
  }
  return best ?? "";
}

export function explain(held, original, rewrite, { publisher, version }) {
  if (held.by === "checker") {
    return held.problems.map((p) => ({ original: p.original, rewrite: p.rewrite, lost: p.rewrite ? lostWords(p.original, p.rewrite) : [p.original] }));
  }
  if (held.by !== "code") return [{ note: held.message }];
  const out = [];
  const added = held.reasons.flatMap((r) => /^added by the rewrite: (.+)$/.exec(r)?.[1].split(", ") ?? []);
  const swapped = new Set();
  const swapFor = (found) => {
    let best = null, score = 0;
    for (const g of added) {
      const r = !swapped.has(g) && figureAt(rewrite, g);
      if (!r) continue;
      const words = new Set(tokens(r.sentence).map(bare));
      const shared = tokens(found.sentence).map(bare).filter((t) => words.has(t)).length;
      if (shared > score) { best = { g, r }; score = shared; }
    }
    if (best) swapped.add(best.g);
    return best?.r ?? null;
  };
  for (const reason of held.reasons) {
    let m;
    if ((m = /^'([^']+)' beside (.+?) (?:is gone|became '([^']+)'|is kept \d+ of \d+ times)$/.exec(reason))) {
      const w = limitWindow(original, rewrite, m[2]);
      out.push(w ? { original: w.original, rewrite: w.rewrite, lost: w.limit ? [{ phrase: w.limit, within: w.original }] : lostWords(w.original, w.rewrite) } : { note: `The ${version} lost '${m[1]}' beside ${figureWords(m[2])}.` });
    } else if ((m = /^(?:'will (\w+)' or 'must \w+' became 'may \w+'|'([^']+)' is gone) (?:in|from): (.+)$/s.exec(reason))) {
      const said = m[3];
      const was = bestSentence(original, said);
      out.push({ original: was, rewrite: said, lost: lostWords(was, said) });
    } else if ((m = /^missing from the rewrite: (.+)$/.exec(reason))) {
      for (const f of m[1].split(", ")) {
        const o = figureAt(original, f);
        const r = o && swapFor(o);
        out.push({ original: o ? window(o, 4, 3) : figureWords(f), rewrite: r ? window(r, 4, 3) : "", note: `The ${version} left out ${figureWords(f)}.`, lost: [o ? o.sentence.slice(o.at, o.end) : figureWords(f)] });
      }
    } else if ((m = /^added by the rewrite: (.+)$/.exec(reason))) {
      const left = m[1].split(", ").filter((g) => !swapped.has(g));
      if (left.length) out.push({ note: `The ${version} added ${left.map(figureWords).join(", ")}, which ${publisher} doesn't say here.` });
    } else if ((m = /^given fewer times than in the original: (.+)$/.exec(reason))) {
      out.push({ note: `The ${version} gives ${m[1].split(", ").map(figureWords).join(", ")} fewer times than ${publisher} does.` });
    } else if ((m = /^the list of (\d+) under 'both' or 'all'/.exec(reason))) {
      out.push({ note: `${publisher} lists ${m[1]} things that must all be true. The ${version} split them up, so each could read as enough on its own.` });
    } else {
      out.push({ note: reason });
    }
  }
  return out;
}

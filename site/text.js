import { counted } from "../guard/facts.js";
import { FIGURE } from "../guard/limits.js";

export const inSentence = (label) => String(label).replace(/^The /, "the ");

export const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const fold = (s) => s.toLowerCase().replaceAll("’", "'").replace(/\s+/g, " ");

function spans(text, { same = null, lost = [] }) {
  const marks = [];
  if (same) {
    for (const m of text.matchAll(FIGURE)) {
      const keys = [...counted(m[0]).keys()];
      if (keys.length && keys.every((k) => same.has(k))) marks.push({ from: m.index, to: m.index + m[0].length, kind: "f" });
    }
  }
  for (const item of lost) {
    const { phrase, within } = typeof item === "string" ? { phrase: item, within: null } : item;
    const outer = within ? phraseRegex(within)?.exec(text) : null;
    const scope = outer ? outer[0] : within ? "" : text;
    const m = phraseRegex(phrase)?.exec(scope);
    if (m) marks.push({ from: (outer?.index ?? 0) + m.index, to: (outer?.index ?? 0) + m.index + m[0].length, kind: "lost" });
  }
  marks.sort((a, b) => a.from - b.from || (a.kind === "lost" ? -1 : 1));
  let html = "", at = 0;
  for (const mark of marks) {
    if (mark.from < at) continue;
    html += inline(text.slice(at, mark.from)) + `<span class="${mark.kind}">${inline(text.slice(mark.from, mark.to))}</span>`;
    at = mark.to;
  }
  return html + inline(text.slice(at));
}

export function phraseRegex(phrase) {
  const words = String(phrase).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]")).join("\\s+"), "iu");
}

function inline(s) {
  return escape(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;

export function render(markdown, { heading = "", same = null, lost = [] } = {}) {
  const line = (s) => spans(s, { same, lost });
  const out = [];
  let list = null, table = null;
  const close = () => {
    if (list) out.push(nested(list.tag, list.items));
    if (table) out.push(`<div class="table"><table>${table.map((row, n) => `<tr>${row.map((cell) => (n === 0 ? `<th>${line(cell)}</th>` : `<td>${line(cell)}</td>`)).join("")}</tr>`).join("")}</table></div>`);
    list = null;
    table = null;
  };
  for (const raw of String(markdown).replaceAll("\r", "").split(/\n\s*\n|\n(?=\s*(?:[-*•]|\d+[.)])\s|\s*\||#{2,4}\s)/)) {
    const block = raw.trim();
    if (!block) continue;
    if (/^#{1,4}\s/.test(block)) {
      close();
      const text = block.replace(/^#{1,4}\s+/, "");
      if (fold(text) !== fold(heading)) out.push(`<h3>${line(text)}</h3>`);
      continue;
    }
    if (block.startsWith("|")) {
      if (list) close();
      const cells = block.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      (table ??= []).push(cells);
      continue;
    }
    if (BULLET.test(block)) {
      if (table) close();
      const depth = Math.min(2, Math.floor(/^[ \t]*/.exec(raw.replace(/^\n+/, ""))[0].replace(/\t/g, "  ").length / 2));
      const tag = /^\s*\d+[.)]\s/.test(block) ? "ol" : "ul";
      if (list && list.tag !== tag && depth === 0) close();
      list ??= { tag, items: [] };
      list.items.push({ depth, tag, html: line(block.replace(BULLET, "")).replace(/\n/g, "<br>") });
      continue;
    }
    close();
    if (block === "Example") out.push('<p class="eg">Example</p>');
    else out.push(`<p>${line(block).replace(/\n/g, "<br>")}</p>`);
  }
  close();
  return out.join("");
}

function nested(tag, items) {
  let html = `<${tag}>`;
  const open = [tag];
  items.forEach((item, n) => {
    const depth = Math.min(item.depth, open.length);
    if (n > 0) {
      while (open.length - 1 > depth) html += `</li></${open.pop()}>`;
      if (depth === open.length) {
        html += `<${item.tag}>`;
        open.push(item.tag);
      } else html += "</li>";
    }
    html += `<li>${item.html}`;
  });
  while (open.length) html += `</li></${open.pop()}>`;
  return html;
}

export function figuresOf(text) {
  return new Set(counted(text).keys());
}

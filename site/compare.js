const STOP = new Set("the and you your for are not but can has was any all its who that this with from they them then also when have this these those of to a an in on or if is be it as at by".split(" "));

function words(s) {
  const raw = s.toLowerCase().replaceAll("’", "'").match(/[\p{L}\p{N}£$%']+(?:[.,]\d+)?/gu) ?? [];
  const out = new Set(raw.filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.slice(0, 6)));
  for (let i = 1; i < raw.length; i++) out.add(`${raw[i - 1]} ${raw[i]}`);
  return out;
}

export function units(markdown) {
  const out = [];
  for (const block of String(markdown).replaceAll("\r", "").split(/\n\s*\n|\n(?=\s*(?:[-*•]|\d+[.)])\s|\s*\||#{2,4}\s)|(?<=^#{2,4}\s[^\n]*)\n/m)) {
    const text = block.trim();
    if (!text || /^\|?\s*:?-{2,}/.test(text)) continue;
    out.push(text);
  }
  return out;
}

const sentences = (unit) => (/^\s*(?:[-*•|]|\d+[.)]|#{2,4})\s/.test(unit) ? [unit] : unit.split(/(?<=[.!?])\s+(?=[A-Z¿¡])/));

function score(a, b) {
  const hits = [...a].filter((x) => b.has(x)).length;
  return hits / Math.max(1, a.size) + hits / Math.max(1, b.size) / 2;
}

const bare = (s) => s.replace(/^#{1,4}\s+/, "").trim().toLowerCase();

export function pairUp(original, rewrite, heading = "") {
  const left = units(original);
  const right = units(rewrite).flatMap(sentences).filter((u) => !heading || bare(u) !== bare(heading));
  const rows = left.map((text) => ({ original: text, rewrite: [] }));
  if (!left.length || !right.length) return rows;
  const lw = left.map(words), rw = right.map(words);
  const best = right.map(() => new Array(left.length).fill(-Infinity));
  const from = right.map(() => new Array(left.length).fill(0));
  for (let j = 0; j < right.length; j++) {
    let top = -Infinity, at = 0;
    for (let i = 0; i < left.length; i++) {
      const here = score(rw[j], lw[i]);
      if (j === 0) { best[j][i] = here; continue; }
      if (best[j - 1][i] > top) { top = best[j - 1][i]; at = i; }
      best[j][i] = top + here;
      from[j][i] = at;
    }
  }
  const last = best.at(-1);
  let i = last.indexOf(Math.max(...last));
  for (let j = right.length - 1; j >= 0; j--) {
    rows[i].rewrite.unshift(right[j]);
    i = from[j][i];
  }
  return rows;
}

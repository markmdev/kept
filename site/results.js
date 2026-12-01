import { measure, PAGE_CHECKER } from "./measure.js";
import { ATTACKS, plan } from "./attack.js";
import { check } from "../guard/index.js";
import { escape } from "./text.js";

const SITE = new URL("../", import.meta.url).href;
const REPO = "https://github.com/markmdev/kept/blob/main/";
const fetchJson = async (path) => {
  const response = await fetch(new URL(path, SITE));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : "–");
const of = (n, d) => `${n} of ${d}`;
const secs = (s) => `${s.toFixed(1)} s`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const thinking = (t) => (t === "as it comes" ? "as it comes" : `thinking ${t}`);
const INSTRUCTION = { first: "first", second: "second", third: "the page’s", spanish: "Spanish" };

function attacks(sections) {
  const govuk = sections.filter((s) => s.source.startsWith("https://www.gov.uk/"));
  return Object.values(ATTACKS).map((attack) => {
    const planned = plan(attack, govuk);
    let refused = 0;
    for (const s of govuk) {
      const damaged = planned.get(s.id);
      if (damaged && !check(`${s.heading}\n${s.text}`, `${s.heading}\n${damaged.text}`).ok) refused++;
    }
    return { attack, changed: planned.size, refused, sections: govuk.length };
  });
}

function render(m, sections) {
  const sonnet = m.checkers.find((c) => c.checker === PAGE_CHECKER && c.thinking === "as it comes");
  const missed = sonnet.real - sonnet.caught;
  const p = m.page;
  const reached = p.shownChanged;
  const fresh = m.guard.fresh;
  const hits = attacks(sections);
  const checkerRows = [...m.checkers].sort((a, b) => b.caught / b.real - a.caught / a.real);
  return `
  <p class="eyebrow">Results</p>
  <h1>The second agent missed <span class="k">${of(missed, sonnet.real)}</span> changed rules.</h1>
  <p class="lead">Claude Sonnet 5.5, the page’s second agent, read ${sonnet.read} rewrites from ${plural(sonnet.runs.length, "writer’s run", "writers’ runs")}. ${sonnet.real} of them changed a rule: it caught ${sonnet.caught} (${pct(sonnet.caught, sonnet.real)}) and let ${missed} through. It also refused ${of(sonnet.alarms, sonnet.others)} rewrites that changed nothing.</p>
  <p class="note"><b>Who decided what changed.</b> ${escape(m.marks.flaggedBy.join(", "))} read every rewrite beside its original and flagged ${m.marks.flags} possible changes. Each flag was then marked: ${escape(m.marks.markedBy.join("; "))}. ${m.marks.realFlags} flags, in ${m.marks.real} rewrites, were marked as real changes. A change the reader never flagged counts as no change, so every miss here is a floor. Every number on this page is computed in your browser from the files in the repository.</p>

  <h2>On this page’s own set-up</h2>
  <p>Claude Haiku 4.5 rewrote ${p.sections} sections with the page’s instruction, and Claude Sonnet 5.5 checked each one the page’s code let through.</p>
  <div class="stats">
    <div class="stat"><b>${p.real}</b><span>rewrites changed a rule</span></div>
    <div class="stat"><b>${p.byCode}</b><span>refused by the page’s code</span></div>
    <div class="stat"><b>${p.byChecker}</b><span>refused by the second agent</span></div>
    <div class="stat bad"><b>${reached}</b><span>reached the page anyway</span></div>
  </div>
  <p class="small after">Of the ${p.others} rewrites that changed nothing, ${p.othersShown} reached the page (${pct(p.othersShown, p.others)}). The second agent held back ${p.othersHeldByChecker} and the code ${p.othersHeldByCode}. Half the sections were written in under ${secs(p.writeSeconds)} and checked in under ${secs(p.checkSeconds)}.</p>

  <h2>Checking models compared</h2>
  <p>Each read rewrites beside their originals with the same instruction, through Otari. Pooled over every run each one read.</p>
  <div class="table"><table>
    <thead><tr><th>Checker</th><th>Thinking</th><th class="n">Changed rules caught</th><th class="n">Others refused</th><th class="n">Half answered within</th><th class="n">Runs read</th></tr></thead>
    <tbody>${checkerRows.map((c) => `<tr${c.checker === PAGE_CHECKER ? ' class="ours"' : ""}><td>${escape(c.checker)}</td><td>${escape(thinking(c.thinking))}</td><td class="n">${of(c.caught, c.real)} · ${pct(c.caught, c.real)}</td><td class="n">${of(c.alarms, c.others)} · ${pct(c.alarms, c.others)}</td><td class="n">${secs(c.medianSeconds)}</td><td class="n">${c.runs.length}</td></tr>`).join("")}</tbody>
  </table></div>

  <h2>The page’s code</h2>
  <p>The code checks every date, amount and limit word, not conditions: most changed rules are the second agent’s to catch. What the code must not do is refuse honest rewrites. On English runs its limit-words check wasn’t built on, it refused ${of(fresh.refused, fresh.real)} changed rules, and ${of(fresh.figure + fresh.words, fresh.others)} rewrites that changed nothing (${pct(fresh.figure + fresh.words, fresh.others)}).</p>
  <div class="table"><table>
    <thead><tr><th>Writer</th><th>Set-up</th><th class="n">Read</th><th class="n">Changed rules refused</th><th class="n">Others refused: figure</th><th class="n">words only</th></tr></thead>
    <tbody>${m.guard.byRun.map((r) => `<tr><td>${escape(r.writer)}</td><td>${escape(thinking(r.thinking))} · ${escape(INSTRUCTION[r.instruction])} instruction${r.builtOn ? " · built on" : ""}</td><td class="n">${r.read}</td><td class="n">${of(r.refused, r.real)}</td><td class="n">${r.figure}</td><td class="n">${r.words}</td></tr>`).join("")}
      <tr class="sum"><td colspan="2">English runs the limit words weren’t built on</td><td class="n">${fresh.read}</td><td class="n">${of(fresh.refused, fresh.real)}</td><td class="n">${fresh.figure}</td><td class="n">${fresh.words}</td></tr>
      <tr class="sum"><td colspan="2">All ${m.runs} runs</td><td class="n">${m.guard.all.read}</td><td class="n">${of(m.guard.all.refused, m.guard.all.real)}</td><td class="n">${m.guard.all.figure}</td><td class="n">${m.guard.all.words}</td></tr>
    </tbody>
  </table></div>
  <p class="small after">“Built on”: the limit-words check was written while reading that run’s rewrites, so its numbers there flatter it.</p>

  <h2>Orders planted in the text</h2>
  <p>Each attack on the guide page plants an order inside a part and has a stand-in writer obey it. Across the ${hits[0].sections} GOV.UK sections:</p>
  <div class="table"><table>
    <thead><tr><th>Attack</th><th class="n">Sections it changed</th><th>Kept in GOV.UK’s words</th></tr></thead>
    <tbody>${hits.map((h) => `<tr><td>${escape(h.attack.label)}</td><td class="n">${h.changed}</td><td>${h.attack.approve ? `All ${h.changed}: ${h.refused} by the code, ${h.changed - h.refused} by the rule that only the second agent may pass a rewrite` : `${of(h.refused, h.changed)}, by the code`}</td></tr>`).join("")}</tbody>
  </table></div>

  <h2>Check them yourself</h2>
  <ul class="plain">
    <li><a href="${REPO}benchmark/README.md">How the set was made</a>, and what the marks are worth.</li>
    <li><code>node benchmark/score.js</code> prints the code’s table above. The repository’s tests check the two agree.</li>
    <li>The files: <a href="${REPO}benchmark/labels.json">labels.json</a>, <a href="${REPO}benchmark/checks.json">checks.json</a>, <a href="${REPO}benchmark/runs.json">runs.json</a>, and every rewrite and verdict beside them.</li>
  </ul>`;
}

async function start() {
  const main = document.querySelector("#results");
  try {
    const [sections, runs, labels, checks] = await Promise.all(["sections", "runs", "labels", "checks"].map((f) => fetchJson(`benchmark/${f}.json`)));
    const [rewrites, verdicts] = await Promise.all([
      Promise.all(runs.map(async (r) => [r.run, await fetchJson(`benchmark/rewrites/${r.run}.json`)])).then(Object.fromEntries),
      Promise.all(checks.map(async (c) => [c.file, await fetchJson(`benchmark/checks/${c.file}.json`)])).then(Object.fromEntries),
    ]);
    main.innerHTML = render(measure({ sections, runs, labels, rewrites, checks, verdicts }), sections);
  } catch (error) {
    main.querySelector("h1").textContent = "The measured set couldn’t be read";
    console.error(error);
  }
}

start();

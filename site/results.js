import { ATTACKS, plan } from "./attack.js";
import { check } from "../guard/index.js";
import { escape } from "./text.js";
import { PAGE_WRITER } from "./measure.js";
import { FLAGGED, GROUPS } from "../benchmark/second-marker/score.js";

const REPO = "https://github.com/markmdev/kept/blob/main/";

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : "–");
const of = (n, d) => `${n} of ${d}`;
const secs = (s) => `${s.toFixed(1)} s`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const thinking = (t) => (t === "as it comes" ? "as it comes" : `thinking ${t}`);
const MODELS = {
  "alibaba/qwen3.8-flash": "Qwen 3.8 Flash",
  "alibaba/qwen-3.5-35b-a3b": "Qwen 3.5 35B",
  "anthropic/claude-haiku-4.5-latest": "Claude Haiku 4.5",
  "anthropic/claude-sonnet-5.5": "Claude Sonnet 5.5",
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "google/gemini-3.7-flash": "Gemini 3.7 Flash",
  "google/gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite",
};
const modelName = (id) => MODELS[id] ?? id;
const named = (id, t) => `${modelName(id)}${{ "as it comes": "", off: " with thinking off" }[t] ?? ` with ${t} thinking`}`;
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const INSTRUCTION = { first: "first", second: "second", third: "the page’s", spanish: "Spanish" };
const LANGUAGE = { en: "English", es: "Spanish" };
const SECOND_MARKER = "GPT-6.2-Sol";
const GROUP_NAMES = { [GROUPS.real]: "Real changes", [GROUPS.alarm]: "False alarms", [GROUPS.rest]: "Sample of the rest", [FLAGGED]: "Real changes and false alarms", all: "All" };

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

function secondMarking(said) {
  const group = Object.fromEntries(said.groups.map((g) => [g.group, g]));
  const real = group[GROUPS.real], alarm = group[GROUPS.alarm], rest = group[GROUPS.rest], all = group.all;
  return `
  <h2 id="second-marking">Independent second marking</h2>
  <p>To test the marks, a second model, ${SECOND_MARKER}, marked ${all.items} rewrites again, blind. It worked from its instructions and the shuffled items only, each a rewrite beside its original, and never saw the first marks or the second agent’s verdicts. The items are all ${real.items} rewrites on the page’s set-up marked as real changes, all ${alarm.items} the second agent held back that the marks call no change, and ${rest.items} of the rest, picked at random.</p>
  <div class="table"><table>
    <thead><tr><th>Group</th><th class="n">Items</th><th class="n">Agreed</th><th class="n">${SECOND_MARKER} said changed</th><th class="n">Cohen’s kappa</th></tr></thead>
    <tbody>${said.groups.map((g) => `<tr${g.group === FLAGGED || g === all ? ' class="sum"' : ""}><td>${GROUP_NAMES[g.group]}</td><td class="n">${g.items}</td><td class="n">${of(g.agreed, g.items)} · ${pct(g.agreed, g.items)}</td><td class="n">${g.bothChanged + g.onlyMarkerChanged}</td><td class="n">${g.kappa ?? "not readable"}</td></tr>`).join("")}</tbody>
  </table></div>
  <p class="small after">Kappa can’t be read where every first mark in a group is the same; the agreed count is the measure there.</p>
  <p>The real changes hold up: it confirmed ${of(real.bothChanged, real.items)}. Of the ${rest.items} rewrites nobody flagged, it left ${rest.bothSame} unchanged. But of the ${alarm.items} rewrites the second agent held back as false alarms, it called ${alarm.onlyMarkerChanged} real changes of meaning, so the false alarms counted on this page are likely too many. It is the stricter marker: it also found changes in ${rest.onlyMarkerChanged} of the ${rest.items} unflagged rewrites, which fits the misses here being a floor.</p>`;
}

export function render(m, sections, level, said) {
  const ours = m.pageChecker;
  const missed = ours.real - ours.caught;
  const writer = m.page.writer;
  const p = m.page;
  const reached = p.shownChanged;
  const sameModel = writer.writer === ours.checker && writer.thinking === ours.thinking;
  const fresh = m.guard.fresh;
  const hits = attacks(sections);
  const grade = level.medians.find((r) => r.run === PAGE_WRITER);
  const checkerRows = [...m.checkers].sort((a, b) => b.caught / b.real - a.caught / a.real);
  const es = m.spanishChecker;
  const sp = m.spanish;
  return `
  <p class="eyebrow">Results</p>
  <h1>The second agent missed <span class="k">${of(missed, ours.real)}</span> changed rules.</h1>
  <p class="lead">${escape(named(ours.checker, ours.thinking))}, the page’s second agent, read ${ours.read} rewrites from ${plural(ours.runs.length, "writer’s run", "writers’ runs")}. ${ours.real} of them changed a rule: it caught ${ours.caught} (${pct(ours.caught, ours.real)}) and let ${missed} through. It also held back ${of(ours.alarms, ours.others)} rewrites that changed nothing.${ours.unanswered ? ` It gave no verdict on ${plural(ours.unanswered, "other", "others")}, which the page keeps in the original words.` : ""} For a reader, <b>${p.reachPer100.toFixed(2)} real changes per 100 parts reach the page</b>. That counts the writer’s real changes that neither the page’s code nor the second agent stopped: ${reached} of the ${p.sections} parts in the test set, ${sameModel ? `written and checked by ${escape(named(writer.writer, writer.thinking))}` : `written by ${escape(named(writer.writer, writer.thinking))} and checked by ${escape(named(ours.checker, ours.thinking))}`}.</p>
  <p class="note"><b>Who decided what changed.</b> ${escape(m.marks.flaggedBy.join(", "))} read every rewrite beside its original and flagged ${m.marks.flags} possible changes. Each flag was then marked: ${escape(m.marks.markedBy.join("; "))}. ${m.marks.realFlags} flags, in ${m.marks.real} rewrites, were marked as real changes. A change the reader never flagged counts as no change, so every miss here is a floor. Every number on this page is computed in your browser from the files in the repository. A second model marked ${said.groups.at(-1).items} of these rewrites again, blind: <a href="#second-marking">how far it agrees</a>.</p>

  <h2>On this page’s own set-up</h2>
  <p>${escape(named(writer.writer, writer.thinking))} rewrote ${p.sections} sections with the page’s instruction, and ${sameModel ? "the same model" : escape(named(ours.checker, ours.thinking))} checked each one the page’s code let through.</p>
  <div class="stats">
    <div class="stat"><b>${p.real}</b><span>rewrites changed a rule</span></div>
    <div class="stat"><b>${p.byCode}</b><span>refused by the page’s code</span></div>
    <div class="stat"><b>${p.byChecker}</b><span>refused by the second agent</span></div>
    <div class="stat bad"><b>${reached}</b><span>reached the page anyway</span></div>
    <div class="stat grade"><b>${grade.original.grade.toFixed(2)} → ${grade.shown.grade.toFixed(2)}</b><span>reading grade as shown (Flesch-Kincaid, ${grade.parts} English parts; ${grade.rewrite.grade.toFixed(2)} if every rewrite were shown)</span></div>
  </div>
  <p class="small after">Of the ${p.others} rewrites that changed nothing, ${p.othersShown} reached the page (${pct(p.othersShown, p.others)}). The second agent held back ${p.othersHeldByChecker} and the code ${p.othersHeldByCode}${p.othersUnanswered ? `, and ${p.othersUnanswered} got no verdict` : ""}. Half the sections were written in under ${secs(p.writeSeconds)} and checked in under ${secs(p.checkSeconds)}.</p>

  <h2>In Spanish</h2>
  <p>The same second agent read ${es.read} Spanish rewrites from ${plural(es.runs.length, "writer’s run", "writers’ runs")} in the marked set. ${es.real} changed a rule: it caught ${es.caught} (${pct(es.caught, es.real)}) and let ${es.real - es.caught} through. It also held back ${of(es.alarms, es.others)} that changed nothing (${pct(es.alarms, es.others)}).${es.unanswered ? ` It gave no verdict on ${plural(es.unanswered, "other", "others")}.` : ""}</p>
  <p>On the page’s own Spanish set-up, ${escape(named(sp.writer.writer, sp.writer.thinking))} wrote ${sp.sections} sections with the page’s Spanish instruction and the second agent checked each one the code let through. Nobody has marked these rewrites yet, so there is no count of the changed rules among them.</p>
  <div class="stats">
    <div class="stat"><b>${sp.shown}</b><span>shown in Spanish</span></div>
    <div class="stat"><b>${sp.byCode}</b><span>refused by the page’s code</span></div>
    <div class="stat"><b>${sp.byChecker}</b><span>refused by the second agent</span></div>
    ${sp.unanswered ? `<div class="stat"><b>${sp.unanswered}</b><span>no verdict, kept in the original words</span></div>` : ""}
  </div>
  <p class="small after">Half the sections were written in under ${secs(sp.writeSeconds)} and checked in under ${secs(sp.checkSeconds)}.</p>

  <h2>Checking models compared</h2>
  <p>Each read rewrites beside their originals with the same instruction, through Otari. Pooled over every run each one read.</p>
  <div class="table"><table>
    <thead><tr><th>Checker</th><th>Thinking</th><th class="n">Changed rules caught</th><th class="n">Others refused</th><th class="n">Half answered within</th><th class="n">Runs read</th><th>Measured</th></tr></thead>
    <tbody>${checkerRows.map((c) => `<tr${c === ours ? ' class="ours"' : ""}><td>${escape(modelName(c.checker))}</td><td class="t">${escape(c.thinking)}${c.language === "en" ? "" : ` · ${LANGUAGE[c.language]}`}</td><td class="n">${of(c.caught, c.real)} · ${pct(c.caught, c.real)}</td><td class="n">${of(c.alarms, c.others)} · ${pct(c.alarms, c.others)}</td><td class="n">${secs(c.medianSeconds)}</td><td class="n">${c.runs.length}</td><td>${day(c.measured)}</td></tr>`).join("")}</tbody>
  </table></div>

  <h2>The page’s code</h2>
  <p>The code checks every date, amount and limit word, not conditions: most changed rules are the second agent’s to catch. What the code must not do is refuse honest rewrites. On English runs its limit-words check wasn’t built on, it refused ${of(fresh.refused, fresh.real)} changed rules, and ${of(fresh.figure + fresh.words, fresh.others)} rewrites that changed nothing (${pct(fresh.figure + fresh.words, fresh.others)}).</p>
  <div class="table"><table>
    <thead><tr><th>Writer</th><th>Set-up</th><th class="n">Read</th><th class="n">Changed rules refused</th><th class="n">Others refused: figure</th><th class="n">words only</th></tr></thead>
    <tbody>${m.guard.byRun.map((r) => `<tr><td>${escape(modelName(r.writer))}</td><td>${escape(thinking(r.thinking))} · ${escape(INSTRUCTION[r.instruction])} instruction${r.builtOn ? " · built on" : ""}</td><td class="n">${r.read}</td><td class="n">${of(r.refused, r.real)}</td><td class="n">${r.figure}</td><td class="n">${r.words}</td></tr>`).join("")}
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
${secondMarking(said)}

  <h2>Check them yourself</h2>
  <ul class="plain">
    <li><a href="${REPO}benchmark/README.md">How the set was made</a>, and what the marks are worth.</li>
    <li><code>node benchmark/score.js</code> prints the code’s table above and the reader’s number at the top. The repository’s tests check they agree.</li>
    <li>The second marking: the marker’s <a href="benchmark/second-marker/INSTRUCTIONS.md">INSTRUCTIONS.md</a>, its answers in <a href="benchmark/second-marker/marks.json">marks.json</a>, and <a href="benchmark/second-marker/agreement.json">agreement.json</a>, which <code>node benchmark/second-marker/agreement.js</code> writes, with every disagreement and the marker’s reason.</li>
    <li>The files: <a href="${REPO}benchmark/labels.json">labels.json</a>, <a href="${REPO}benchmark/checks.json">checks.json</a>, <a href="${REPO}benchmark/runs.json">runs.json</a>, and every rewrite and verdict beside them.</li>
  </ul>`;
}

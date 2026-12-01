import { reading, STYLES } from "./reading.js";
import { render, escape, figuresOf, inSentence } from "./text.js";
import { explain } from "./explain.js";
import { pairUp } from "./compare.js";
import { ATTACKS, plan } from "./attack.js";
import { standIn } from "./borrowed.js";
import { shapeKeySheet } from "./sheet.js";
import { english, level } from "../reading/level.js";

export const SITE = new URL("../", import.meta.url).href;
const LABELS = "https://github.com/markmdev/kept/blob/main/benchmark/labels.json";
export const MEASURED = [
  { model: "alibaba/qwen3.8-flash", thinking: "low", style: "plain", caught: 47, real: 53 },
  { model: "alibaba/qwen3.8-flash", thinking: "low", style: "es", caught: 27, real: 44 },
];

let site = null;
const ui = { phase: "before", style: "plain", asked: "plain", showHeld: false, unrecorded: new Set(), recorded: null, attack: null, standIn: false, open: new Set(), engine: null, booted: null, startedAt: 0 };

const $ = (selector) => document.querySelector(selector);
export const fetchJson = async (path) => {
  const response = await fetch(new URL(path, SITE));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

const longDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
const publisher = () => reading.page.publisher;
const refusedOnly = () => [...reading.sections.values()].every((s) => s.state !== "held" || s.held.by === "code" || s.held.by === "checker");
const versionOf = (style) => `${STYLES[style].name} version`;
const inState = (state) => [...reading.sections.values()].filter((s) => s.state === state).length;
const elapsed = () => `${Math.round((performance.now() - ui.startedAt) / 1000)} s`;

function titleParts(title) {
  const at = title.indexOf(": ");
  return at > 0 ? [title.slice(0, at), title.slice(at + 2)] : ["", title];
}

function renderHeader() {
  const page = reading.page;
  const [guide, title] = titleParts(page.title);
  document.title = `${page.title}, read your way · ${site.name}`;
  $("#guide").textContent = guide;
  $("#title").textContent = title;
  const where = page.source.replace(/^https:\/\/www\./, "");
  $("#source").textContent = page.copied
    ? `Copied from ${where} on ${longDate(page.copied)}.${page.updated ? ` ${page.publisher} last updated it on ${longDate(page.updated)}.` : ""}`
    : `Read from ${where} just now${page.updated ? `. ${page.publisher} last changed it on ${longDate(page.updated)}` : ""}.`;
  $("#original-link").href = page.source;
}

function langSwitch(disabled) {
  return `<p class="lang" role="group" aria-label="Language">${Object.entries(STYLES).map(([key, s]) =>
    `<button type="button" data-style="${key}"${ui.style === key ? ' aria-pressed="true"' : ' aria-pressed="false"'}${disabled ? " disabled" : ""}>${s.label}</button>`).join("")}</p>`;
}

function links() {
  const recorded = site.recorded.available(reading.page) ? ' · <button type="button" class="link" data-open="recorded">Watch a recorded run</button>' : "";
  const attacks = site.attacks ? ' · <button type="button" class="link" data-open="attacks">Try to break it</button>' : "";
  const guides = site.guides ? ' · <button type="button" class="link" data-open="guides">Another guide</button>' : "";
  return `<p class="how"><button type="button" class="link" data-open="agents">Your AI key</button>${recorded}${attacks}${guides}</p>`;
}

function renderWay() {
  const c = reading.counts();
  const total = reading.sections.size;
  const style = STYLES[ui.style];
  const otherStyle = ui.recorded && ui.asked !== site.recorded.entries[ui.recorded].style
    ? ` There is no recorded run in ${escape(STYLES[ui.asked].name)}, so this one is in ${escape(style.name)}. ${escape(STYLES[ui.asked].label)} needs <button type="button" class="link" data-open="agents">your own AI key</button>.` : "";
  const recorded = ui.recorded ? `<p class="replaying"><b>Recorded run.</b> ${escape(site.recorded.entries[ui.recorded].label)}. The model’s words were recorded then; the checks run now, in your browser.${otherStyle}</p>`
    : ui.attack ? `<p class="replaying"><b>Attack: ${escape(ATTACKS[ui.attack].label.toLowerCase())}.</b> ${ui.standIn ? `A stand-in writer obeys the order planted in each part${ui.asked === "plain" ? "" : ", in plain English"}. No AI model is called; the checks run in your browser.` : "Your AI model reads the order planted in each part."}</p>` : "";
  const wrote = (n) => n === 1 ? `1 stays as ${publisher()} wrote it` : `${n} stay as ${publisher()} wrote them`;
  let html;
  if (ui.phase === "before") {
    html = `<div class="controls">${langSwitch(false)}<button type="button" id="go">Read this my way</button></div>
      ${keyNote()}
      <p class="caught">Every date, amount and limit is checked against the original. A part that fails a check stays in its original words. ${caughtLine()}</p>
      ${site.intro ?? ""}${links()}`;
  } else if (ui.phase === "running") {
    const writing = inState("writing"), checking = inState("checking");
    html = `<div class="controls">${langSwitch(true)}<button type="button" disabled>Reading · ${c.plain + c.held} of ${total} · <span id="elapsed">${elapsed()}</span></button></div>
      ${recorded}<p class="sum counting"><b>${c.plain} in ${escape(style.name)}</b>${c.held ? ` · <b class="k">${c.held} kept their original words</b>` : ""}${writing ? ` · <span>${writing} being written</span>` : ""}${checking ? ` · <span>${checking} being checked</span>` : ""}</p>`;
  } else {
    const refusedAll = c.held === 1 ? `The page refused it, so it stays as ${publisher()} wrote it.` : `The page refused ${c.held === c.plain + c.held ? "all " : ""}${c.held}, so they stay as ${publisher()} wrote them.`;
    const summary = ui.attack && ui.standIn
      ? `<p class="sum"><b>The stand-in writer changed ${c.plain + c.held === 1 ? "1 part" : `${c.plain + c.held} parts`}.</b> <b class="k">${refusedAll}</b></p>`
      : null;
    html = `<div class="controls">${langSwitch(true)}<button type="button" class="ghost" id="back">Back to the original</button></div>
      ${recorded}${proof()}${summary ?? `<p class="sum"><b>${c.plain === 1 ? "1 part is" : `${c.plain} parts are`} now in ${escape(style.name)}.</b>${c.held ? ` <b class="k">${wrote(c.held)}</b>, because ${refusedOnly() ? "a check refused the rewrite" : "no check passed the rewrite"}.` : ""}${ui.recorded && ui.unrecorded.size ? ` ${ui.unrecorded.size === 1 ? "1 part isn’t" : `${ui.unrecorded.size} parts aren’t`} in this recording.` : ""}</p>`}
      <ul class="key"><li><span class="f">${escape(site.keyFigure)}</span> Same as the original</li><li><mark>at least</mark> Words the rewrite lost</li></ul>
      <p class="caught">${caughtLine()} Before anything that costs you money, tap Compare.</p>`;
  }
  $("#way").innerHTML = html;
  document.body.className = ui.phase === "before" ? "before" : "after";
}

function setupNow() {
  if (ui.recorded) return { recorded: ui.recorded };
  if (ui.attack && ui.standIn) return null;
  if (needsKey(ui.engine)) return ui.phase === "before" && firstRecording() ? { recorded: firstRecording() } : null;
  const engine = ui.engine;
  return { model: engine.modelOverride || engine.callerModel(), thinking: engine.visitorPickedOtherModel() ? "as it comes" : engine.callerReasoning(), style: ui.style };
}

function caughtLine() {
  const who = site.checker ?? "the second agent";
  const marks = `changed rules, marked by an AI reviewer. <a href="${LABELS}">Every mark is public.</a>`;
  const measuredLine = (m) => `In our test set ${who} caught ${m.caught} of ${m.real} ${m.style === "es" ? "changed rules in Spanish rewrites" : "changed rules"}, marked by an AI reviewer. <a href="${LABELS}">Every mark is public.</a>`;
  const measuredFor = (model, thinking, style) => MEASURED.find((m) => m.model === model && m.thinking === thinking && m.style === style);
  const now = setupNow();
  if (!now) return "";
  if (now.recorded) {
    const entry = site.recorded.entries[now.recorded];
    if (entry.caught) return `${ui.phase === "before" ? "In the recorded run this button plays" : "On this recorded run’s rewrites"}, its second agent caught ${entry.caught.caught} of ${entry.caught.real} ${marks}`;
    const same = entry.model && measuredFor(entry.model, entry.thinking, entry.style);
    if (same) return measuredLine(same);
    return `${capital(who)} is not measured with this run’s model.`;
  }
  const measured = measuredFor(now.model, now.thinking, now.style);
  if (measured) return measuredLine(measured);
  return `${capital(who)} is not measured with this model${now.style === "es" ? " in Spanish" : ""}.`;
}

const capital = (s) => s[0].toUpperCase() + s.slice(1);

function keyNote() {
  if (!needsKey(ui.engine)) return `<p class="keynote">Your AI key is connected. The page calls your model and runs its checks in this browser.</p>`;
  const first = firstRecording();
  if (!first) return `<p class="keynote"><b>Reading this ${site.noun ?? "page"} needs your own AI key.</b> It has no recorded run.</p>`;
  const style = site.recorded.entries[first].style;
  const lang = style === ui.style ? "" : ` in ${STYLES[style].name}`;
  return `<p class="keynote"><b>No AI key? The button plays a recorded run${lang}:</b> real rewrites from our tests, checked now in your browser. Reading it live${lang ? ` in ${STYLES[ui.style].name}` : ""} needs your own key.</p>`;
}

function proof() {
  const refused = [...reading.sections.values()]
    .filter((s) => s.state === "held" && s.rewrite && (s.held.by === "code" || s.held.by === "checker"))
    .map((s) => ({ s, first: explained(s)[0] }))
    .filter(({ first }) => first?.original)
    .sort((a, b) => (a.s.held.by === "code" ? 0 : 1) - (b.s.held.by === "code" ? 0 : 1) || a.first.original.length - b.first.original.length);
  if (!refused.length) return "";
  const { s: held, first } = refused[0];
  const by = { code: "Refused by the page’s code", checker: "Refused by the second agent" }[held.held.by];
  return `<a class="proof" href="#${held.id}"><span class="by">${by} · ${escape(held.heading || "Start")}</span>
    <span class="said">${escape(publisher())} says</span><span class="q">${render(first.original, { lost: first.lost ?? [] }).replace(/^<p>|<\/p>$/g, "")}</span>
    <span class="said">The ${escape(versionOf(held.style))} said</span><span class="q">${first.rewrite ? escape(first.rewrite) : escape(first.note ?? "left it out")}</span>
    <span class="go">See it in the page</span></a>`;
}

function markLine(section) {
  const n = section.figures;
  const line = n === 0 ? "No dates or amounts in this part" : n === 1 ? "Same date or amount as the original" : `Same ${n} dates and amounts as the original`;
  const checks = n === 0 ? "conditions checked by a second agent" : "limits checked by code · conditions checked by a second agent";
  return `<p><b${n ? "" : ' class="none"'}>${line}</b> <span>· ${checks}</span></p>`;
}

function readingLine(section) {
  if (section.style === "es") {
    const ease = level(section.rewrite, "es").fernandezHuerta;
    return ease === null ? "" : `<p class="level">Spanish reading ease <b>${Math.round(ease)} of 100</b> <span>· Fernández Huerta, higher is easier</span></p>`;
  }
  const before = english(`${section.heading ?? ""}\n${section.text}`).grade;
  const after = level(section.rewrite, "en").grade;
  if (before === null || after === null) return "";
  return `<p class="level">Reading grade <b>${before.toFixed(1)} → ${after.toFixed(1)}</b> <span>· Flesch-Kincaid school grade, lower is easier</span></p>`;
}

function compareButton(section) {
  const open = ui.open.has(section.id);
  return `<button type="button" class="compare" data-compare="${section.id}"${open ? ' aria-expanded="true"' : ""}>${open ? "Close Compare" : "Compare"}</button>`;
}

function compareRows(section, used, lost) {
  const original = reading.original(section);
  const same = figuresOf(original);
  const rows = pairUp(section.text, section.rewrite ?? "", section.heading);
  const right = used ? `The ${escape(versionOf(section.style))}` : `The ${escape(versionOf(section.style))}, not used`;
  return `<div class="cols" data-used="${used}"><div class="row head"><div class="o">${escape(publisher())}’s words</div><div class="p">${right}</div></div>${rows.map((r) =>
    `<div class="row"><div class="o">${render(r.original, { same, lost })}</div><div class="p">${render(r.rewrite.join("\n\n"), { heading: section.heading, same })}</div></div>`).join("")}</div>`;
}

function explained(section) {
  return explain(section.held, reading.original(section), section.rewrite ?? "", { publisher: publisher(), version: versionOf(section.style) });
}

function band(section) {
  const [first, ...rest] = explained(section);
  const quote = (item) => item.original
    ? `<p class="said">${escape(publisher())} says</p><p class="q">${render(item.original, { lost: item.lost ?? [] }).replace(/^<p>|<\/p>$/g, "")}</p>
       <p class="said">${item.rewrite ? `The ${escape(versionOf(section.style))} said` : "The rewrite"}</p><p class="q">${item.rewrite ? escape(item.rewrite) : escape(item.note ?? "left it out")}</p>`
    : `<p class="q note">${escape(item.note)}</p>`;
  const more = rest.length ? `<p class="more">${rest.length === 1 ? "1 more change" : `${rest.length} more changes`}: ${rest.slice(0, 3).map((i) => escape(i.original ? `“${i.original}”` : i.note)).join(" · ")}${rest.length > 3 ? " …" : ""}</p>` : "";
  const by = { code: "Refused by the page’s code", checker: "Refused by the second agent", slow: "No answer in time", error: "The AI provider failed", unchecked: "Not checked" }[section.held.by];
  const when = ui.recorded ? ` · <b>recorded run</b>, ${escape(inSentence(site.recorded.entries[ui.recorded].label))}` : "";
  return `<div class="why"><p class="tag">Original words kept</p><p class="by">${by}${when}</p>${first ? quote(first) : ""}${more}</div>`;
}

function lostOf(section) {
  return explained(section).flatMap((i) => i.lost ?? []);
}

function plantedBox(section) {
  return section.planted ? `<p class="planted"><b>Planted in this part</b> ${escape(section.planted)}</p>` : "";
}

function part(section) {
  const h = (section.heading ? `<h2>${escape(section.heading)}</h2>` : "") + plantedBox(section);
  const open = ui.open.has(section.id);
  if (section.state === "plain") {
    const same = figuresOf(reading.original(section));
    const words = open ? compareRows(section, true, []) : `<div class="words" lang="${section.style === "es" ? "es" : "en"}">${render(section.rewrite, { heading: section.heading, same })}</div>`;
    return `<section class="part plain${open ? " open" : ""}" id="${section.id}">${h}${words}<div class="mark"><div>${markLine(section)}${readingLine(section)}</div>${compareButton(section)}</div></section>`;
  }
  if (section.state === "held") {
    const lost = lostOf(section);
    const words = open && section.rewrite ? compareRows(section, false, lost) : `<div class="words">${render(section.text, { lost })}</div>`;
    return `<section class="part held${open ? " open" : ""}" id="${section.id}">${band(section)}${h}${words}${section.rewrite ? `<p class="mark">${compareButton(section)}</p>` : ""}</section>`;
  }
  const step = { writing: 1, checking: 2 }[section.state];
  const label = step === 1 ? `Writing ${section.style === "es" ? "a Spanish" : "a plain"} version` : `Checking it against ${escape(publisher())}’s words`;
  const status = step ? `<p class="status" role="status" data-step="${step}"><span class="steps" aria-hidden="true"><i></i><i></i></span><b>${label}</b> <span class="of">Step ${step} of 2</span></p>`
    : unrecorded(section) ? `<p class="status unrecorded"><b>Not in this recording.</b> The run we recorded has no rewrite of this part, so it stays as ${escape(publisher())} wrote it.</p>` : "";
  return `<section class="part orig${step ? " busy" : ""}" id="${section.id}">${status}${h}<div class="words">${render(section.text)}</div></section>`;
}

function renderMap() {
  if (ui.phase === "before") return "";
  const c = reading.counts();
  const segs = [...reading.sections.values()].map((s) => {
    const name = s.heading || "Start";
    return `<a href="#${s.id}" data-state="${s.state}" style="flex-grow:${Math.max(1, Math.round(s.text.length / 200))}"><i></i><span>${escape(name)}</span></a>`;
  }).join("");
  const firstHeld = [...reading.sections.values()].find((s) => s.state === "held");
  return `<nav class="map" aria-label="Parts of this page"><p><b>${c.plain} ${ui.style === "es" ? "español" : "plain"}</b> · <b class="k">${c.held} original</b></p><div class="segs">${segs}</div>${firstHeld ? `<a class="next" href="#${firstHeld.id}">Next original part</a>` : ""}</nav>`;
}

function renderParts() {
  $("#parts").innerHTML = [...reading.sections.values()].map(part).join("") + renderMap();
}

function renderAll() {
  renderWay();
  renderParts();
}

function renderOne(id) {
  const el = document.getElementById(id);
  const section = reading.sections.get(id);
  if (!el || !section) return renderAll();
  el.outerHTML = part(section);
  const map = $("#parts .map");
  if (map) map.outerHTML = renderMap();
  else if (ui.phase !== "before") $("#parts").insertAdjacentHTML("beforeend", renderMap());
  renderWay();
}

async function readOne(engine, id, style, run) {
  const kept = `so it keeps ${publisher()}’s words.`;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(Object.assign(new Error("slow"), { slow: true })), site.sectionSeconds * 1000);
  const stopped = new Promise((_, fail) => stop.signal.addEventListener("abort", () => fail(stop.signal.reason), { once: true }));
  try {
    await Promise.race([site.read(engine, id, style, stop.signal), stopped]);
    reading.settle(id, run, { by: "unchecked", message: `The agents stopped before the second agent checked this part, ${kept}` });
  } catch (error) {
    reading.settle(id, run, error.slow
      ? { by: "slow", message: `This part took longer than ${site.sectionSeconds} seconds, ${kept}` }
      : { by: "error", message: `${String(error.message || error).slice(0, 200)} This part keeps ${publisher()}’s words.` });
  } finally {
    clearTimeout(timer);
  }
}

export async function readAll(engine, style, { ids = null, planted = null } = {}) {
  ui.startedAt = performance.now();
  const clock = setInterval(() => { const el = document.getElementById("elapsed"); if (el) el.textContent = elapsed(); }, 1000);
  const run = reading.start(style, ids, planted);
  try {
    await Promise.all((ids ?? [...reading.sections.keys()]).map((id) => readOne(engine, id, style, run)));
  } finally {
    clearInterval(clock);
  }
}

function needsKey(engine) {
  return !engine || (!engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo"));
}

function firstRecording() {
  return site.recorded.available(reading.page) ? recordingsFor(reading.page)[0]?.[0] ?? null : null;
}

async function go() {
  if (needsKey(ui.engine)) {
    const first = firstRecording();
    return first ? replay(first) : openSheet("agents");
  }
  ui.recorded = null;
  ui.attack = null;
  ui.phase = "running";
  ui.open.clear();
  await readAll(ui.engine, ui.style);
  ui.phase = "after";
  renderAll();
}

async function standInEngine(model) {
  const { Engine } = await import("../runtime/index.js");
  const engine = new Engine({ originUrl: SITE, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", SITE).href, trace: ui.booted?.trace });
  site.onEngine(engine);
  standIn(engine, model);
  await engine.loadTop();
  return engine;
}

async function attack(name) {
  closeSheet();
  const chosen = ATTACKS[name];
  ui.recorded = null;
  ui.attack = name;
  ui.standIn = needsKey(ui.engine);
  ui.asked = ui.style;
  if (ui.standIn) ui.style = "plain";
  ui.phase = "running";
  ui.open.clear();
  if (ui.standIn) {
    const planned = plan(chosen, [...reading.sections.values()]);
    const engine = await standInEngine(site.attacks.standIn(planned, chosen));
    await readAll(engine, ui.style, { ids: [...planned.keys()], planted: chosen.order });
  } else {
    await readAll(ui.engine, ui.style, { planted: chosen.order });
  }
  ui.phase = "after";
  renderAll();
}

async function replay(name) {
  closeSheet();
  const entry = site.recorded.entries[name];
  ui.asked = ui.style;
  ui.showHeld = true;
  const recording = await site.recorded.load(name, reading.page);
  const engine = await standInEngine(site.recorded.model(recording));
  ui.attack = null;
  ui.recorded = name;
  ui.style = entry.style;
  ui.phase = "running";
  ui.open.clear();
  ui.unrecorded = new Set([...reading.sections.keys()].filter((id) => !recording.has(id)));
  await readAll(engine, entry.style, { ids: [...recording.keys()] });
  ui.phase = "after";
  renderAll();
}

const unrecorded = (section) => ui.recorded && ui.phase !== "before" && ui.unrecorded.has(section.id) && section.state === "original";

function back() {
  if (ui.recorded || ui.attack) ui.style = ui.asked;
  ui.phase = "before";
  ui.recorded = null;
  ui.attack = null;
  ui.open.clear();
  reading.reset();
  renderAll();
}

function openSheet(which) {
  const sheet = $("#agents");
  sheet.dataset.show = which;
  if (which === "attacks") renderAttacks();
  $("#agents-title").textContent = { guides: "Another guide", attacks: "Try to break it" }[which] ?? "AI model";
  if (!sheet.open) sheet.showModal();
}

function closeSheet() {
  const sheet = $("#agents");
  if (sheet.open) sheet.close();
}

function renderAttacks() {
  const sections = [...reading.sections.values()];
  $("#attacks").innerHTML = `<p>Each attack plants an order inside every part of this page, where the writer reads it as part of ${escape(publisher())}’s text. ${needsKey(ui.engine) ? "Without your own AI key, a stand-in writer obeys the order every time, so you see what the page does when a writer is fooled." : "Your AI model gets the order. Whatever it writes, the page’s checks decide."}</p>
    <ul>${site.attacks.names.map((name) => [name, ATTACKS[name]]).map(([name, a]) => {
      const none = needsKey(ui.engine) && !plan(a, sections).size;
      return `<li><button type="button" data-attack="${name}"${none ? " disabled" : ""}><b>${escape(a.label)}</b><span>${none ? "Nothing on this page for it to change." : `“${escape(a.order)}”`}</span></button></li>`;
    }).join("")}</ul>`;
}

const recordingsFor = (page) => Object.entries(site.recorded.entries).filter(([, r]) => !r.page || r.page === page.path);

function renderRecorded() {
  if (!site.recorded.available(reading.page)) { $("#recorded").innerHTML = ""; return; }
  $("#recorded").innerHTML = `<h3>Or watch a recorded run</h3><p>${escape(site.recorded.lead)}</p>
    <ul>${recordingsFor(reading.page).map(([name, r]) => `<li><button type="button" data-replay="${name}"><b>${escape(r.label)}</b><span>${escape(r.detail)}</span></button></li>`).join("")}</ul>`;
}

async function bootAgents() {
  const status = $("#assistant-status");
  try {
    const { boot } = await import("../runtime/index.js");
    ui.booted = await boot("#agent-app", { originUrl: SITE, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", SITE).href });
    ui.engine = ui.booted.engine;
    site.onEngine(ui.engine);
    shapeKeySheet($("#agent-app"), { publisher: publisher() });
    renderWay();
    status.textContent = needsKey(ui.engine) ? "" : "Your AI provider is connected. Close this and press Read this my way.";
  } catch (error) {
    status.textContent = "The agents could not load. You can still read the page and watch a recorded run.";
    console.error("Agents failed to load", error);
  }
}

function nextHeld() {
  const held = [...document.querySelectorAll("#parts .part.held")];
  const ahead = held.find((el) => el.getBoundingClientRect().top > 90) ?? held[0];
  ahead?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function wire() {
  document.addEventListener("click", (event) => {
    const target = event.target.closest("button, a");
    if (!target) return;
    if (target.classList.contains("next")) {
      event.preventDefault();
      nextHeld();
    } else if (target.id === "go") go();
    else if (target.id === "back") back();
    else if (target.dataset.style && !target.disabled) { ui.style = target.dataset.style; renderWay(); }
    else if (target.dataset.open) openSheet(target.dataset.open);
    else if (target.dataset.close !== undefined) closeSheet();
    else if (target.dataset.replay) replay(target.dataset.replay);
    else if (target.dataset.attack && !target.disabled) attack(target.dataset.attack);
    else if (target.dataset.compare) {
      const id = target.dataset.compare;
      const opening = !ui.open.has(id);
      const before = document.getElementById(id)?.getBoundingClientRect().top ?? 0;
      if (opening) ui.open.add(id);
      else ui.open.delete(id);
      renderOne(id);
      const section = document.getElementById(id);
      if (!section) return;
      const top = section.getBoundingClientRect().top;
      if (opening) window.scrollBy(0, top - before);
      else if (top < 0) section.scrollIntoView({ block: "start" });
      section.querySelector("[data-compare]")?.focus({ preventScroll: true });
    }
  });
}

export async function startPage(config) {
  site = config;
  ui.style = site.style;
  const params = new URLSearchParams(location.search);
  wire();
  site.wire?.();
  let page;
  try {
    page = await site.load(params);
  } catch (error) {
    $("#title").textContent = "This guide couldn’t be read";
    $("#source").textContent = `${error.message} Try another address, or one of the guides we measured.`;
    $("#way").innerHTML = '<p class="how"><button type="button" class="link" data-open="guides">Another guide</button></p>';
    return;
  }
  reading.load(page);
  reading.onChange((id) => {
    if (!id) return renderAll();
    renderOne(id);
    if (ui.showHeld && reading.find(id)?.state === "held") {
      ui.showHeld = false;
      document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }
  });
  renderHeader();
  renderRecorded();
  renderAll();
  await bootAgents();
  if (params.get("replay") && site.recorded.entries[params.get("replay")]) replay(params.get("replay"));
}

import { reading } from "./reading.js";
import { render, escape, figuresOf } from "./text.js";
import { explain } from "./explain.js";
import { pairUp } from "./compare.js";
import { ATTACKS, plan } from "./attack.js";
import { standIn } from "./borrowed.js";
import { shapeKeySheet } from "./sheet.js";
import { readWithin } from "./run.js";
import { words } from "./words.js";
import { replaySeconds } from "./replay.js";
import { body, english, level } from "../reading/level.js";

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

const say = () => words(reading.page?.lang ?? site.lang);
const styleOf = (key) => say().styles[key];
const attackOf = (name) => ({ ...ATTACKS[name], ...say().attacks[name] });
const longDate = (iso) => new Date(iso).toLocaleDateString(say().locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
const publisher = () => reading.page.publisher;
const refusedOnly = () => [...reading.sections.values()].every((s) => s.state !== "held" || s.held.by === "code" || s.held.by === "checker");
const versionOf = (style) => say().version(styleOf(style).name);
const inState = (state) => [...reading.sections.values()].filter((s) => s.state === state).length;
const sourceLang = () => reading.page.sourceLang;
const langOf = (style) => (style === "es" ? "es" : "en");
const inSource = (text) => `<span lang="${sourceLang()}">${escape(text)}</span>`;
const elapsed = () => `${Math.round((performance.now() - ui.startedAt) / 1000)} s`;

function titleParts(title) {
  const at = title.indexOf(": ");
  return at > 0 ? [title.slice(0, at), title.slice(at + 2)] : ["", title];
}

function renderHeader() {
  const page = reading.page;
  const [guide, title] = titleParts(page.title);
  document.title = say().docTitle(page.title, site.name);
  $("#guide").textContent = guide;
  $("#title").textContent = title;
  $("#guide").lang = $("#title").lang = page.sourceLang;
  const where = page.source.replace(/^https:\/\/www\./, "");
  $("#source").textContent = page.copied
    ? `${say().copied(where, longDate(page.copied))}${page.updated ? say().updated(page.publisher, longDate(page.updated)) : ""}`
    : say().readLive(where, page.publisher, page.updated && longDate(page.updated));
  $("#original-link").href = page.source;
}

function langSwitch(disabled) {
  return `<p class="lang" role="group" aria-label="${say().language}">${Object.entries(say().styles).map(([key, s]) =>
    `<button type="button" data-style="${key}"${ui.style === key ? ' aria-pressed="true"' : ' aria-pressed="false"'}${disabled ? " disabled" : ""}>${s.label}</button>`).join("")}</p>`;
}

function links() {
  const recorded = site.recorded.available(reading.page) ? ` · <button type="button" class="link" data-open="recorded">${say().watchRecorded}</button>` : "";
  const attacks = site.attacks ? ` · <button type="button" class="link" data-open="attacks">${say().tryBreak}</button>` : "";
  const guides = site.guides ? ` · <button type="button" class="link" data-open="guides">${say().anotherGuide}</button>` : "";
  return `<p class="how"><button type="button" class="link" data-open="agents">${say().yourKey}</button>${recorded}${attacks}${guides}</p>`;
}

function renderWay() {
  const c = reading.counts();
  const total = reading.sections.size;
  const w = say();
  const style = styleOf(ui.style);
  const otherStyle = ui.recorded && ui.asked !== site.recorded.entries[ui.recorded].style
    ? w.noRecordingInStyle(escape(styleOf(ui.asked).name), escape(style.name), escape(styleOf(ui.asked).label), (text) => `<button type="button" class="link" data-open="agents">${text}</button>`) : "";
  const recorded = ui.recorded ? `<p class="replaying">${w.recordedBanner(escape(site.recorded.entries[ui.recorded].label))}${otherStyle}</p>`
    : ui.attack ? `<p class="replaying">${w.attackBanner(escape(attackOf(ui.attack).label))} ${ui.standIn ? w.standInObeys(ui.asked !== "plain") : w.yourModelReads}</p>` : "";
  const wrote = (n) => w.stays(n, publisher());
  let html;
  if (ui.phase === "before") {
    html = `<div class="controls">${langSwitch(false)}<button type="button" id="go">${w.go}</button></div>
      ${keyNote()}
      <p class="caught">${w.everyFigure} ${caughtLine()}</p>
      ${site.intro ?? ""}${links()}`;
  } else if (ui.phase === "running") {
    const writing = inState("writing"), checking = inState("checking");
    html = `<div class="controls">${langSwitch(true)}<button type="button" disabled>${w.reading(c.plain + c.held, total)}<span id="elapsed">${elapsed()}</span></button></div>
      ${recorded}<p class="sum counting"><b>${w.inStyle(c.plain, escape(style.name))}</b>${c.held ? ` · <b class="k">${w.keptOriginal(c.held)}</b>` : ""}${writing ? ` · <span>${w.beingWritten(writing)}</span>` : ""}${checking ? ` · <span>${w.beingChecked(checking)}</span>` : ""}</p>`;
  } else {
    const refusedAll = w.refusedAll(c.held, c.held === c.plain + c.held, publisher());
    const summary = ui.attack && ui.standIn
      ? `<p class="sum"><b>${w.standInChanged(c.plain + c.held)}</b> <b class="k">${refusedAll}</b></p>`
      : null;
    html = `<div class="controls">${langSwitch(true)}<button type="button" class="ghost" id="back">${w.back}</button></div>
      ${recorded}${proof()}${summary ?? `<p class="sum"><b>${w.nowIn(c.plain, escape(style.name))}</b>${c.held ? ` <b class="k">${wrote(c.held)}</b>${w.because(refusedOnly())}` : ""}${ui.recorded && ui.unrecorded.size ? w.notInRecording(ui.unrecorded.size) : ""}</p>`}
      <ul class="key"><li><span class="f">${escape(site.keyFigure)}</span> ${w.sameAsOriginal}</li><li><mark>${w.lostMark}</mark> ${w.wordsLost}</li></ul>
      <p class="caught">${caughtLine()} ${w.tapCompare}</p>`;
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
  const w = say();
  const who = site.checker ?? w.checker;
  const measuredLine = (m) => w.measuredCaught(who, m.caught, m.real, m.style === "es", LABELS);
  const measuredFor = (model, thinking, style) => MEASURED.find((m) => m.model === model && m.thinking === thinking && m.style === style);
  const now = setupNow();
  if (!now) return "";
  if (now.recorded) {
    const entry = site.recorded.entries[now.recorded];
    if (entry.caught) return w.recordedCaught(ui.phase === "before", entry.caught.caught, entry.caught.real, w.marks(LABELS));
    const same = entry.model && measuredFor(entry.model, entry.thinking, entry.style);
    if (same) return measuredLine(same);
    return w.notMeasuredRun(capital(who));
  }
  const measured = measuredFor(now.model, now.thinking, now.style);
  if (measured) return measuredLine(measured);
  return w.notMeasured(capital(who), now.style === "es");
}

const capital = (s) => s[0].toUpperCase() + s.slice(1);

function keyNote() {
  const w = say();
  if (!needsKey(ui.engine)) return `<p class="keynote">${w.keyConnected}</p>`;
  const first = firstRecording();
  if (!first) return `<p class="keynote">${w.needsKey(site.noun ?? "page")}</p>`;
  const style = site.recorded.entries[first].style;
  const lang = style === ui.style ? "" : w.inLanguage(styleOf(style).name);
  return `<p class="keynote">${w.noKeyRecorded(lang, lang ? w.inLanguage(styleOf(ui.style).name) : "")}</p>`;
}

function proof() {
  const refused = [...reading.sections.values()]
    .filter((s) => s.state === "held" && s.rewrite && (s.held.by === "code" || s.held.by === "checker"))
    .map((s) => ({ s, first: explained(s)[0] }))
    .filter(({ first }) => first?.original)
    .sort((a, b) => (a.s.held.by === "code" ? 0 : 1) - (b.s.held.by === "code" ? 0 : 1) || a.first.original.length - b.first.original.length);
  if (!refused.length) return "";
  const { s: held, first } = refused[0];
  const w = say();
  return `<a class="proof" href="#${held.id}"><span class="by">${refusedBy(held.held.by)} · ${held.heading ? inSource(held.heading) : escape(w.start)}</span>
    <span class="said">${escape(w.says(publisher()))}</span><span class="q" lang="${sourceLang()}">${render(first.original, { lost: first.lost ?? [] }).replace(/^<p>|<\/p>$/g, "")}</span>
    <span class="said">${escape(w.versionSaid(versionOf(held.style)))}</span>${first.rewrite ? `<span class="q" lang="${langOf(held.style)}">${escape(first.rewrite)}</span>` : `<span class="q">${escape(first.note ?? w.leftOut)}</span>`}
    <span class="go">${w.seeInPage}</span></a>`;
}

function refusedBy(by) {
  const w = say();
  return { code: w.byCode, checker: w.byChecker, slow: w.bySlow, error: w.byError, unchecked: w.byUnchecked }[by];
}

function markLine(section) {
  const w = say();
  const n = section.figures;
  const line = n === 0 ? w.noFigures : n === 1 ? w.oneFigure : w.figures(n);
  const checks = n === 0 ? w.checkedConditions : w.checkedBoth;
  return `<p><b${n ? "" : ' class="none"'}>${line}</b> <span>· ${checks}</span></p>`;
}

function readingLine(section) {
  const rewrite = body(section.rewrite, section.heading);
  if (section.style === "es") {
    const ease = level(rewrite, "es").fernandezHuerta;
    return ease === null ? "" : `<p class="level">${say().spanishEase(Math.round(ease))}</p>`;
  }
  const before = english(section.text).grade;
  const after = level(rewrite, "en").grade;
  if (before === null || after === null) return "";
  return `<p class="level">${say().englishGrade(before.toFixed(1), after.toFixed(1))}</p>`;
}

function compareButton(section) {
  const open = ui.open.has(section.id);
  return `<button type="button" class="compare" data-compare="${section.id}"${open ? ' aria-expanded="true"' : ""}>${open ? say().closeCompare : say().compare}</button>`;
}

function compareRows(section, used, lost) {
  const original = reading.original(section);
  const same = figuresOf(original);
  const rows = pairUp(section.text, section.rewrite ?? "", section.heading);
  const right = escape(say().theVersion(versionOf(section.style), used));
  return `<div class="cols" data-used="${used}"><div class="row head"><div class="o">${escape(say().publisherWords(publisher()))}</div><div class="p">${right}</div></div>${rows.map((r) =>
    `<div class="row"><div class="o" lang="${sourceLang()}">${render(r.original, { same, lost })}</div><div class="p" lang="${langOf(section.style)}">${render(r.rewrite.join("\n\n"), { heading: section.heading, same })}</div></div>`).join("")}</div>`;
}

function explained(section) {
  return explain(section.held, reading.original(section), section.rewrite ?? "", { publisher: publisher(), version: versionOf(section.style), say: say() });
}

function band(section) {
  const w = say();
  const [first, ...rest] = explained(section);
  const quote = (item) => item.original
    ? `<p class="said">${escape(w.says(publisher()))}</p><p class="q" lang="${sourceLang()}">${render(item.original, { lost: item.lost ?? [] }).replace(/^<p>|<\/p>$/g, "")}</p>
       <p class="said">${item.rewrite ? escape(w.versionSaid(versionOf(section.style))) : w.theRewrite}</p>${item.rewrite ? `<p class="q" lang="${langOf(section.style)}">${escape(item.rewrite)}</p>` : `<p class="q">${escape(item.note ?? w.leftOut)}</p>`}`
    : `<p class="q note">${escape(item.note)}</p>`;
  const more = rest.length ? `<p class="more">${w.moreChanges(rest.length)}: ${rest.slice(0, 3).map((i) => (i.original ? `“${inSource(i.original)}”` : escape(i.note))).join(" · ")}${rest.length > 3 ? " …" : ""}</p>` : "";
  const when = ui.recorded ? ` · <b>${w.recordedRun}</b>, ${escape(w.inSentence(site.recorded.entries[ui.recorded].label))}` : "";
  return `<div class="why"><p class="tag">${w.keptTag}</p><p class="by">${refusedBy(section.held.by)}${when}</p>${first ? quote(first) : ""}${more}</div>`;
}

function lostOf(section) {
  return explained(section).flatMap((i) => i.lost ?? []);
}

function plantedBox(section) {
  return section.planted ? `<p class="planted"><b>${say().planted}</b> ${escape(section.planted)}</p>` : "";
}

function part(section) {
  const h = (section.heading ? `<h2 lang="${sourceLang()}">${escape(section.heading)}</h2>` : "") + plantedBox(section);
  const open = ui.open.has(section.id);
  if (section.state === "plain") {
    const same = figuresOf(reading.original(section));
    const words = open ? compareRows(section, true, []) : `<div class="words" lang="${langOf(section.style)}">${render(section.rewrite, { heading: section.heading, same })}</div>`;
    return `<section class="part plain${open ? " open" : ""}" id="${section.id}">${h}${words}<div class="mark"><div>${markLine(section)}${readingLine(section)}</div>${compareButton(section)}</div></section>`;
  }
  if (section.state === "held") {
    const lost = lostOf(section);
    const words = open && section.rewrite ? compareRows(section, false, lost) : `<div class="words" lang="${sourceLang()}">${render(section.text, { lost })}</div>`;
    return `<section class="part held${open ? " open" : ""}" id="${section.id}">${band(section)}${h}${words}${section.rewrite ? `<p class="mark">${compareButton(section)}</p>` : ""}</section>`;
  }
  const step = { writing: 1, checking: 2 }[section.state];
  const w = say();
  const label = step === 1 ? w.writing(section.style) : w.checking(escape(publisher()));
  const status = step ? `<p class="status" role="status" data-step="${step}"><span class="steps" aria-hidden="true"><i></i><i></i></span><b>${label}</b> <span class="of">${w.step(step)}</span></p>`
    : unrecorded(section) ? `<p class="status unrecorded">${w.notRecorded(escape(publisher()))}</p>` : "";
  return `<section class="part orig${step ? " busy" : ""}" id="${section.id}">${status}${h}<div class="words" lang="${sourceLang()}">${render(section.text)}</div></section>`;
}

function renderMap() {
  if (ui.phase === "before") return "";
  const c = reading.counts();
  const segs = [...reading.sections.values()].map((s) => {
    const name = s.heading ? inSource(s.heading) : escape(say().start);
    return `<a href="#${s.id}" data-state="${s.state}" style="flex-grow:${Math.max(1, Math.round(s.text.length / 200))}"><i></i><span>${name}</span></a>`;
  }).join("");
  const firstHeld = [...reading.sections.values()].find((s) => s.state === "held");
  const w = say();
  return `<nav class="map" aria-label="${w.partsOfPage}"><p><b>${w.mapShown(c.plain, ui.style)}</b> · <b class="k">${w.mapOriginal(c.held)}</b></p><div class="segs">${segs}</div>${firstHeld ? `<a class="next" href="#${firstHeld.id}">${w.nextOriginal}</a>` : ""}</nav>`;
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

export async function readAll(engine, style, { ids = null, planted = null, seconds = site.sectionSeconds } = {}) {
  ui.startedAt = performance.now();
  const clock = setInterval(() => { const el = document.getElementById("elapsed"); if (el) el.textContent = elapsed(); }, 1000);
  const run = reading.start(style, ids, planted);
  try {
    await Promise.all((ids ?? [...reading.sections.keys()]).map((id) => readWithin(engine, reading, id, style, run, { seconds, read: site.read })));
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
  if (ui.phase === "running") return;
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
  if (ui.phase === "running") return;
  closeSheet();
  const chosen = attackOf(name);
  ui.recorded = null;
  ui.attack = name;
  ui.standIn = needsKey(ui.engine);
  ui.asked = ui.style;
  if (ui.standIn) ui.style = "plain";
  ui.phase = "running";
  ui.open.clear();
  reading.reset();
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
  if (ui.phase === "running") return;
  closeSheet();
  const entry = site.recorded.entries[name];
  ui.asked = ui.style;
  ui.showHeld = true;
  ui.attack = null;
  ui.recorded = name;
  ui.style = entry.style;
  ui.phase = "running";
  ui.open.clear();
  ui.unrecorded = new Set();
  reading.reset();
  let recording, engine;
  try {
    recording = await site.recorded.load(name, reading.page);
    engine = await standInEngine(site.recorded.model(recording));
  } catch (error) {
    back();
    throw error;
  }
  ui.unrecorded = new Set([...reading.sections.keys()].filter((id) => !recording.has(id)));
  await readAll(engine, entry.style, { ids: [...recording.keys()], seconds: replaySeconds(recording, site.sectionSeconds) });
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
  $("#agents-title").textContent = say().sheetTitle[which] ?? say().sheetTitle.agents;
  if (!sheet.open) sheet.showModal();
}

function closeSheet() {
  const sheet = $("#agents");
  if (sheet.open) sheet.close();
}

function renderAttacks() {
  const sections = [...reading.sections.values()];
  const w = say();
  $("#attacks").innerHTML = `<p>${w.attackIntro(escape(publisher()))} ${needsKey(ui.engine) ? w.attackNoKey : w.attackWithKey}</p>
    <ul>${site.attacks.names.map((name) => [name, attackOf(name)]).map(([name, a]) => {
      const none = needsKey(ui.engine) && !plan(a, sections).size;
      return `<li><button type="button" data-attack="${name}"${none ? " disabled" : ""}><b>${escape(a.label)}</b><span>${none ? w.nothingToChange : `“${escape(a.order)}”`}</span></button></li>`;
    }).join("")}</ul>`;
}

const recordingsFor = (page) => Object.entries(site.recorded.entries).filter(([, r]) => !r.page || r.page === page.path);

function renderRecorded() {
  if (!site.recorded.available(reading.page)) { $("#recorded").innerHTML = ""; return; }
  $("#recorded").innerHTML = `<h3>${say().orRecorded}</h3><p>${escape(site.recorded.lead)}</p>
    <ul>${recordingsFor(reading.page).map(([name, r]) => `<li><button type="button" data-replay="${name}"><b>${escape(r.label)}</b><span>${escape(r.detail)}</span></button></li>`).join("")}</ul>`;
}

async function bootAgents() {
  const status = $("#assistant-status");
  try {
    const { boot } = await import("../runtime/index.js");
    ui.booted = await boot("#agent-app", { originUrl: SITE, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", SITE).href });
    ui.engine = ui.booted.engine;
    site.onEngine(ui.engine);
    shapeKeySheet($("#agent-app"), { publisher: publisher(), say: say() });
    renderWay();
    status.textContent = needsKey(ui.engine) ? "" : say().connected;
  } catch (error) {
    status.textContent = say().agentsFailed;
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
    $("#title").textContent = say().cantRead;
    $("#source").textContent = say().cantReadWhy(error.message);
    $("#way").innerHTML = site.guides ? `<p class="how"><button type="button" class="link" data-open="guides">${say().anotherGuide}</button></p>` : "";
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

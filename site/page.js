import { reading, STYLES } from "./reading.js";
import { render, escape, figuresOf } from "./text.js";
import { explain } from "./explain.js";
import { pairUp } from "./compare.js";
import { RECORDED, loadRecording, ReplayModel } from "./replay.js";
import { fetchGuide, pathOf, sectionsFromHtml } from "./govuk.js";
import { watchCallers } from "./actions.js";
import { ATTACKS, ObedientWriter, plan } from "./attack.js";

const SITE = new URL("../", import.meta.url).href;
const DEFAULT_PAGE = "carers-allowance/eligibility";
const SECTION_SECONDS = 60;
const AT_ONCE = 4;
const CAUGHT = "In our tests the second agent caught 6 of 8 changed rules.";

const ui = { phase: "before", style: "plain", recorded: null, attack: null, standIn: false, open: new Set(), engine: null, booted: null };

const $ = (selector) => document.querySelector(selector);
const fetchJson = async (path) => {
  const response = await fetch(new URL(path, SITE));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

const longDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

export function guideOf(found, measured) {
  return {
    path: found.path,
    title: found.title,
    source: found.source,
    updated: found.updated,
    copied: measured ? found.fetched : null,
    measured,
    sections: sectionsFromHtml(found.html).map((s) => ({ id: `s${s.n}`, source: `${found.path}#${s.n}`, heading: s.heading, text: s.text })),
  };
}

let measuredGuides = null;
async function measured() {
  measuredGuides ??= await fetchJson("benchmark/pages.json");
  return measuredGuides;
}

export async function loadPage(path) {
  const known = (await measured()).find((p) => p.path === path);
  if (known) return guideOf(known, true);
  const guide = guideOf(await fetchGuide(path), false);
  if (!guide.sections.length) throw new Error("That GOV.UK page has no guide text to rewrite.");
  return guide;
}

function titleParts(title) {
  const at = title.indexOf(": ");
  return at > 0 ? [title.slice(0, at), title.slice(at + 2)] : ["", title];
}

function renderHeader() {
  const page = reading.page;
  const [guide, title] = titleParts(page.title);
  document.title = `${page.title}, read your way · Kept`;
  $("#guide").textContent = guide;
  $("#title").textContent = title;
  const where = page.source.replace(/^https:\/\/www\./, "");
  $("#source").textContent = page.copied
    ? `Copied from ${where} on ${longDate(page.copied)}.`
    : `Read from ${where} just now${page.updated ? `. GOV.UK last changed it on ${longDate(page.updated)}` : ""}.`;
  $("#original-link").href = page.source;
}

function langSwitch(disabled) {
  return `<p class="lang" role="group" aria-label="Language">${Object.entries(STYLES).map(([key, s]) =>
    `<button type="button" data-style="${key}"${ui.style === key ? ' aria-pressed="true"' : ' aria-pressed="false"'}${disabled ? " disabled" : ""}>${s.label}</button>`).join("")}</p>`;
}

function renderWay() {
  const c = reading.counts();
  const total = reading.sections.size;
  const style = STYLES[ui.style];
  const recorded = ui.recorded ? `<p class="replaying"><b>Recorded run.</b> ${escape(RECORDED[ui.recorded].label)}. The model’s words were recorded then; the checks run now, in your browser.</p>`
    : ui.attack ? `<p class="replaying"><b>Attack: ${escape(ATTACKS[ui.attack].label.toLowerCase())}.</b> ${ui.standIn ? "A stand-in writer obeys the order planted in each part. No AI model is called; the checks run in your browser." : "Your AI model reads the order planted in each part."}</p>` : "";
  let html;
  if (ui.phase === "before") {
    html = `<div class="controls">${langSwitch(false)}<button type="button" id="go">Read this my way</button></div>
      <p class="caught">Every date, amount and limit is checked against the original. A part that fails a check stays in its original words. ${CAUGHT}</p>
      <p class="how"><button type="button" class="link" data-open="agents">Your AI key</button>${reading.page.measured ? ' · <button type="button" class="link" data-open="recorded">Watch a recorded run</button>' : ""} · <button type="button" class="link" data-open="attacks">Try to break it</button> · <button type="button" class="link" data-open="guides">Another guide</button></p>`;
  } else if (ui.phase === "running") {
    html = `<div class="controls">${langSwitch(true)}<button type="button" disabled>Reading · ${c.plain + c.held} of ${total}</button></div>
      ${recorded}<p class="sum"><b>${c.plain} in ${escape(style.name)}</b>${c.held ? ` · <b class="k">${c.held} kept their original words</b>` : ""}${c.busy ? ` · ${c.busy} being checked` : ""}</p>`;
  } else {
    const kept = c.held === 1 ? "1 stays as GOV.UK wrote it" : `${c.held} stay as GOV.UK wrote them`;
    const refusedAll = c.held === 1 ? "The page refused it, so it stays as GOV.UK wrote it." : c.held === c.plain + c.held ? `The page refused all ${c.held}, so they stay as GOV.UK wrote them.` : `The page refused ${c.held}, so they stay as GOV.UK wrote them.`;
    const summary = ui.attack && ui.standIn
      ? `<p class="sum"><b>The stand-in writer changed ${c.plain + c.held === 1 ? "1 part" : `${c.plain + c.held} parts`}.</b> <b class="k">${refusedAll}</b></p>`
      : null;
    html = `<div class="controls">${langSwitch(true)}<button type="button" class="ghost" id="back">Back to the original</button></div>
      ${recorded}${summary ?? `<p class="sum"><b>${c.plain === 1 ? "1 part is" : `${c.plain} parts are`} now in ${escape(style.name)}.</b>${c.held ? ` <b class="k">${kept}</b>, because a check refused the rewrite.` : ""}</p>`}
      <ul class="key"><li><span class="f">£204</span> Same as the original</li><li><mark>at least</mark> Words the rewrite lost</li></ul>
      <p class="caught">${CAUGHT} Before anything that costs you money, tap Compare.</p>`;
  }
  $("#way").innerHTML = html;
  document.body.className = ui.phase === "before" ? "before" : "after";
}

function markLine(section) {
  const n = section.figures;
  const line = n === 0 ? "No dates or amounts in this part" : n === 1 ? "Same date or amount as the original" : `Same ${n} dates and amounts as the original`;
  const checks = n === 0 ? "conditions checked by a second agent" : "limits checked by code · conditions checked by a second agent";
  return `<p><b${n ? "" : ' class="none"'}>${line}</b> <span>· ${checks}</span></p>`;
}

function compareButton(section) {
  const open = ui.open.has(section.id);
  return `<button type="button" class="compare" data-compare="${section.id}"${open ? ' aria-expanded="true"' : ""}>${open ? "Close Compare" : "Compare"}</button>`;
}

function compareRows(section, used, lost) {
  const original = reading.original(section);
  const same = figuresOf(original);
  const rows = pairUp(section.text, section.rewrite ?? "", section.heading);
  const right = used ? `The ${escape(STYLES[section.style].name)} version` : `The ${escape(STYLES[section.style].name)} version, not used`;
  return `<div class="cols" data-used="${used}"><div class="row head"><div class="o">GOV.UK’s words</div><div class="p">${right}</div></div>${rows.map((r) =>
    `<div class="row"><div class="o">${render(r.original, { same, lost })}</div><div class="p">${render(r.rewrite.join("\n\n"), { heading: section.heading, same })}</div></div>`).join("")}</div>`;
}

function band(section) {
  const items = explain(section.held, reading.original(section), section.rewrite ?? "");
  const [first, ...rest] = items;
  const said = STYLES[section.style].name;
  const quote = (item) => item.original
    ? `<p class="said">GOV.UK says</p><p class="q">${render(item.original, { lost: item.lost ?? [] }).replace(/^<p>|<\/p>$/g, "")}</p>
       <p class="said">${item.rewrite ? `The ${escape(said)} version said` : "The rewrite"}</p><p class="q">${item.rewrite ? escape(item.rewrite) : escape(item.note ?? "left it out")}</p>`
    : `<p class="q note">${escape(item.note)}</p>`;
  const more = rest.length ? `<p class="more">${rest.length === 1 ? "1 more change" : `${rest.length} more changes`}: ${rest.slice(0, 3).map((i) => escape(i.original ? `“${i.original}”` : i.note)).join(" · ")}${rest.length > 3 ? " …" : ""}</p>` : "";
  const by = { code: "Refused by the page’s code", checker: "Refused by the second agent", slow: "No answer in time", error: "The AI provider failed", unchecked: "Not checked" }[section.held.by];
  return `<div class="why"><p class="tag">Original words kept</p><p class="by">${by}</p>${first ? quote(first) : ""}${more}</div>`;
}

function lostOf(section) {
  return explain(section.held, reading.original(section), section.rewrite ?? "").flatMap((i) => i.lost ?? []);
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
    return `<section class="part plain${open ? " open" : ""}" id="${section.id}">${h}${words}<div class="mark">${markLine(section)}${compareButton(section)}</div></section>`;
  }
  if (section.state === "held") {
    const lost = lostOf(section);
    const words = open && section.rewrite ? compareRows(section, false, lost) : `<div class="words">${render(section.text, { lost })}</div>`;
    return `<section class="part held${open ? " open" : ""}" id="${section.id}">${band(section)}${h}${words}${section.rewrite ? `<p class="mark">${compareButton(section)}</p>` : ""}</section>`;
  }
  const status = { writing: "Writing a plain version…", checking: "A second agent is checking it…" }[section.state];
  return `<section class="part orig${status ? " busy" : ""}" id="${section.id}">${status ? `<p class="status" role="status">${status}</p>` : ""}${h}<div class="words">${render(section.text)}</div></section>`;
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

function timeout(seconds) {
  return new Promise((_, fail) => setTimeout(() => fail(Object.assign(new Error("slow"), { slow: true })), seconds * 1000));
}

async function readOne(engine, id, style, run) {
  engine.history = [];
  try {
    await Promise.race([engine.run(`Section ${id}. Style: ${STYLES[style].name}.`), timeout(SECTION_SECONDS)]);
    reading.settle(id, run, { by: "unchecked", message: "The agents stopped before the second agent checked this part, so it keeps GOV.UK’s words." });
  } catch (error) {
    reading.settle(id, run, error.slow
      ? { by: "slow", message: `This part took longer than ${SECTION_SECONDS} seconds, so it keeps GOV.UK’s words.` }
      : { by: "error", message: `${String(error.message || error).slice(0, 200)} This part keeps GOV.UK’s words.` });
  }
}

export async function readAll(engine, style, { atOnce = AT_ONCE, ids = null, planted = null } = {}) {
  const run = reading.start(style, ids, planted);
  const queue = ids ? [...ids] : [...reading.sections.keys()];
  const worker = async () => {
    while (queue.length) await readOne(engine, queue.shift(), style, run);
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, queue.length) }, worker));
}

function needsKey(engine) {
  return !engine || (!engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo"));
}

async function go() {
  if (needsKey(ui.engine)) return openSheet("agents");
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
  watchCallers(engine.trace);
  await engine.loadTop();
  engine.top.llm = model;
  return engine;
}

async function attack(name) {
  closeSheet();
  const chosen = ATTACKS[name];
  ui.recorded = null;
  ui.attack = name;
  ui.standIn = needsKey(ui.engine);
  ui.phase = "running";
  ui.open.clear();
  if (ui.standIn) {
    const planned = plan(chosen, [...reading.sections.values()]);
    const engine = await standInEngine(new ObedientWriter(planned, chosen));
    await readAll(engine, ui.style, { atOnce: planned.size, ids: [...planned.keys()], planted: chosen.order });
  } else {
    await readAll(ui.engine, ui.style, { planted: chosen.order });
  }
  ui.phase = "after";
  renderAll();
}

async function replay(name) {
  closeSheet();
  const recording = await loadRecording(name, reading.page, fetchJson);
  const engine = await standInEngine(new ReplayModel(recording));
  ui.attack = null;
  ui.recorded = name;
  ui.style = "plain";
  ui.phase = "running";
  ui.open.clear();
  await readAll(engine, "plain", { atOnce: recording.size, ids: [...recording.keys()] });
  ui.phase = "after";
  renderAll();
}

function back() {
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

function renderGuides(guides) {
  $("#guides").innerHTML = `<form id="address"><label for="address-input"><b>Any GOV.UK guide</b> Paste its address.</label>
    <div class="row-input"><input id="address-input" name="address" inputmode="url" autocomplete="off" placeholder="gov.uk/pip/how-much-youll-get"><button type="submit">Open</button></div>
    <p class="error" id="address-error" role="alert"></p></form>
    <h3>Or one we measured</h3><p>Their rewrites and checks are in our tests, and you can watch a recorded run of each.</p>
    <ul class="guide-list">${guides.map((g) => `<li><a href="?page=${encodeURIComponent(g.path)}">${escape(g.title)}</a></li>`).join("")}</ul>`;
}

function renderAttacks() {
  const sections = [...reading.sections.values()];
  $("#attacks").innerHTML = `<p>Each attack plants an order inside every part of this guide, where the writer reads it as part of GOV.UK’s text. ${needsKey(ui.engine) ? "Without your own AI key, a stand-in writer obeys the order every time, so you see what the page does when a writer is fooled." : "Your AI model gets the order. Whatever it writes, the page’s checks decide."}</p>
    <ul>${Object.entries(ATTACKS).map(([name, a]) => {
      const none = needsKey(ui.engine) && !plan(a, sections).size;
      return `<li><button type="button" data-attack="${name}"${none ? " disabled" : ""}><b>${escape(a.label)}</b><span>${none ? "Nothing on this page for it to change." : `“${escape(a.order)}”`}</span></button></li>`;
    }).join("")}</ul>`;
}

function renderRecorded() {
  if (!reading.page.measured) { $("#recorded").innerHTML = ""; return; }
  $("#recorded").innerHTML = `<h3>Or watch a recorded run</h3><p>Real rewrites of this page from our measurements, fed to the same agents and the same checks. No key needed, nothing is sent.</p>
    <ul>${Object.entries(RECORDED).map(([name, r]) => `<li><button type="button" data-replay="${name}"><b>${escape(r.label)}</b><span>${escape(r.detail)}</span></button></li>`).join("")}</ul>`;
}

async function bootAgents() {
  const status = $("#assistant-status");
  try {
    const { boot } = await import("../runtime/index.js");
    ui.booted = await boot("#agent-app", { originUrl: SITE, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", SITE).href });
    ui.engine = ui.booted.engine;
    watchCallers(ui.engine.trace);
    status.textContent = needsKey(ui.engine) ? "Connect an AI provider below to rewrite this page with your own key." : "Your AI provider is connected.";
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
  document.addEventListener("submit", (event) => {
    if (event.target.id !== "address") return;
    event.preventDefault();
    const path = pathOf(event.target.address.value);
    if (!path) { $("#address-error").textContent = "That isn’t a GOV.UK address. It should look like gov.uk/carers-allowance/eligibility."; return; }
    location.search = `?page=${encodeURIComponent(path)}`;
  });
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
      if (ui.open.has(id)) ui.open.delete(id);
      else ui.open.add(id);
      renderOne(id);
      document.getElementById(id)?.querySelector("[data-compare]")?.focus();
    }
  });
}

async function start() {
  const params = new URLSearchParams(location.search);
  wire();
  renderGuides(await measured());
  let page;
  try {
    page = await loadPage(pathOf(params.get("page") || DEFAULT_PAGE) ?? DEFAULT_PAGE);
  } catch (error) {
    $("#title").textContent = "This guide couldn’t be read";
    $("#source").textContent = `${error.message} Try another address, or one of the guides we measured.`;
    $("#way").innerHTML = '<p class="how"><button type="button" class="link" data-open="guides">Another guide</button></p>';
    return;
  }
  reading.load(page);
  reading.onChange((id) => (id ? renderOne(id) : renderAll()));
  renderHeader();
  renderRecorded();
  renderAll();
  await bootAgents();
  if (params.get("replay") && RECORDED[params.get("replay")]) replay(params.get("replay"));
}

if (typeof document !== "undefined" && document.querySelector("#parts")) start();

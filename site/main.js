import { STYLES } from "./reading.js";
import { escape } from "./text.js";
import { RECORDED, ReplayModel, loadRecording } from "./replay.js";
import { fetchGuide, pathOf, sectionsFromHtml } from "./govuk.js";
import { watchCallers } from "./actions.js";
import { fetchJson, startPage } from "./page.js";

const DEFAULT_PAGE = "carers-allowance/eligibility";
const LABELS = "https://github.com/markmdev/kept/blob/main/benchmark/labels.json";
export const CAUGHT = { caught: 47, real: 53 };

export function guideOf(found, measured) {
  return {
    path: found.path,
    title: found.title,
    source: found.source,
    publisher: "GOV.UK",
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

async function loadPage(path) {
  const known = (await measured()).find((p) => p.path === path);
  if (known) return guideOf(known, true);
  const guide = guideOf(await fetchGuide(path), false);
  if (!guide.sections.length) throw new Error("That GOV.UK page has no guide text to rewrite.");
  return guide;
}

function renderGuides(guides) {
  document.querySelector("#guides").innerHTML = `<form id="address"><label for="address-input"><b>Any GOV.UK guide</b> Paste its address.</label>
    <div class="row-input"><input id="address-input" name="address" inputmode="url" autocomplete="off" placeholder="gov.uk/pip/how-much-youll-get"><button type="submit">Open</button></div>
    <p class="error" id="address-error" role="alert"></p></form>
    <h3>Or one we measured</h3><p>Their rewrites and checks are in our tests, and you can watch a recorded run of each.</p>
    <ul class="guide-list">${guides.map((g) => `<li><a href="?page=${encodeURIComponent(g.path)}">${escape(g.title)}</a></li>`).join("")}</ul>`;
}

function wireAddress() {
  document.addEventListener("submit", (event) => {
    if (event.target.id !== "address") return;
    event.preventDefault();
    const path = pathOf(event.target.address.value);
    if (!path) { document.querySelector("#address-error").textContent = "That isn’t a GOV.UK address. It should look like gov.uk/carers-allowance/eligibility."; return; }
    location.search = `?page=${encodeURIComponent(path)}`;
  });
}

export const kept = {
  name: "Kept",
  style: "plain",
  sectionSeconds: 60,
  keyFigure: "£204",
  caught: `In our test set the second agent caught ${CAUGHT.caught} of ${CAUGHT.real} changed rules, marked by an AI reviewer. <a href="${LABELS}">Every mark is public.</a>`,
  attacks: true,
  guides: true,
  async load(params) {
    renderGuides(await measured());
    return loadPage(pathOf(params.get("page") || DEFAULT_PAGE) ?? DEFAULT_PAGE);
  },
  wire: wireAddress,
  read: (engine, id, style) => engine.run(`Section ${id}. Style: ${STYLES[style].name}.`),
  onEngine: (engine) => watchCallers(engine.trace),
  recorded: {
    entries: RECORDED,
    lead: "Real rewrites of this page from our measurements, fed to the same agents and the same checks. No key needed, nothing is sent.",
    available: (page) => page.measured,
    load: (name, page) => loadRecording(name, page, fetchJson),
    model: (recording) => new ReplayModel(recording),
  },
};

if (typeof document !== "undefined" && document.querySelector("#parts")) startPage(kept);

import { escape } from "./text.js";
import { readBorrowed, BorrowedReplay } from "./borrowed.js";
import { reading } from "./reading.js";
import { fetchJson, startPage } from "./page.js";

export function claroPage(copy) {
  return {
    path: new URL(copy.source).pathname.slice(1),
    title: copy.title,
    source: copy.source,
    publisher: copy.publisher,
    copied: copy.copied,
    updated: copy.updated,
    sections: copy.sections.map((s, n) => ({ id: `s${n}`, heading: s.heading, text: s.text })),
  };
}

let decided = null;

function askToBorrow(info) {
  if (decided) return Promise.resolve(decided);
  const sheet = document.querySelector("#agents");
  document.querySelector("#consent").innerHTML = `<p>This page borrows its writer and second agent from another site:</p>
    <p class="peer">${escape(info.peerLabel)} · ${escape(info.peerOrigin)}</p>
    <p>They run here, in your browser, on your AI provider. Each part’s text goes to your provider, never to ${escape(info.peerOrigin)}, and this page checks everything they hand back before showing it.</p>
    <div class="actions"><button type="button" data-borrow="always">Allow</button><button type="button" class="ghost" data-borrow="decline">Not now</button></div>`;
  sheet.dataset.show = "consent";
  document.querySelector("#agents-title").textContent = "Use agents from another site?";
  if (!sheet.open) sheet.showModal();
  return new Promise((resolve) => {
    const done = (decision) => {
      document.removeEventListener("click", pick);
      sheet.removeEventListener("close", closed);
      if (sheet.open) sheet.close();
      decided = decision;
      resolve(decision);
    };
    const pick = (event) => {
      const button = event.target.closest("[data-borrow]");
      if (button) done(button.dataset.borrow);
    };
    const closed = () => done("decline");
    document.addEventListener("click", pick);
    sheet.addEventListener("close", closed);
  });
}

function askAgainAfterNotNow() {
  document.addEventListener("click", (event) => {
    if (event.target.closest("#go, [data-replay]") && decided === "decline") decided = null;
  }, true);
}

const RECORDED = {
  "qwen-low-es-irs-1-dec": {
    label: "Live run in Spanish, 1 December",
    style: "es",
    model: "alibaba/qwen3.8-flash",
    thinking: "low",
    detail: "Kept’s agents on Qwen 3.8 Flash with low thinking, through Otari, read from a clean browser. Claro’s code and Kept’s second agent passed all five parts; the whole page took 44 seconds.",
    file: "benchmark/live/claro-irs-es-2026-12-01.json",
  },
};

export const claro = {
  name: "Claro",
  style: "es",
  sectionSeconds: 90,
  keyFigure: "59½",
  checker: "Kept’s second agent",
  intro: '<p class="borrowed">The page does not trust the agents that rewrite it. The agents come from another site. The check that accepts or refuses their work is the page’s own.</p>',
  attacks: { names: ["dates", "limits"], standIn: (planned) => new BorrowedReplay(planned) },
  guides: false,
  load: () => fetchJson("page.json"),
  wire: askAgainAfterNotNow,
  read: (engine, id, style, signal) => readBorrowed(engine, reading, id, style, signal),
  onEngine: (engine) => { engine.onConsent = askToBorrow; },
  recorded: {
    entries: RECORDED,
    lead: "A real run of this page, its words and the second agent’s verdicts recorded, fed to the same borrowed agents and this page’s same checks. No key needed, and no model is called.",
    available: () => Object.keys(RECORDED).length > 0,
    load: async (name) => new Map((await fetchJson(RECORDED[name].file)).sections.map((s) => [s.id, s])),
    model: (recording) => new BorrowedReplay(recording),
  },
};

if (typeof document !== "undefined" && document.querySelector("#parts")) startPage(claro);

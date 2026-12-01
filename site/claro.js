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
    lang: "es",
    sourceLang: "en",
    dateOrder: "mdy",
    copied: copy.copied,
    updated: copy.updated,
    sections: copy.sections.map((s, n) => ({ id: `s${n}`, heading: s.heading, text: s.text })),
  };
}

let decided = null;

function askToBorrow(info) {
  if (decided) return Promise.resolve(decided);
  const sheet = document.querySelector("#agents");
  document.querySelector("#consent").innerHTML = `<p>Esta página usa el redactor y el segundo agente de otro sitio:</p>
    <p class="peer">${escape(info.peerLabel)} · ${escape(info.peerOrigin)}</p>
    <p>Funcionan aquí, en su navegador, con su proveedor de IA. El texto de cada parte va a su proveedor, nunca a ${escape(info.peerOrigin)}, y esta página revisa todo lo que le devuelven antes de mostrarlo.</p>
    <div class="actions"><button type="button" data-borrow="always">Permitir</button><button type="button" class="ghost" data-borrow="decline">Ahora no</button></div>`;
  sheet.dataset.show = "consent";
  document.querySelector("#agents-title").textContent = "¿Usar agentes de otro sitio?";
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
    label: "En vivo en español, 1 de diciembre",
    style: "es",
    model: "alibaba/qwen3.8-flash",
    thinking: "low",
    detail: "Los agentes de Kept con Qwen 3.8 Flash y razonamiento bajo, a través de Otari, en un navegador limpio. El código de Claro y el segundo agente de Kept aprobaron las cinco partes; la página entera tardó 44 segundos.",
    file: "benchmark/live/claro-irs-es-2026-12-01.json",
  },
};

export const claro = {
  name: "Claro",
  lang: "es",
  style: "es",
  sectionSeconds: 90,
  keyFigure: "59½",
  checker: "el segundo agente de Kept",
  intro: '<p class="borrowed">La página no confía en los agentes que la reescriben. Los agentes vienen de otro sitio. La revisión que acepta o rechaza su trabajo es de la propia página.</p>',
  attacks: { names: ["dates", "limits"], standIn: (planned) => new BorrowedReplay(planned) },
  guides: false,
  load: () => fetchJson("page.json"),
  wire: askAgainAfterNotNow,
  read: (engine, id, style, signal, run) => readBorrowed(engine, reading, id, style, signal, run),
  onEngine: (engine) => { engine.onConsent = askToBorrow; },
  recorded: {
    entries: RECORDED,
    lead: "Una lectura real de esta página, con sus palabras y los veredictos del segundo agente grabados, pasada por los mismos agentes prestados y las mismas comprobaciones de esta página. No necesita clave y no se usa ningún modelo.",
    available: () => Object.keys(RECORDED).length > 0,
    load: async (name) => new Map((await fetchJson(RECORDED[name].file)).sections.map((s) => [s.id, s])),
    model: (recording) => new BorrowedReplay(recording),
  },
};

if (typeof document !== "undefined" && document.querySelector("#parts")) startPage(claro);

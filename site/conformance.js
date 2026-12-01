import { Engine } from "../runtime/index.js";
import { escape, inSentence } from "./text.js";
import { reading } from "./reading.js";
import { watchCallers } from "./actions.js";
import { guideOf, kept } from "./main.js";
import { RECORDED, ReplayModel, loadRecording } from "./replay.js";
import { readBorrowed, standIn } from "./borrowed.js";
import { browserMockCompletion } from "../runtime/llm.js";
import { OtariConnect } from "../runtime/otari-connect.js";
import { loadTabByokSetup } from "../runtime/byok.js";

const SITE = new URL("../", import.meta.url).href.replace(/\/$/, "");
const fetchJson = async (path) => {
  const response = await fetch(new URL(path, `${SITE}/`));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

export async function publicFiles() {
  const files = ["agent-manifest.json", "kept.network.json", "links.json", "agent-mcp.json", ".well-known/nsdeploy.json"];
  const lines = [`This page was served over ${location.protocol === "https:" ? "HTTPS" : location.protocol.replace(":", "").toUpperCase()} from ${location.host}.`];
  const missing = [];
  for (const file of files) {
    const response = await fetch(new URL(file, `${SITE}/`), { cache: "no-store" });
    if (!response.ok) missing.push(file);
    lines.push(`${file}: ${response.status} ${response.headers.get("content-type") ?? ""} · Access-Control-Allow-Origin: ${response.headers.get("access-control-allow-origin") ?? "not sent"}`);
  }
  const manifest = await fetchJson("agent-manifest.json");
  const network = await fetchJson(manifest.networks[0].hocon);
  const agents = network.tools.map((t) => t.name);
  lines.push(`The manifest names network “${manifest.networks[0].name}” with front agent ${manifest.networks[0].front_man}. Its network has ${agents.length} agents: ${agents.join(", ")}.`);
  if (missing.length) lines.push(`Not served: ${missing.join(", ")}.`);
  return { ok: !missing.length, lines };
}

async function internalAgentAndAction() {
  const pages = await fetchJson("benchmark/pages.json");
  const page = guideOf(pages.find((p) => p.path === "carers-allowance/eligibility"), true);
  reading.load(page);
  const engine = new Engine({ originUrl: SITE });
  watchCallers(engine.trace);
  await engine.loadTop();
  engine.top.llm = new ReplayModel(await loadRecording("default-14-nov", page, fetchJson), { speed: 0 });
  reading.start("plain", ["s1"]);
  await kept.read(engine, "s1", "plain", new AbortController().signal);
  const steps = engine.trace.events
    .filter((e) => e.phase === "start" && (e.kind === "agent" || e.kind === "tool"))
    .map((e) => (e.kind === "agent" ? `agent ${e.agent} runs` : `${e.tool} called`));
  const section = reading.sections.get("s1");
  const called = steps.includes("website_record_check called");
  return { ok: called, lines: [`Recorded words from ${inSentence(RECORDED["default-14-nov"].label)}, for the part “${section.heading}”:`, ...steps, `The page’s code passed the rewrite to the second agent, which refused it with the page’s action record_check: “${section.held.problems[0]?.original ?? ""}”. The part keeps GOV.UK’s words.`] };
}

let known = null;
const origins = async () => (known ??= await fetchJson("origins.json"));
const host = (url) => new URL(url).host;

async function borrowAcrossOrigins({ ask }) {
  const { second } = await origins();
  const answer = await fetch(new URL("page.json", `${second}/`));
  if (!answer.ok) throw new Error(`Claro's page.json: ${answer.status}`);
  const page = await answer.json();
  const part = page.sections[1];
  reading.load(page);
  const engine = standIn(new Engine({ originUrl: second }), { chat: async ({ messages, tools }) => browserMockCompletion(messages, tools) });
  const asked = [];
  engine.onConsent = async (info) => { const said = await ask(info); asked.push(`Asked first: run ${info.peerLabel} from ${info.peerOrigin}? You chose “${said === "decline" ? "Don’t allow" : "Allow"}”.`); return said; };
  await engine.loadTop();
  reading.start("es", [part.id]);
  await readBorrowed(engine, reading, part.id, "es", new AbortController().signal);
  const fetched = engine.trace.events.find((e) => e.kind === "remote_fetch" && e.phase === "end" && e.status === "ok");
  const agents = engine.trace.events.filter((e) => e.kind === "agent" && e.phase === "start").map((e) => `${e.agent} (${e.origin})`);
  const section = reading.sections.get(part.id);
  return {
    ok: !!fetched,
    lines: [
      `The caller is Claro’s network claro_reader, loaded from ${host(second)}, reading its part “${part.heading}”.`,
      ...asked,
      fetched ? `Then it fetched ${fetched.fetchedUrls.manifest} and ${fetched.fetchedUrls.hocon.replace("/./", "/")}, the exact network named plain_words.` : "Nothing was fetched from Kept.",
      `Agents that ran, all in this tab: ${agents.join(", ")}.`,
      section.state === "plain" ? "Claro’s own code checked the rewrite they handed back and showed it." : `The stand-in model writes no real rewrite, so Claro’s own code kept the original words: ${(section.held.reasons ?? [section.held.message ?? section.held.by]).join("; ")}`,
    ],
  };
}

const KEY = "sk-conformance-test-7f3a";

function streamed(result) {
  const delta = result.toolCalls.length ? { tool_calls: result.toolCalls.map((tc, index) => ({ index, ...tc })) } : { content: result.content };
  const chunks = [{ model: "stand-in", choices: [{ index: 0, delta: { role: "assistant", ...delta } }] }, { choices: [{ index: 0, delta: {}, finish_reason: result.finishReason }] }];
  return new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } });
}

async function watched(run) {
  const seen = [];
  const real = window.fetch;
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    const auth = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined)).get("authorization");
    const body = typeof init.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : null;
    const request = { host: url.host, path: url.pathname, method: init.method ?? "GET", key: auth ? auth.slice(-4) : null, model: body?.model ?? null, thinking: body?.reasoning_effort ?? null, status: null };
    seen.push(request);
    if (url.host === "router.invalid") return streamed(browserMockCompletion(body.messages, body.tools));
    const response = await real(input, init);
    request.status = response.status;
    return response;
  };
  try { await run(); } finally { window.fetch = real; }
  return seen;
}

async function defaultPath({ key }) {
  if (!key) return { ok: false, lines: ["Paste your Otari key first. It stays in this tab and goes only to Otari."] };
  const manifest = await fetchJson("agent-manifest.json");
  const network = await fetchJson(manifest.networks[0].hocon);
  const declared = { router: manifest.llm_router.base_url, model: network.llm_config.model_name, thinking: network.llm_config.reasoning_effort };
  const router = key.startsWith(OtariConnect.EU_KEY_PREFIX) ? OtariConnect.EU_ROUTER : declared.router;
  const pages = await fetchJson("benchmark/pages.json");
  reading.load(guideOf(pages.find((p) => p.path === "carers-allowance/eligibility"), true));
  const engine = new Engine({ originUrl: SITE, byokKey: key, routerOverride: router === declared.router ? "" : router });
  watchCallers(engine.trace);
  const started = performance.now();
  const seen = await watched(async () => {
    await engine.loadTop();
    reading.start("plain", ["s1"]);
    await kept.read(engine, "s1", "plain", new AbortController().signal);
  });
  const calls = seen.filter((r) => r.method === "POST" && r.model);
  const others = seen.filter((r) => !calls.includes(r));
  const section = reading.sections.get("s1");
  const routerHost = host(router);
  const ok = calls.length > 0 && calls.every((r) => r.host === routerHost && r.model === declared.model && r.thinking === declared.thinking && r.key === key.slice(-4) && r.status === 200);
  return {
    ok,
    lines: [
      `The site’s manifest names the router ${declared.router}. Its network names the model ${declared.model}, thinking ${declared.thinking}.`,
      router === declared.router ? "No router or model was picked in this tab, so the runtime used those." : `Your key is for Otari’s EU region, so the runtime used Otari’s EU address, ${router}, with the same model.`,
      `Your key ends ${key.slice(-4)}.`,
      ...calls.map((r, n) => `Model call ${n + 1}: ${r.method} ${r.host}${r.path} · ${r.model} · thinking ${r.thinking} · key ends ${r.key} · HTTP ${r.status}`),
      `Other requests: ${others.length}, all for this site’s public files on ${[...new Set(others.map((r) => r.host))].join(", ")}, ${others.some((r) => r.key) ? "and one carried the key" : "none with the key"}.`,
      `The part “${section.heading}” ${section.state === "plain" ? "is in plain words: the page’s code and the second agent both passed it" : `kept GOV.UK’s words: ${section.held?.message ?? section.held?.reasons?.join("; ") ?? section.held?.by}`}. ${((performance.now() - started) / 1000).toFixed(1)} s.`,
    ],
  };
}

async function keyStaysHome({ ask }) {
  const { second } = await origins();
  const peer = `${second}/test-networks/other-router`;
  const engine = new Engine({ originUrl: `${SITE}/test-networks/key-caller`, byokKey: KEY });
  engine.onLinkRequired = async () => `${peer}/other_router`;
  engine.onConsent = ask;
  const seen = await watched(async () => { await engine.loadTop(); await engine.run("Go."); });
  const declared = (await fetchJson(`${peer}/agent-manifest.json`)).llm_router.base_url;
  const named = (await fetchJson(`${peer}/other_router.json`)).llm_config.model_name;
  const toRouter = seen.filter((r) => r.host === "router.invalid");
  const toPeer = seen.filter((r) => r.host === host(second));
  const calls = engine.trace.events.filter((e) => e.kind === "model_call" && e.phase === "start");
  const peerCalls = calls.filter((e) => e.origin === host(second));
  return {
    ok: toRouter.length > 0 && toRouter.every((r) => r.key === KEY.slice(-4)) && toPeer.every((r) => !r.key) && !seen.some((r) => r.host === host(declared)),
    lines: [
      `This run’s key ends ${KEY.slice(-4)}. The caller’s router is router.invalid, answered in this tab by a stand-in.`,
      `${toRouter.length} model calls went to router.invalid, ${toRouter.every((r) => r.key === KEY.slice(-4)) ? "each with the key" : "not all with the key"}.`,
      `${toPeer.length} requests went to ${host(second)}, for its public files (${[...new Set(toPeer.map((r) => r.path.split("/").pop()))].join(", ")}): ${toPeer.some((r) => r.key) ? "one carried the key" : "none carried the key"}.`,
      `The second site’s manifest asks for ${declared}. Requests sent there: ${seen.filter((r) => r.host === host(declared)).length}.`,
      `Its agent ran through ${[...new Set(peerCalls.map((e) => e.routerHost))].join(", ") || "no router"} on ${[...new Set(peerCalls.map((e) => e.model))].join(", ") || "no model"}, the caller’s choice, not ${named}, the model its network names.`,
    ],
  };
}

async function privateContext({ ask }) {
  const { second } = await origins();
  const engine = new Engine({ originUrl: `${SITE}/test-networks/private-caller` });
  engine.onLinkRequired = async () => `${second}/test-networks/plain-peer/plain_peer`;
  engine.onConsent = ask;
  const slyData = { reader_language: "es", home_address: "12 Example Road" };
  await engine.loadTop();
  await engine.run("Go.", { slyData });
  const call = engine.trace.events.find((e) => e.kind === "remote_call" && e.phase === "start");
  const handed = Object.keys(call?.requestPayload?.sly_data ?? {});
  const allowed = engine.topFrontSpec().allow.to_downstream.sly_data;
  return {
    ok: !!call && handed.join() === allowed.join(),
    lines: [
      `Private context in this run: ${Object.keys(slyData).join(", ")}. The caller’s front agent names only ${allowed.join(", ")} as allowed to leave.`,
      call ? `The request handed to ${call.peerOrigin} carried: ${handed.join(", ") || "nothing"}.` : "No request reached the peer.",
      `${Object.keys(slyData).filter((k) => !handed.includes(k)).join(", ")} never left this site.`,
    ],
  };
}

async function stop(folder, link = null) {
  const engine = new Engine({ originUrl: `${SITE}/test-networks/${folder}` });
  if (link) engine.onLinkRequired = async ({ sourceNetwork }) => `${SITE}/test-networks/${link[sourceNetwork]}`;
  try {
    await engine.loadTop();
  } catch (error) {
    return { ok: true, lines: [`The runtime refused to load it: ${error.message}`, "No model was called."] };
  }
  await engine.run("Go.");
  const said = engine.trace.events.flatMap((e) => {
    if (e.kind === "composition_limit") return [`Stopped: ${e.reason}.`];
    if (e.kind === "tool" && e.status === "error" && e.phase === "end") return [`Stopped: ${e.error}`];
    if (e.kind === "tool_result" && /^Skipped/.test(e.preview)) return [`Stopped: ${e.preview.replace(/ Continue with .*$/, "")}`];
    return [];
  });
  const agents = engine.trace.events.filter((e) => e.kind === "agent" && e.phase === "start").length;
  return { ok: said.length > 0, lines: [...new Set(said)].slice(0, 3).concat(agents === 1 ? "1 agent ran." : `${agents} agent runs in all.`) };
}

const CHECKS = [
  {
    spec: "Publish a two-agent HOCON network and a manifest from an ordinary HTTPS web host.",
    status: "shown",
    body: "The manifest, the two-agent network, its link map and the agent MCP card are plain files on a static host, readable from any site.",
    runs: [{ label: "Fetch the public files", run: publicFiles }],
  },
  {
    spec: "Load and run that network in a browser with the site’s published default router and model; if BYOK is offered, also demonstrate the user-selected path.",
    status: "shown",
    body: "The published default router is Otari and the default model is Qwen 3.8 Flash. Connect with Otari and the network runs in this tab on that default. Pick another provider and it runs on yours. The run below sends one part of the Carer’s Allowance guide through the default with your own Otari key, and prints every request it made. It costs a fraction of a cent.",
    proof: { label: "The page’s recorded run of 1 December, on the same router and model", href: "./?replay=qwen-low-1-dec" },
    runs: [{ label: "Run one part on the default router and model", run: defaultPath, key: true }],
  },
  {
    spec: "Call an internal agent and at least one grounded capability through MCP or a registered local site action.",
    status: "shown",
    body: "The writer agent hands its rewrite to an internal checker agent. The page’s code stands between them: it checks the rewrite’s figures and gives the checker the original and the rewrite. The checker answers through the page’s registered action record_check.",
    runs: [{ label: "Run one part with recorded words", run: internalAgentAndAction }],
  },
  {
    spec: "After user approval, load an exact named network from a second origin and run it locally in the caller’s browser.",
    status: "shown",
    body: "Claro, a second site on its own origin, publishes no writer or checker of its own. Its network names Kept’s plain_words by address; the runtime asks the reader once, then fetches that exact network and runs it in the reader’s tab. Claro’s own code checks what it hands back.",
    link: { label: "Open Claro", href: "second" },
    runs: [{ label: "Run Claro’s network, borrowing Kept’s", run: borrowAcrossOrigins }],
  },
  {
    spec: "When a user key is active, show that the second site never receives it and cannot change the caller’s router.",
    status: "shown",
    body: "A caller with a test key loads a network from the second site whose manifest names a different router and model. This page watches every request the run makes.",
    runs: [{ label: "Run with a test key and watch the requests", run: keyStaysHome }],
  },
  {
    spec: "Show that private context is absent at the peer unless a named field is explicitly allowed.",
    status: "shown",
    body: "A caller holding two private fields calls a network on the second site. Its front agent allows one of them to leave.",
    runs: [{ label: "Run with private context", run: privateContext }],
  },
  {
    spec: "Stop an invalid network, a composition cycle, an over-budget request, and a denied origin with visible errors.",
    status: "shown",
    body: "Each run loads a small published test network from this site and runs it with the in-browser stand-in model.",
    runs: [
      { label: "A network whose agent names a missing agent", run: () => stop("missing-agent") },
      { label: "A network file that isn’t valid", run: () => stop("not-a-network") },
      { label: "Two networks that hand off to each other", run: () => stop("cycle-a", { cycle_a: "cycle-b/cycle_b", cycle_b: "cycle-a/cycle_a" }) },
      { label: "A request that fans out to 30 agent runs", run: () => stop("over-budget") },
      { label: "A network that calls a site its manifest doesn’t allow", run: () => stop("denied-origin") },
    ],
  },
];

const STATUS = { shown: "Shown", partly: "Partly", "not yet": "Not yet" };

function render() {
  document.querySelector("#checks").innerHTML = CHECKS.map((c, i) => `
    <li class="check" data-status="${c.status}">
      <div class="check-head"><span class="num">${i + 1}</span><span class="pill">${STATUS[c.status]}</span></div>
      <p class="spec">“${escape(c.spec)}”</p>
      <p>${escape(c.body)}</p>
      ${c.link ? `<p><a data-origin="${c.link.href}" href="#">${escape(c.link.label)}</a></p>` : ""}
      ${c.proof ? `<p><a href="${c.proof.href}">${escape(c.proof.label)}</a></p>` : ""}
      ${c.runs.map((r, k) => `<div class="run" id="run-${i}-${k}">${r.key ? `<label class="key">Your Otari key <input type="password" id="key-${i}-${k}" autocomplete="off" spellcheck="false" placeholder="otk_…"></label>` : ""}<button type="button" data-check="${i}" data-run="${k}">${escape(r.label)}</button><pre class="out" id="out-${i}-${k}" hidden></pre></div>`).join("")}
    </li>`).join("");
}

function asker(place) {
  return (info) => new Promise((resolve) => {
    const card = document.createElement("div");
    card.className = "ask";
    card.innerHTML = `<p>Run <b>${escape(info.peerLabel)}</b> from ${escape(info.peerOrigin)} in this tab?</p><div><button type="button" data-answer="allow">Allow</button><button type="button" class="ghost" data-answer="decline">Don’t allow</button></div>`;
    place.append(card);
    card.addEventListener("click", (event) => {
      const answer = event.target.closest("[data-answer]")?.dataset.answer;
      if (!answer) return;
      card.remove();
      resolve(answer);
    });
  });
}

if (typeof document !== "undefined" && document.querySelector("#checks")) {
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-check]");
    if (!button) return;
    const out = document.getElementById(`out-${button.dataset.check}-${button.dataset.run}`);
    button.disabled = true;
    out.hidden = false;
    out.textContent = "Running…";
    try {
      const key = document.getElementById(`key-${button.dataset.check}-${button.dataset.run}`)?.value.trim();
      const result = await CHECKS[button.dataset.check].runs[button.dataset.run].run({ ask: asker(button.parentElement), key });
      out.textContent = result.lines.join("\n");
      out.dataset.ok = String(result.ok);
    } catch (error) {
      out.textContent = `This run failed: ${error.message}`;
      out.dataset.ok = "false";
    }
    button.disabled = false;
  });

  render();
  const saved = loadTabByokSetup().key;
  for (const input of document.querySelectorAll(".run input[type=password]")) if (saved?.startsWith("otk_")) input.value = saved;
  origins().then((o) => {
    for (const a of document.querySelectorAll("a[data-origin]")) a.href = `${o[a.dataset.origin]}/`;
  });
}

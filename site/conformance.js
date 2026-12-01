import { Engine } from "../runtime/index.js";
import { escape } from "./text.js";
import { reading } from "./reading.js";
import { watchCallers } from "./actions.js";
import { guideOf } from "./main.js";
import { RECORDED, ReplayModel, loadRecording } from "./replay.js";

const SITE = new URL("../", import.meta.url).href.replace(/\/$/, "");
const fetchJson = async (path) => {
  const response = await fetch(new URL(path, `${SITE}/`));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

async function publicFiles() {
  const files = ["agent-manifest.json", "kept.network.json", "links.json", "agent-mcp.json", ".well-known/nsdeploy.json"];
  const lines = [`This page was served over ${location.protocol === "https:" ? "HTTPS" : location.protocol.replace(":", "").toUpperCase()} from ${location.host}.`];
  for (const file of files) {
    const response = await fetch(new URL(file, `${SITE}/`), { cache: "no-store" });
    lines.push(`${file}: ${response.status} ${response.headers.get("content-type") ?? ""} · Access-Control-Allow-Origin: ${response.headers.get("access-control-allow-origin") ?? "not sent"}`);
  }
  const manifest = await fetchJson("agent-manifest.json");
  const network = await fetchJson(manifest.networks[0].hocon);
  const agents = network.tools.map((t) => t.name);
  lines.push(`The manifest names network “${manifest.networks[0].name}” with front agent ${manifest.networks[0].front_man}. Its network has ${agents.length} agents: ${agents.join(", ")}.`);
  return { ok: true, lines };
}

async function internalAgentAndAction() {
  const pages = await fetchJson("benchmark/pages.json");
  const page = guideOf(pages.find((p) => p.path === "carers-allowance/eligibility"), true);
  reading.load(page);
  const engine = new Engine({ originUrl: SITE });
  watchCallers(engine.trace);
  await engine.loadTop();
  engine.top.llm = new ReplayModel(await loadRecording("default-14-nov", page, fetchJson), { speed: 0 });
  reading.start("plain", ["s2"]);
  await engine.run("Section s2. Style: plain English.");
  const steps = engine.trace.events
    .filter((e) => e.phase === "start" && (e.kind === "agent" || (e.kind === "tool" && e.toolKind !== "agent")))
    .map((e) => (e.kind === "agent" ? `agent ${e.agent} runs` : `${e.tool} called`));
  const held = reading.sections.get("s2").held;
  return { ok: true, lines: [`Recorded words from ${RECORDED["default-14-nov"].label}, for the part “The type of care you provide”:`, ...steps, `The page’s action refused the rewrite: ${held.reasons.join("; ")}. The part keeps GOV.UK’s words.`] };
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
    body: "The manifest, the three-agent network, its link map and the agent MCP card are plain files on a static host, readable from any site.",
    runs: [{ label: "Fetch the public files", run: publicFiles }],
  },
  {
    spec: "Load and run that network in a browser with the site’s published default router and model; if BYOK is offered, also demonstrate the user-selected path.",
    status: "partly",
    body: "With your own key, the agents run in this tab on the provider you connect, and the key goes only to that provider: tested end to end in the browser against a stand-in provider. The site’s own paid path, with no key, waits for a relay that holds the site’s key.",
    runs: [],
  },
  {
    spec: "Call an internal agent and at least one grounded capability through MCP or a registered local site action.",
    status: "shown",
    body: "The front agent hands each part to an internal writer agent, which calls the page’s registered action propose_rewrite. That action is the page’s own check.",
    runs: [{ label: "Run one part with recorded words", run: internalAgentAndAction }],
  },
  {
    spec: "After user approval, load an exact named network from a second origin and run it locally in the caller’s browser.",
    status: "not yet",
    body: "Comes with the second site.",
    runs: [],
  },
  {
    spec: "When a user key is active, show that the second site never receives it and cannot change the caller’s router.",
    status: "not yet",
    body: "Comes with the second site.",
    runs: [],
  },
  {
    spec: "Show that private context is absent at the peer unless a named field is explicitly allowed.",
    status: "not yet",
    body: "Comes with the second site.",
    runs: [],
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
      ${c.runs.map((r, k) => `<div class="run"><button type="button" data-check="${i}" data-run="${k}">${escape(r.label)}</button><pre class="out" id="out-${i}-${k}" hidden></pre></div>`).join("")}
    </li>`).join("");
}

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-check]");
  if (!button) return;
  const out = document.getElementById(`out-${button.dataset.check}-${button.dataset.run}`);
  button.disabled = true;
  out.hidden = false;
  out.textContent = "Running…";
  try {
    const result = await CHECKS[button.dataset.check].runs[button.dataset.run].run();
    out.textContent = result.lines.join("\n");
    out.dataset.ok = String(result.ok);
  } catch (error) {
    out.textContent = `This run failed: ${error.message}`;
    out.dataset.ok = "false";
  }
  button.disabled = false;
});

render();

import { measure } from "./measure.js";
import { render } from "./results.js";

const SITE = new URL("../", import.meta.url).href;
const fetchJson = async (path) => {
  const response = await fetch(new URL(path, SITE));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

async function start() {
  const main = document.querySelector("#results");
  try {
    const [sections, runs, labels, checks, level] = await Promise.all(["sections", "runs", "labels", "checks", "reading"].map((f) => fetchJson(`benchmark/${f}.json`)));
    const [rewrites, verdicts] = await Promise.all([
      Promise.all(runs.map(async (r) => [r.run, await fetchJson(`benchmark/rewrites/${r.run}.json`)])).then(Object.fromEntries),
      Promise.all(checks.map(async (c) => [c.file, await fetchJson(`benchmark/checks/${c.file}.json`)])).then(Object.fromEntries),
    ]);
    main.innerHTML = render(measure({ sections, runs, labels, rewrites, checks, verdicts }), sections, level);
  } catch (error) {
    main.querySelector("h1").textContent = "The measured set couldn’t be read";
    console.error(error);
  }
}

start();

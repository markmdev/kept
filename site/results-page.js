import { agreement } from "../benchmark/second-marker/score.js";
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
    const [sections, runs, unmarked, labels, checks, level] = await Promise.all(["sections", "runs", "unmarked", "labels", "checks", "reading"].map((f) => fetchJson(`benchmark/${f}.json`)));
    const [rewrites, verdicts, key, marks] = await Promise.all([
      Promise.all([...runs, ...unmarked].map(async (r) => [r.run, await fetchJson(`benchmark/rewrites/${r.run}.json`)])).then(Object.fromEntries),
      Promise.all(checks.map(async (c) => [c.file, await fetchJson(`benchmark/checks/${c.file}.json`)])).then(Object.fromEntries),
      fetchJson("benchmark/second-marker/key.json"),
      fetchJson("benchmark/second-marker/marks.json"),
    ]);
    main.innerHTML = render(measure({ sections, runs, unmarked, labels, rewrites, checks, verdicts }), sections, level, agreement(key, marks));
  } catch (error) {
    main.querySelector("h1").textContent = "The measured set couldn’t be read";
    console.error(error);
  }
}

start();

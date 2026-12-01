import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { publicFiles } from "../site/conformance.js";

const served = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the public-files check fails when a required file isn't served, even when the manifest and network load", async (t) => {
  globalThis.location = { protocol: "https:", host: "kept.test" };
  const answer = (missing) => async (url) => {
    const file = new URL(String(url)).pathname.split("/").slice(-1)[0];
    if (file === missing) return new Response("Not found", { status: 404 });
    const path = file === "nsdeploy.json" ? ".well-known/nsdeploy.json" : file;
    return new Response(file === "nsdeploy.json" ? "{}" : served(path), { headers: { "content-type": "application/json" } });
  };
  t.mock.method(globalThis, "fetch", answer("links.json"));
  const without = await publicFiles();
  assert.equal(without.ok, false);
  assert.match(without.lines.join("\n"), /links\.json: 404/);
  t.mock.method(globalThis, "fetch", answer(null));
  assert.equal((await publicFiles()).ok, true);
});

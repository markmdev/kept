import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseHocon } from "../runtime/hocon.js";
import { claroPage } from "../site/claro.js";

const root = new URL("../", import.meta.url);
const here = new URL("./", import.meta.url);
const dist = process.argv[3] ? pathToFileURL(`${resolve(process.argv[3])}/`) : new URL("dist/", here);
const origins = JSON.parse(readFileSync(process.argv[2] ?? new URL("origins.json", root), "utf8"));
const withOrigins = (text) => text.replaceAll("KEPT_ORIGIN", origins.kept).replaceAll("SECOND_ORIGIN", origins.second);

rmSync(dist, { recursive: true, force: true });
mkdirSync(new URL(".well-known/", dist), { recursive: true });
for (const folder of ["runtime", "guard", "site", "reading"]) cpSync(new URL(folder, root), new URL(folder, dist), { recursive: true });
if (existsSync(new URL("benchmark/live", root))) cpSync(new URL("benchmark/live", root), new URL("benchmark/live", dist), { recursive: true });
if (existsSync(new URL("test-networks", here))) {
  cpSync(new URL("test-networks", here), new URL("test-networks", dist), { recursive: true });
}
for (const file of ["index.html", "agent-manifest.json", "agent-mcp.json", ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json", "links.json", "_headers", "_redirects", "claro_reader.hocon"]) {
  writeFileSync(new URL(file, dist), withOrigins(readFileSync(new URL(file, here), "utf8")));
}
const network = parseHocon(readFileSync(new URL("claro_reader.hocon", dist), "utf8"));
writeFileSync(new URL("claro_reader.network.json", dist), `${JSON.stringify(network, null, 2)}\n`);
const copy = JSON.parse(readFileSync(new URL("irs-simple-ira.json", here), "utf8"));
writeFileSync(new URL("page.json", dist), `${JSON.stringify(claroPage(copy), null, 2)}\n`);
writeFileSync(new URL("origins.json", dist), `${JSON.stringify(origins, null, 2)}\n`);
console.log(`Built ${dist.pathname} for ${origins.second}, borrowing from ${origins.kept}.`);

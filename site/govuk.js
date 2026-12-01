const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", middot: "·", times: "×", eacute: "é" };

export function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === "#") return String.fromCodePoint(name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

function markdown(html) {
  const out = [];
  let cell = null, row = null, skip = 0;
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>|[^<]+|</g)) {
    if (m[0].startsWith("<!--")) continue;
    const [, closing, rawTag] = m;
    if (!rawTag) {
      if (!skip) (cell ?? out).push(decode(m[0]));
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (!closing) {
      if (tag === "script" || tag === "style") skip += 1;
      else if (tag === "h2") out.push("\n\n@@H2@@ ");
      else if (tag === "h3" || tag === "h4") out.push("\n\n### ");
      else if (tag === "p") out.push("\n\n");
      else if (tag === "ul" || tag === "ol") out.push("\n");
      else if (tag === "li") out.push("\n- ");
      else if (tag === "tr") row = [];
      else if (tag === "td" || tag === "th") cell = [];
      else if (tag === "br") out.push("\n");
    } else {
      if (tag === "script" || tag === "style") skip -= 1;
      else if (tag === "ul" || tag === "ol") out.push("\n");
      else if ((tag === "td" || tag === "th") && cell && row) { row.push(cell.join("").split(/\s+/).filter(Boolean).join(" ")); cell = null; }
      else if (tag === "tr" && row) { out.push("\n| " + row.join(" | ") + " |"); row = null; }
      else if (tag === "table") out.push("\n");
    }
  }
  return out.join("").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n");
}

export function sectionsFromHtml(html) {
  const out = [];
  markdown(html).split("@@H2@@").forEach((raw, n) => {
    const part = raw.trim();
    if (!part) return;
    if (n === 0) { out.push({ n: out.length, heading: "", text: part }); return; }
    const at = part.indexOf("\n");
    const heading = (at < 0 ? part : part.slice(0, at)).trim();
    out.push({ n: out.length, heading, text: (at < 0 ? "" : part.slice(at + 1)).trim() });
  });
  return out.filter((s) => s.text);
}

export function addressProblem(address) {
  if (pathOf(address)) return null;
  if (/(?:^|\/\/|^www\.)(?:www\.)?gov\.uk\/government\//i.test(String(address).trim()) || /^\/?government\//i.test(String(address).trim())) {
    return "That’s a GOV.UK publication or news page, not a guide. Kept reads guides, like gov.uk/carers-allowance/eligibility.";
  }
  return "That isn’t a GOV.UK guide address. It should look like gov.uk/carers-allowance/eligibility.";
}

export function pathOf(address) {
  const text = String(address || "").trim();
  if (!text) return null;
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text.replace(/^\/+/, "").replace(/^(?!www\.gov\.uk|gov\.uk)/i, "www.gov.uk/")}`);
  } catch {
    return null;
  }
  if (!/^(?:www\.)?gov\.uk$/i.test(url.hostname)) return null;
  const path = url.pathname.replace(/^\/+|\/+$/g, "");
  return /^[a-z0-9-]+(?:\/[a-z0-9-]+)?$/i.test(path) ? path.toLowerCase() : null;
}

export function guideFromContent(doc, path) {
  const [base, slug] = path.split("/");
  const parts = doc?.details?.parts;
  let body = null, title = doc?.title ?? base, at = base;
  if (parts?.length) {
    const part = slug ? parts.find((p) => p.slug === slug) : parts[0];
    if (!part) throw new Error(`${doc.title} has no part at that address. Its parts are ${parts.map((p) => `“${p.title}”`).join(", ")}.`);
    body = part.body;
    title = `${doc.title}: ${part.title}`;
    at = `${base}/${part.slug}`;
  } else {
    body = doc?.details?.body ?? "";
  }
  if (Array.isArray(body)) body = (body.find((b) => b.content_type === "text/html") ?? body[0])?.content ?? "";
  return { path: at, title, source: `https://www.gov.uk/${at}`, updated: doc?.public_updated_at ?? null, html: String(body || "") };
}

export async function fetchGuide(path, fetchImpl = fetch) {
  const base = path.split("/")[0];
  let response;
  try {
    response = await fetchImpl(`https://www.gov.uk/api/content/${base}`);
  } catch (error) {
    // WHY: GOV.UK's content API sends no CORS header on a 404, so the browser reports a missing guide as a network error.
    throw new Error(`GOV.UK has no guide at gov.uk/${path}, or couldn’t be reached.`, { cause: error });
  }
  if (!response.ok) throw new Error(response.status === 404 ? "GOV.UK has no guide at that address." : `GOV.UK answered ${response.status}.`);
  return guideFromContent(await response.json(), path);
}

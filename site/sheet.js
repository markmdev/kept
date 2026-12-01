import { OpenRouterConnect } from "../runtime/openrouter-connect.js";
import { OtariConnect } from "../runtime/otari-connect.js";

const MEASURED_MODEL = "Qwen 3.8 Flash";
const modelLabel = (id) => ({ "google/gemma-4-31b-it:free": "Gemma 4 31B" })[id] ?? id;

function block(cls, html) {
  const el = document.createElement("section");
  el.className = cls;
  el.innerHTML = html;
  return el;
}

export function shapeKeySheet(root, { publisher }) {
  const body = root.querySelector(".ns-settings-body");
  const settings = root.querySelector("details.ns-settings");
  if (!body || !settings) return;
  settings.open = true;

  const otari = root.querySelector("#ns-connect-otari");
  const openrouter = root.querySelector("#ns-connect-openrouter");
  const keyField = root.querySelector("#ns-key")?.closest("label");
  const apply = root.querySelector("#ns-apply");
  const providers = root.querySelector(".ns-key-providers");

  const way = document.createElement("div");
  way.className = "keyway";

  if (otari) {
    otari.textContent = "Connect with Otari";
    const first = block("way-otari", `<h3>Read it live with Otari</h3>
      <p>Sign in at otari.ai and approve a key for this page: nothing to copy. It runs <b>${MEASURED_MODEL}</b> with low thinking, the set-up we measured. Otari suggests a $${OtariConnect.SUGGESTED_LIMIT} spending limit for the key, and you can change it there.</p>`);
    first.append(otari);
    way.append(first);
  }

  if (keyField && apply) {
    keyField.querySelector("span").textContent = "Your AI key";
    keyField.querySelector("input").placeholder = "Paste the key from your AI provider";
    apply.textContent = "Use this key";
    const paste = block("way-paste", `<h3>Or use a key you already have</h3>
      <p>A key from an AI provider lets this page call its model for you. It isn’t a password. It stays in this browser and goes only to that provider, never to ${publisher} or to us.</p>`);
    paste.append(keyField, apply);
    if (providers) {
      const where = document.createElement("p");
      where.className = "where";
      where.append("Get one from ");
      providers.querySelectorAll("a").forEach((a, i, all) => {
        a.querySelector("small")?.remove();
        a.querySelector("span")?.remove();
        a.textContent = a.textContent.trim();
        where.append(a);
        where.append(i === all.length - 1 ? "." : i === all.length - 2 ? " or " : ", ");
      });
      paste.append(where);
    }
    if (openrouter) {
      openrouter.textContent = "Connect with OpenRouter";
      openrouter.classList.add("ghost");
      const free = document.createElement("p");
      free.className = "where";
      free.textContent = `OpenRouter signs you in with nothing to copy. It uses ${modelLabel(OpenRouterConnect.MODEL)}, a free model with a daily request limit, which we haven’t measured.`;
      paste.append(openrouter, free);
    }
    way.append(paste);
  }

  const hint = root.querySelector("#ns-profile-hint");
  if (hint) {
    hint.textContent = "";
    hint.className = "ns-hint";
    way.append(hint);
  }
  body.prepend(way);
  body.querySelector(".ns-key-help")?.remove();
  body.querySelectorAll(":scope > .ns-start-actions, :scope > .ns-hint:not(#ns-profile-hint):not(#ns-router-hint)").forEach((el) => el.remove());
}

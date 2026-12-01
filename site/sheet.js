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

function translateAdvanced(root, words) {
  root.querySelector(".ns-settings-advanced summary").textContent = words.summary;
  for (const [id, label, placeholder] of words.fields) {
    const input = root.querySelector(`#${id}`);
    input.placeholder = placeholder;
    const name = input.closest("label").querySelector("span") ?? input.closest("label").firstChild;
    if (name.textContent.includes("(optional)")) name.textContent = label;
  }
  root.querySelector("#ns-save-profile").textContent = words.save;
  root.querySelector("#ns-delete-profile").textContent = words.remove;
  const hint = root.querySelector("#ns-router-hint");
  const translate = () => {
    const said = words.routerHints[hint.textContent];
    if (said) hint.textContent = said;
  };
  translate();
  new MutationObserver(translate).observe(hint, { childList: true });
}

export function shapeKeySheet(root, { publisher, say }) {
  const w = say.sheet;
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
    otari.textContent = w.otariButton;
    const first = block("way-otari", `<h3>${w.otariTitle}</h3>
      <p>${w.otariBody(MEASURED_MODEL, OtariConnect.SUGGESTED_LIMIT)}</p>`);
    first.append(otari);
    way.append(first);
  }

  if (keyField && apply) {
    keyField.querySelector("span").textContent = w.keyLabel;
    keyField.querySelector("input").placeholder = w.keyPlaceholder;
    apply.textContent = w.useKey;
    const paste = block("way-paste", `<h3>${w.pasteTitle}</h3>
      <p>${w.pasteBody(publisher)}</p>`);
    paste.append(keyField, apply);
    if (providers) {
      const where = document.createElement("p");
      where.className = "where";
      where.append(w.getOne);
      providers.querySelectorAll("a").forEach((a, i, all) => {
        a.querySelector("small")?.remove();
        a.querySelector("span")?.remove();
        a.textContent = a.textContent.trim();
        where.append(a);
        where.append(i === all.length - 1 ? "." : i === all.length - 2 ? w.or : ", ");
      });
      paste.append(where);
    }
    if (openrouter) {
      openrouter.textContent = w.openRouterButton;
      openrouter.classList.add("ghost");
      const free = document.createElement("p");
      free.className = "where";
      free.textContent = w.openRouterBody(modelLabel(OpenRouterConnect.MODEL));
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
  const inUse = root.querySelector("#ns-in-use");
  if (inUse && w.inUse) inUse.textContent = w.inUse(inUse.textContent);
  if (w.advanced) translateAdvanced(root, w.advanced);
  body.querySelector(".ns-key-help")?.remove();
  body.querySelectorAll(":scope > .ns-start-actions, :scope > .ns-hint:not(#ns-profile-hint):not(#ns-router-hint)").forEach((el) => el.remove());
}

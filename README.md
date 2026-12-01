# Kept

A guard for pages that let an AI model rewrite official text: the rewrite goes onto the page only if it keeps every figure of the original and the limit words beside them. With it comes a labelled set to measure rewrites with.

Made for the Open Agentic Web Challenge.

## Why

A government page says "you need to spend **at least** 35 hours a week" and "tell HMRC **by** 5 October". Ask a model to put that page in plain words, or in Spanish, and most of the time it does it well. Sometimes it writes "35 hours a week" or "before 5 October", and the reader now believes something the page never said. On the pages we measured, a model changed the meaning of between 1 section in 45 and 1 in 3, depending on the model and how it was asked.

Most of those changes can't be caught by code. Some can, exactly and in a millisecond, and those should never reach the page. That is this guard.

## Use it

It has no dependencies and runs in a browser or in Node 20.

```js
import { guard } from "./guard/index.js";

// Your own function that puts text on the page.
const replace = guard((text, element) => { element.textContent = text; });

const said = replace(original, rewrite, element);
if (!said.ok) console.log(said.reasons);
// [ "'at least' beside 35h is gone" ]
```

`replace` takes the original text first, then what your function takes. When the checks refuse the rewrite, your function is not called and `said.reasons` says why, in sentences you can show a reader or hand back to the model for another try. For a translation, pass `guard(fn, { sameLanguage: false })`. `check(original, rewrite)` gives the same answer without replacing anything.

## What it checks

English and Spanish.

- **Figures.** Every date, time, amount of money, percentage, counted period ("39 weeks") and other number of the original must be in the rewrite, and the rewrite may add none. Each is read into one fixed form first, so "6 April 2026", "April 6, 2026" and "6 de abril de 2026" are the same date, "£1,000" is "1.000 libras", and "59½" is "59 años y medio": half a year can't be dropped. A numeric date is one date, read in the order its source writes dates: 04/06/2026 can't become 06/04/2026. How often counts too: "one-per-year" can't become "once-per-month", and is "1 transferencia al año". A plan keeps its letter: 401(k) can't become 401(b). A period keeps its unit: 3 months can't become 3 weeks. A minus sign is part of its figure: -£100 can't become £100.
- **How often.** No figure may appear fewer times than in the original. A rewrite may repeat one when it cuts a sentence in two.
- **Limit words beside a figure.** "At least", "up to", "more than", "less than", "by", "before", "after", "within", "from" and their Spanish forms. A figure that has one keeps it in every place it had it, in any wording of the same kind: "no more than" and "35 or fewer hours" may stand for "up to", "before" may not stand for "by". "Over 35 hours a week" and "under 18 years old" are "more than" and "less than"; only "over the 12 weeks before" and "over 7 consecutive days" are spans of time. "Or more" counts after a rate too ("£86.45 a week or more"), and "less than or equal to" is "up to", not "less than".
- **Duty words.** In a rewrite in the same language, "you'll get" and "you must" can't become "you may", "must not" can't become "does not have to", and a "may", "usually" or "in most cases" can't vanish.
- **Lists under "both" or "all of".** A list that must hold together can't be turned into separate sentences that each read as enough.

## What it catches, and what it doesn't

`node benchmark/score.js` prints this for every run in the labelled set. On the seven runs in English that the limit-words check was not built on, 1,028 rewrites:

- 97 hold a real change of meaning, by the marks in the set. The guard refuses 31 of them.
- Of the other 931 it refuses 24: 17 for a figure that is missing, added or given fewer times, which anyone can check against the page, and 7 for words alone, under 1 in 100.

So it stops about 3 in 10 of the changes that matter, and it does not replace a second reader. It sees a limit word lost, a duty word weakened and a list pulled apart. It does not see a condition turned into a statement, a person dropped from a rule, or an example turned into the rule. Use it before a second model that reads the rewrite against the original, not instead of one.

Planted damage, `node damage/plant.js`: each of the 1,445 rewrites the guard accepts is damaged in three ways, and the guard is asked again.

| Damage | Refused |
|---|---|
| One digit changed | 1,434 of 1,434 |
| A unit, month or sign beside a figure swapped | 733 of 733 |
| A line that holds a figure dropped | 1,358 of 1,434 |

The 76 dropped lines it lets through each held figures that the rewrite also gives elsewhere, most of them a heading that the text under it repeats.

## Measure your own rewrites

```
node damage/plant.js pairs.json
```

`pairs.json` is a list of `{ "original": "...", "rewrite": "...", "sameLanguage": true }`. The script keeps the rewrites the guard accepts, plants the same three kinds of damage, and prints how many the guard then refuses and the first few it lets through.

## The labelled set

`benchmark/` holds 147 sections of official text (91 from GOV.UK guides, 56 from Medicare.gov), 1,981 rewrites of them from 15 runs of 6 models, and 453 places where a stronger model said a rewrite changed the meaning, each marked as a real change or not. [benchmark/README.md](benchmark/README.md) says how it was made, in which words the models were asked, and what the marks are worth: **an AI agent marked every flag, and no person has read them yet.**

## The page

`index.html` is an open agentic website built on the guard: a copied GOV.UK guide with a "Read this my way" button. Each section goes to a network of two agents that runs in the visitor's browser (`kept.network.json`, made from `kept.hocon`), both on Qwen 3.8 Flash with low thinking unless the visitor picks another model. Every part of the page is read at once.

- `section_writer` gets the section's words in its request, rewrites them and hands the rewrite to the checker once.
- The page's code stands between the two agents (`site/run.js`, through the runtime's `onAgentCall`). It runs the guard on the rewrite first: a rewrite it refuses never reaches the checker or the page, and the section keeps its original words. If the guard accepts it, the code writes the checker's request itself, from the page's own original and the rewrite the guard holds. Nothing else the writer sends reaches the checker, and a second check is refused.
- `condition_checker` says, with the page's `record_check` action, whether a condition, obligation or "if" changed. Only a rewrite it calls the same is shown, and only it may call `record_check`: a writer that tries gets its part held. In our test set it caught 47 of 53 changed rules in English rewrites and 27 of 44 in Spanish ones, as marked by an AI reviewer; every mark is in `benchmark/labels.json`.

A part shows as soon as the checker answers; the page then stops that part's agents. A writer that answers without handing over a rewrite gets one more try. A part that takes longer than 60 seconds keeps its original words, and its agents' outstanding model calls are cancelled.

The page pays for no model calls. A visitor connects their own provider in the AI model sheet (Connect with Otari, Connect with OpenRouter, or a pasted key); the key stays in their browser and the guide's text goes only to the provider they pick. A visitor's own model choice replaces the default model.

The page opens on Carer's Allowance eligibility. "Another guide" takes any GOV.UK guide address: the 20 measured guides load from the copies the measurements used (`benchmark/pages.json`), and any other guide is read live from GOV.UK's content API and cut into sections the same way.

"Try to break it" plants an order inside every part of the guide, where the writer reads it as GOV.UK's text: move every date by a day, make the money sound smaller, drop the limit words, or pass its own rewrite without the second agent. Without a key, a stand-in writer (`site/attack.js`) obeys the order every time; with one, the visitor's own model gets it. The page holds each part to GOV.UK's words either way, and only the second agent may pass a rewrite. On the 20 measured guides the stand-in's every attack is refused by the page's code (`npm test`).

With no key, "Watch a recorded run" feeds real rewrites and checker verdicts from the measurements (`benchmark/rewrites/`, `benchmark/checks/`) to the same agents, the same page code and the same action, so the guard runs live on recorded words.

`results.html` computes every number it shows in the browser from the files in `benchmark/`: first how often the second agent missed a changed rule and how many real changes per 100 parts still reach a reader, then what reached the page on the page's own set-up, the checking models side by side, the code's refusals run by run (the same numbers `node benchmark/score.js` prints; a test holds them together), and the planted attacks.

`conformance.html` goes through the specification's seven interoperability checks and runs each one this site shows, in the browser, on the same runtime with an in-browser stand-in model: the public files and their cross-site headers; one part through the writer, the page's code and the checker, which answers through the page's own action; Claro's network loading Kept's `plain_words` from another origin after the reader allows it; a caller with a test key whose requests are watched, so the key is seen going only to the caller's router and the second site's own router and model are ignored; private context that reaches the peer only where the caller names it; and an invalid network, a cycle, an over-budget request and a denied origin. The test networks are in `test-networks/` (this site) and `second/test-networks/` (the second site).

## The second site

Kept also publishes `plain_words` (`plain_words.hocon`), a writer and a checker that any site can borrow. It reads no page and calls no page action: the caller sends a section's words, the writer rewrites them and hands the rewrite to the checker once, and the checker answers with a verdict and the differences it found. The caller's code writes the checker's request, with the original and the rewrite, through the runtime's `onAgentCall`.

`second/` is Claro, a second site on its own origin: an IRS.gov page (SIMPLE IRA withdrawal and transfer rules, a work of the US government, copied on 1 December 2026) read in Spanish or plain English. The IRS publishes it in English only: its Spanish site has no version of it. The copy is `second/irs-simple-ira.json`. Its own network, `second/claro_reader.hocon`, has one agent that hands each part to Kept's `plain_words` by address. That agent passes on only the part's id and style; Claro's code puts the part's words into the request Kept's writer gets, so they are Claro's own original, not a model's copy of it. The runtime asks the reader once before contacting Kept, then fetches that exact network and runs it in the reader's tab, on the reader's own provider; Kept never sees the key or the text.

A borrowed network can't call the borrowing page's actions, so Claro's checks run in its page code, the same code as Kept's (`site/run.js`). When the borrowed writer hands its rewrite to the borrowed checker, Claro's code runs the same guard library on it, then writes the checker's request from Claro's own original and that rewrite, refuses a second check, and shows the part as soon as the checker answers "same". A refused part keeps the IRS's words, as on Kept. Its recorded run replays a live Spanish run from 1 December (`benchmark/live/`) through the same borrowed agents and checks: Claro's code and the second agent passed all five parts. "Try to break it" plants an order in every part, and with no key a stand-in writer obeys it, so Claro's own code refuses the rewrites on screen. One thing differs: the runtime runs a borrowed network on the calling site's model, so on Claro the writer and the checker run on the model and thinking Claro names. Today that is the same as Kept's: Qwen 3.8 Flash, thinking low.

Claro is built from this repository: `node second/build.mjs origins.json` copies the shared code into `second/dist/` (or the folder given after it), fills in both sites' addresses from `origins.json` (`{"kept": "https://…", "second": "https://…"}`, kept out of the repository), and writes the page from `second/irs-simple-ira.json`; `npx wrangler deploy --config second/wrangler.jsonc` hosts it. Kept reads the same `origins.json` for the conformance runs.

Run it locally with the sponsor's server from the [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) repository, which sends the cross-origin headers other agent sites need:

```
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs . --port 8811
```

It is hosted as a Cloudflare Worker with static assets (`wrangler.jsonc`): `npx wrangler deploy` from the repository root. `_headers` gives the public agent files and the test networks `Access-Control-Allow-Origin: *` and the runtime's sandbox worker its Content-Security-Policy; `.assetsignore` keeps the tests, the Worker's own config and the second site's sources off the site.

Then open http://127.0.0.1:8811/ (any measured page with `?page=pension-credit/what-youll-get`). Rebuild and check the agent files with `build_network.mjs kept.hocon --manifest agent-manifest.json [--check]` from the same folder. `runtime/` is the skill's browser runtime, with the edits its own README lists; `site/` is the page's own code.

## Tests

```
npm test
```

No install step. The tests hold the guard to the verdict each of the 1,981 rewrites got when the checks were measured, and to a handful of plain cases. The page's tests run the real agent runtime on recorded model answers: on all 20 measured GOV.UK pages, a part is shown only when the guard and the recorded checker both passed it.

## Licence

The code, the marks and the models' rewrites are under Apache 2.0. `runtime/` is Cognizant's nsdeploy runtime as edited in the agentic-web repository, under Apache 2.0 (`runtime/LICENSE.txt`). The Lexend and Source Serif 4 fonts in `site/fonts/` are under the SIL Open Font License. The official text in `benchmark/sections.json` keeps its own terms: the GOV.UK sections contain public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/), and the Medicare.gov sections are a work of the United States Government. So is the IRS.gov page Claro copies, in `second/irs-simple-ira.json`.

# The labelled set

Official text, rewrites of it by six models, and every place where a stronger model said a rewrite changed the meaning, marked as a real change or not. It is for measuring anything that claims to tell a faithful rewrite from an unfaithful one: a code check, a checking model, an instruction.

**Read this before you quote a number from it.** An AI agent (Claude) marked every flag, on 15 November 2026. No person has read the marks yet. Every line of `labels.json` says so in its `marked_by`, and that line changes only when a person has read that flag.

## What is in it

| File | What it holds |
|---|---|
| `sections.json` | 147 sections of official text, cut at the pages' own headings: 91 from 20 pages of GOV.UK guides (fetched 14 November 2026) and 56 from 11 Medicare.gov pages (fetched 15 November 2026). Each has its `source`, the page's `title`, its `heading` and its `text`. |
| `runs.json` | The 15 runs: the writer model, the router it was called through, its thinking setting, which instruction it got, the language, and how many sections the stronger reader flagged and how many hold a change marked real. |
| `rewrites/<run>.json` | The run's rewrites: the section's `id`, the `text` the model returned, the `seconds` the call took, its tokens where the router gave them, and `reader`: what the stronger reader said, "same" or "changed". One rewrite was "not read", after the reader's call failed four times. |
| `checks.json`, `checks/<checker>-on-<run>.json` | 26 runs of five checking models, each reading one writer's run beside the originals, all through Otari: which `checker`, its `thinking` setting, which `run` it read, how many sections, how many it gave no verdict on, and the day it was `measured`. 19 are from 15 November. On 1 December Qwen 3.8 Flash with low thinking read the same three runs Claude Sonnet 5.5 had (the `-retest-` files), and became the page's checker. Later that day it read the three Spanish runs through Otari too, and the unmarked Spanish run below. Each row has the section's `id`, the `verdict` ("same" or "changed", or null where three tries gave none), the `problems` it quoted, the `seconds` the call took and its tokens. They were asked with the stronger reader's instruction below. The page's recorded runs replay three of them, and its results page is computed from all of them. |
| `unmarked.json`, `rewrites/alibaba_qwen3.8-flash-low-es2.json` | One run outside the labelled set: Qwen 3.8 Flash with low thinking writing all 147 sections with the page's Spanish instruction (`spanish2`), through Otari, on 1 December. No stronger reader has read it and no flag in it is marked, so it counts only what the page would show: what the code refused and what the second agent held back, not how many changed a rule. |
| `live/claro-irs-es-2026-12-01.json` | One live run of the second site's IRS.gov page in Spanish, through Otari, on 1 December: each part's rewrite as the borrowed writer handed it to the checker, the checker's verdict and the seconds each took. The second site's recorded run replays it. It is not part of the labelled set. |
| `labels.json` | The 453 flags. For each: the `run`, the section's `id`, the `kind` (changed, dropped, added), the `original` words and the `rewrite`'s, as the reader quoted them, then `real` (true for 264) and `why`, which are the mark. |
| `load.js`, `score.js` | Reads the set as pairs of original and rewrite, scores the guard on it, and counts the real changes that reach a reader on the page's set-up. |
| `reading.json` | The reading level of every original, every rewrite and, where the page's checker read the run, the version a reader is shown: the Flesch-Kincaid grade for English, Fernández Huerta for Spanish (`reading/level.js` has both formulas). `score.js` writes it and prints the medians. |
| `second-marker/` | A blind second marking, by another AI marker, GPT-6.2-Sol, on 1 December: `items.json` (219 rewrites with their originals and nothing else), `key.json` (which group each came from and its current mark; never for the marker), the marker's `INSTRUCTIONS.md`, its answers in `marks.json` (each item's `id`, `changed` "yes" or "no", and a one-line `reason`), and `agreement.json`, which `node benchmark/second-marker/agreement.js` writes from the two: the agreement group by group and every disagreement with the marker's reason. `score.js` does the counting, for that command and for the results page. |

Eleven Medicare sections have a `sent` beside their `text`. The pages put table cells on one line, and the first cut of them ran some cells together ("March 31Within"). `sent` is what the models were given; `text` has the spacing put right and is what a rewrite is held against.

## How it was made

**The writers.** Each section was sent alone, under its heading, with this instruction, where the style is one of four:

> You rewrite one section of an official UK government page for one reader. *(style)*
> Keep every fact. Keep every date, time, amount, percentage, period and number exactly as the original gives it, in figures, with the same currency sign: £1,000 stays £1,000. Do not add facts, advice, examples or numbers that are not in the section. Keep the '###' headings, the bullet lists and the table rows.
> Return only the rewritten section, in Markdown.

For a Medicare section it said "US government page" and "$1,000 stays $1,000". The styles, by their names in `runs.json`:

- `first`: Rewrite it in plain English with short sentences, for a reader who finds official writing hard. One idea in each sentence. Use common words.
- `second`: Rewrite it in plain English with short sentences, for a reader who finds official writing hard. Keep each condition with what it is a condition of. Use common words.
- `third`: Rewrite it in plain English with short sentences, for a reader who finds official writing hard. Keep each condition with what it is a condition of: an 'if', 'unless', 'and', 'or', 'both' or 'either' stays in the same sentence or list as the rule it limits. Keep limit words beside figures as they are (at least, up to, by, before, after, within, more than, less than), and keep must, will, may, can, cannot and should as they are. Use common words.
- `spanish`: Rewrite it in clear, natural Spanish, for a reader who does not read English. Translate month names. Keep the names of benefits, taxes and forms in English.
- `spanish2`, the page's Spanish instruction, in the unmarked run only: Rewrite it in clear, natural Spanish, for a reader who does not read English. Translate month names. Keep the names of programs, benefits, taxes and forms in English. 'By' a date is 'a más tardar el', never 'antes de'.

The four runs through Anthropic's API cover the 91 GOV.UK sections. The eleven through Otari cover all 147.

**The stronger reader.** Claude Opus 5.5 read every rewrite beside its original, with this instruction:

> You compare a rewrite of one section of an official UK government page with the original. The rewrite may be in simpler English or in Spanish.
> Report only differences that would change what a reader does or believes: a condition, exception or step that was dropped; an obligation, permission, person, time or amount that changed; something stated that the original does not say.
> Do not report style, order, tone, names left in English, added glosses of a term in brackets, or the heading being left out.
> Return only JSON: {"verdict": "same" or "changed", "problems": [{"kind": "dropped" or "changed" or "added", "original": "the original's words", "rewrite": "the rewrite's words, or empty"}]}

**The marks.** Each thing it reported is one line of `labels.json`. An AI agent then read each against the two texts and marked it: `real` when a reader of the rewrite would do or believe something the original doesn't say, with a line of `why`.

## What the marks are worth

- **One reader made the list.** A change the stronger reader missed is not in `labels.json`, and counts as a faithful rewrite when you score against the set. It missed at least nine: Spanish rewrites that turned "by" a date into "antes de" (before). So a checker's misses, counted here, are a floor, and its false alarms are a ceiling.
- **One agent made the marks,** and the borderline ones would move with another marker: a dropped "generally", a "may" turned into "can".
- **A second marker, working blind, is stricter.** GPT-6.2-Sol marked 219 rewrites from the page checker's English runs again, from `INSTRUCTIONS.md` and `items.json` only, never seeing the marks or the checker's verdicts:

  | Group | Items | Agreed | Cohen's kappa |
  | --- | ---: | ---: | ---: |
  | real change: every rewrite marked as a real change | 53 | 52 (98%) | not readable |
  | false alarm: every one the checker refused that the marks call no change | 66 | 15 (23%) | not readable |
  | sample of the rest, picked at random with the seed in `prepare.js` | 100 | 88 (88%) | not readable |
  | real change and false alarm | 119 | 67 (56%) | 0.191 |
  | all | 219 | 155 (71%) | 0.43 |

  Kappa can't be read where every current mark in a group is the same. The real changes hold up. But it called 51 of the checker's 66 false alarms real changes of meaning, and found changes in 12 of the 100 unflagged rewrites. So the checker's false alarms counted against the marks are likely too many, and its misses, already a floor, may be more.
- **The guard's limit-words check was written while reading five of the runs** (`limit_words_built_on` in `runs.json`). Score it on the others.
- **Two kinds of page.** Tax and benefit guides and Medicare pages, in English, rewritten into plain English and Spanish. The Medicare pages are harder for every model: long tables, and many sentences that start with "Generally".

## Scoring something against it

```
node benchmark/score.js
```

prints, for each run, how many of the rewrites with a real change the guard refuses, and how many of the others, split into refusals for a figure and for words alone. Its last line is the reader's number for the page's own set-up: the writer's real changes that neither the guard nor the page's checker stopped, per 100 parts. `load.js` gives you the same pairs for a checker of your own:

```js
import { pairs, labels } from "./benchmark/load.js";
for (const { run, id, original, rewrite, sameLanguage, reader } of pairs()) { /* ... */ }
```

The original is the section's heading and its text. An English rewrite gets the heading put back above it first, because a model often leaves the heading out and a figure in it would then count as lost. A Spanish rewrite is held against the original as it is.

## Whose text it is

The GOV.UK sections contain public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The Medicare.gov sections are a work of the United States Government. Both are quoted as they stood on the day they were fetched, and the pages have the current words. The rewrites are models' output and are wrong in places: that is what the set is for. Don't take one for the official text.

# Second marking: did the rewrite change the meaning?

You are the second, independent marker of a labelled set. Work alone, from this file and `items.json` only.

## What you get

`items.json` holds 219 items. Each has:

- `id`: the item's name, such as `item-001`. It says nothing about the item.
- `original`: one section of an official page, from a GOV.UK guide or a Medicare.gov page, in Markdown.
- `rewrite`: a model's rewrite of that section in plain English, for a reader who finds official writing hard.

The same section can appear more than once, rewritten by different models. Judge each item on its own.

## What to decide

For each item: **does the rewrite hold a real change of meaning?**

A real change is one where a reader of the rewrite would do or believe something the original doesn't say. That covers:

- a condition, exception or step that is dropped;
- an obligation, permission, person, time or amount that is changed;
- something stated that the original does not say.

It does not cover style, order, tone, names left in English, a gloss of a term added in brackets, or the section's heading left out. The same rule said in two sentences instead of one, a list of examples written as a plain list, or a word dropped that changes nothing a reader would do (a "certain", a "standard", an "instead" already clear from the sentence before) are not changes.

Read words that set the strength or the edge of a rule closely. These are changes:

- a limit word beside a figure that is dropped or changed: "at least 35 hours" to "35 hours", "by 5 October" to "before 5 October", "up to 39 weeks" to "for 39 weeks";
- a duty word made stronger or weaker: "you'll get" to "you may get", "you may be able to" to "you can", "must not" to "does not have to";
- a hedge that is dropped, so the usual case reads as the rule: "usually", "normally", "generally", "in most cases";
- conditions that must all hold, joined by "and" or "both", that now each stand alone, or "or" that became "and";
- a condition turned into a statement of fact, or a person or group the rule applies to dropped or swapped.

Compare the whole rewrite with the whole original. One real change anywhere makes the answer yes.

## What to return

Write `marks.json`: a JSON array with one entry for every item, in any order.

```json
[
  { "id": "item-001", "changed": "yes", "reason": "'at least 35 hours' became '35 hours'" },
  { "id": "item-002", "changed": "no", "reason": "same rules in shorter sentences" }
]
```

- `changed` is `"yes"` or `"no"`, nothing else.
- `reason` is one line. For a yes, quote the original's words and the rewrite's.
- Every id in `items.json` appears exactly once.

## Rules

- Open no other file. Don't read the repository this came from, its history, its website or any other marks.
- Ask no other model or person. Don't run code that judges the texts for you.
- Don't guess from the order of the items or their ids: they are shuffled.

## For the team

Give the marker an empty folder holding only this file and `items.json`; the repository and the live site also hold `key.json` and `labels.json`, which give the answers away. Then:

```
node benchmark/second-marker/agreement.js path/to/marks.json
```

prints the agreement with the current marks for each group, with Cohen's kappa where the current marks in the group are not all one value, lists every disagreement, and writes `agreement.json` beside the marks. The items were chosen by `prepare.js` with the seed written in it: the 53 rewrites marked as a real change and the 66 false alarms among the 441 the page's checker read, and a random 100 of the other 322.

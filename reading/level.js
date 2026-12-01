export const FORMULAS = {
  grade: "Flesch-Kincaid grade = 0.39 × words per sentence + 11.8 × syllables per word − 15.59",
  ease: "Flesch reading ease = 206.835 − 1.015 × words per sentence − 84.6 × syllables per word",
  fernandezHuerta: "Fernández Huerta = 206.84 − 60 × syllables per word − 1.02 × words per sentence",
  body: "Only a part's body is scored, in the original and in the rewrite alike: the page shows the original's heading over either, so a heading the rewrite repeats or translates on its first line is left out.",
  counting: "A sentence ends at . ! or ? before a space, at a line break or at a table cell's edge, so a heading or a list item is one. A word is a run of letters: figures such as £86.45 are not words. Syllables are counted by rule: vowel groups in English, less a silent final e, -ed or -es; vowel nuclei in Spanish.",
};

const WORD = /\p{L}+(?:['’-]\p{L}+)*/gu;

function units(text) {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .split(/\n|\||(?<=[.!?])["”’)]*\s+/)
    .map((u) => u.match(WORD) ?? [])
    .filter((words) => words.length);
}

export function syllablesEn(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "").replace(/^y/, "");
  if (!w) return 1;
  let n = (w.match(/[aeiouy]+/g) ?? []).length;
  if (/[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w)) n--;
  else if (/[^aeiouytd]ed$/.test(w)) n--;
  else if (/[^aeiouy]es$/.test(w) && !/(?:[sxzgc]|ch|sh)es$/.test(w)) n--;
  return Math.max(1, n);
}

const STRONG = new Set("aeoáéóíú");
export function syllablesEs(word) {
  const w = word.toLowerCase().replace(/(?<=[qg])u(?=[eiéí])/g, "").replace(/y(?![aeiouáéíóú])/g, "i");
  let n = 0;
  for (const group of w.match(/[aeiouáéíóúü]+/g) ?? []) {
    n++;
    for (let k = 1; k < group.length; k++) if (STRONG.has(group[k - 1]) && STRONG.has(group[k])) n++;
  }
  return Math.max(1, n);
}

function counts(text, syllables) {
  const sentences = units(text);
  const words = sentences.flat();
  return { sentences: sentences.length, words: words.length, syllables: words.reduce((n, w) => n + syllables(w), 0) };
}

const per = ({ sentences, words, syllables }) => ({ wordsPerSentence: words / sentences, syllablesPerWord: syllables / words });

/** Flesch-Kincaid grade and Flesch reading ease of an English text, with the counts they come from. */
export function english(text) {
  const c = counts(text, syllablesEn);
  if (!c.words) return { ...c, grade: null, ease: null };
  const { wordsPerSentence, syllablesPerWord } = per(c);
  return { ...c, grade: 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59, ease: 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord };
}

/** Fernández Huerta's reading ease of a Spanish text, with the counts it comes from. */
export function spanish(text) {
  const c = counts(text, syllablesEs);
  if (!c.words) return { ...c, fernandezHuerta: null };
  const { wordsPerSentence, syllablesPerWord } = per(c);
  // WHY: the 1959 paper's printed form counts sentences per 100 words, which scores short sentences as harder;
  // this is the corrected form (Law 2011), as textstat and most tools use it.
  return { ...c, fernandezHuerta: 206.84 - 60 * syllablesPerWord - 1.02 * wordsPerSentence };
}

export const level = (text, language) => (language === "es" ? spanish(text) : english(text));

const fold = (s) => s.replace(/^\s*#{1,2}\s+/, "").replaceAll("’", "'").replace(/\s+/g, " ").trim().toLowerCase();

/** A rewrite's body: its text without a first line that repeats the part's heading or is marked as a heading. */
export function body(text, heading) {
  const lines = String(text).split("\n");
  while (lines.length && (!lines[0].trim() || /^\s*#{1,2}\s/.test(lines[0]) || (heading && fold(lines[0]) === fold(heading)))) lines.shift();
  return lines.join("\n");
}

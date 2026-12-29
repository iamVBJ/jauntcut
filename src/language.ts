// What differs between the languages a post can be in. English is meant when none is given.
export type Language = "hi" | "mr"; // Hindi, Marathi
export const NAMES = { en: "English", hi: "Hindi", mr: "Marathi" } as const;

// Words a minute. English was measured on the first two recorded stories (131 and 138), Hindi on four
// voices (146 to 157) and Marathi on two (118 and 127), each reading one short text.
export const SPEED = { en: 135, hi: 150, mr: 120 } as const;

const MONTHS = {
  en: "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec",
  hi: "जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर",
  mr: "जानेवारी फेब्रुवारी मार्च एप्रिल मे जून जुलै ऑगस्ट सप्टेंबर ऑक्टोबर नोव्हेंबर डिसेंबर",
};
const CHECKED = { en: "Checked", hi: "जाँच:", mr: "तपासले:" };
export const checkedOn = (date: string, l: Language | "en" = "en") => {
  const [y, m, d] = date.split("-").map(Number);
  return `${CHECKED[l]} ${d} ${MONTHS[l].split(" ")[m - 1]} ${y}`;
};

export const DEVANAGARI = /\p{Script=Devanagari}/u;
// A word with its vowel signs. Between Devanagari letters \b finds no edge.
export const WORD = /[\p{L}\p{M}\u200c\u200d]+/gu;
const count = (s: string, what: RegExp) => s.match(what)?.length ?? 0;
// Words one of the two has and the other does not. ळ is a Marathi letter.
const ONLY = {
  hi: new Set("है हैं था थे थी और में नहीं से को के यह वह हुआ हुई किया गया लिए".split(" ")),
  mr: new Set("आहे आहेत आणि नाही नाहीत मध्ये होतं झाला झाली झाले केला केली केले साठी हे ते पण म्हणून".split(" ")),
};

// What says that the words are not in the language of the post. Its numbers would go unread then.
export const languageProblems = (texts: string[], l: Language | undefined): string[] => {
  const all = texts.join(" "), ours = count(all, /\p{Script=Devanagari}/gu), latin = count(all, /\p{Script=Latin}/gu);
  if (!l) return ours > latin ? ['the words are in Hindi or Marathi letters: say which, language: "hi" or language: "mr"'] : [];
  const problems: string[] = [];
  if (latin > ours) problems.push(`the words are mostly in Latin letters, but the language is ${NAMES[l]}: write them in Devanagari, or take the language out`);
  const words = all.match(WORD) ?? [], other = l === "hi" ? "mr" : "hi";
  const has = (which: Language) => words.filter((w) => ONLY[which].has(w) || (which === "mr" && w.includes("ळ"))).length;
  if (has(other) > has(l)) problems.push(`the language is ${NAMES[l]}, but this reads as ${NAMES[other]}`);
  // One letter can be stored in two ways that look the same. Mixed, a source would not match the words it backs.
  const old = [...new Set(words.filter((w) => w !== w.normalize("NFC")))];
  if (old.length) problems.push(`write these again as they are here, their dotted letters are stored in the old way: ${old.map((w) => w.normalize("NFC")).join(", ")}`);
  return problems;
};

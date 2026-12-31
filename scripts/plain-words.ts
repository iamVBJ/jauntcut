// What a check found, said so that anybody understands it. Only for showing: commands, jobs and other code read the
// line of the check itself, so it is never changed where it is made. A line that is not known here comes back as it is.
const SAYS: [RegExp, (...m: string[]) => string][] = [
  // a script
  [/^\d+ spoken words, about (\d+) s, needs (\d+) to (\d+)$/, (s, least, most) => `the text takes about ${s} seconds to speak. It has to be ${least} to ${most} seconds`],
  [/^its style asks for (\S+) to (\S+) s, and (\S+) to (\S+) are possible$/, (least, most, from, to) => `the style asks for ${least} to ${most} seconds, but only ${from} to ${to} are possible`],
  [/^the first line is (\d+) words, (\d+) at most$/, (n, most) => `the first line is too long: ${n} words, and the limit is ${most}`],
  [/^"(.*)" has no answer and no reason for leaving it open$/s, (ask) => `the viewer question “${ask}” has no answer, and no reason why it is left open`],
  [/^"(.*)" points to "(.*)", which the script does not say$/s, (ask, answer) => `the answer to “${ask}” should be “${answer}”, but the text does not say that`],
  [/^"(.*)" and "(.*)" point to the same words$/s, (a, b) => `the same sentence answers both “${a}” and “${b}”`],
  [/^(\d+) viewer questions answered, needs (\d+)$/, (n, least) => `the text answers ${n === "0" ? "no viewer question yet" : `only ${n} viewer question${n === "1" ? "" : "s"}`}. It needs at least ${least}`],
  [/^a source backs "(.*)", which (?:the script does not say|is said nowhere)$/s, (said) => `a source belongs to “${said}”, but the text does not say that`],
  [/^line (\d+) gives a number without a source: "(.*)"$/s, (n, said) => `line ${n} has a number without a source: “${said}”`],
  // a carousel
  [/^(\d+) slides, (\d+) at most$/, (n, most) => `there are ${n} slides. The limit is ${most}`],
  [/^an itinerary needs a route slide$/, () => "a trip needs a slide with the route"],
  [/^an itinerary needs a day slide$/, () => "a trip needs a slide for each day"],
  [/^(\d+) tips, needs (\d+)$/, (n, least) => `there ${n === "1" ? "is only 1 tip" : `are only ${n} tips`}. It needs at least ${least}`],
  [/^slide (\d+): no description of the picture$/, (n) => `slide ${n}: the picture description is missing`],
  [/^slide (\d+): the description is (\d+) letters, (\d+) at most$/, (n, has, most) => `slide ${n}: the picture description has ${has} characters. The limit is ${most}`],
  [/^slide (\d+): does not say whose passport the visa rules are for$/, (n) => `slide ${n}: say which passport the visa rules are for`],
  [/^no caption$/, () => "no caption is written yet"],
  [/^the caption is (\d+) letters, (\d+) at most$/, (n, most) => `the caption is too long: ${n} characters, and the limit is ${most}`],
  [/^the caption has (\d+) hashtags, (\d+) at most$/, (n, most) => `the caption has ${n} hashtags. The limit is ${most}`],
  [/^the caption is (\d+) letters with its photo credits, (\d+) at most$/, (n, most) => `the caption and its photo credits have ${n} characters. The limit is ${most}`],
  [/^(slide \d+|the caption): "(.*)" has no source for every number in it$/s, (where, said) => `${where}: “${said}” has a number without a source`],
  [/^own words "(.*)" are said nowhere$/s, (said) => `“${said}” is marked as our own number, but the post does not say it`],
  [/^own words "(.*)" are a price or visa rule: they need a source$/s, (said) => `“${said}” is a price or visa rule, so it needs a source`],
  // a slide as it was drawn
  [/^"(.*)" shows a number that is not in carousel\.ts$/s, (said) => `“${said}” shows a number that is not in the text`],
  [/^"(.*)" is \d+ px, \d+ at least$/s, (said) => `“${said}” is too small to read`],
  [/^"(.*)" is less than \d+ px from the edge$/s, (said) => `“${said}” is too close to the edge`],
  [/^"(.*)" is under the app's slide counter$/s, (said) => `“${said}” is hidden by the slide counter of the app`],
  [/^"(.*)" sits on "(.*)"$/s, (a, b) => `“${a}” overlaps “${b}”`],
  // the sounds
  [/^the sound (.*?) lands on "(.*)", which the voice does not say$/s, (what, on) => `the sound ${what} starts at “${on}”, but the voice does not say that`],
  [/^the sound (.*?) lands on "(.*)", which the voice says twice$/s, (what, on) => `the sound ${what} starts at “${on}”, but the voice says that twice`],
  [/^the sound (.*?) ends on ".*", which is said before ".*"$/s, (what) => `the sound ${what} would end before it starts`],
];
export const plainProblem = (line: string): string => {
  for (const [about, says] of SAYS) {
    const m = about.exec(line);
    if (m) return says(...m.slice(1));
  }
  return line;
};

// On its own on a page: a whole sentence, with its full stop.
export const inFull = (line: string) => {
  const says = plainProblem(line);
  return /^https?:/.test(says) ? says : `${says.charAt(0).toUpperCase()}${says.slice(1)}${/[.!?…।]["”’)]*$/.test(says) ? "" : "."}`;
};

// The pieces of a slide's text in one line. A sentence that has ended needs no dot before the next one.
export const inOneLine = (pieces: string[]) => pieces.reduce((all, p) => (all ? `${all}${/[.!?…।]$/.test(all) ? " " : " · "}${p}` : p), "");

// The kinds of idea the finder knows, and what they are called. No network here.
export const TRAVEL = ["seasonal", "offbeat", "trip", "tip"] as const; // a place to go
export const KNOWLEDGE = ["whatif", "space", "how", "fact", "farming", "defence", "news"] as const; // no place needed
export const KINDS = ["story", ...TRAVEL, ...KNOWLEDGE] as const;
export type IdeaKind = (typeof KINDS)[number];
// As they stand together on a page: in the menu of the ideas, and in Settings.
export const KIND_GROUPS: { name: string; kinds: IdeaKind[] }[] = [{ name: "Knowledge", kinds: ["story", "whatif", "space", "how", "fact", "news", "farming", "defence"] }, { name: "Travel", kinds: ["seasonal", "offbeat", "trip", "tip"] }];
// Lists gathered before the kinds could be chosen were for these.
export const FIRST_KINDS: readonly IdeaKind[] = ["story", ...TRAVEL];

// The first name is the one shown.
const NAMES: Record<IdeaKind, string[]> = {
  story: ["history and places", "story", "stories", "history", "geography", "history and geography", "places"],
  seasonal: ["where to go this season", "good to visit now", "in season", "seasonal", "season", "seasons"],
  offbeat: ["places few people know", "lesser-known places", "lesser known places", "offbeat", "offbeat places"],
  trip: ["trip plans", "trip plan", "trip", "trips"],
  tip: ["travel tips", "travel tip", "tip", "tips"],
  whatif: ["what if", "whatif", "what ifs"],
  space: ["space and technology", "space", "technology", "tech", "space tech"],
  how: ["how things work", "how it works", "how"],
  fact: ["facts", "fact", "general knowledge", "facts and general knowledge", "gk", "encyclopedia"],
  farming: ["farming and food", "farming", "agriculture", "food", "farmers"],
  defence: ["army and defence", "defence", "defense", "military", "defence and military", "army"],
  news: ["news explained", "news", "current affairs"],
};
export const isKind = (k: unknown): k is IdeaKind => KINDS.includes(k as IdeaKind);
// One that is not a kind is called as it was written, so that it can still be shown.
export const nameOfKind = (k: string) => (isKind(k) ? NAMES[k][0] : String(k));

const plain = (s: string) => s.toLowerCase().replaceAll("&", " and ").replace(/[^a-z]+/g, " ").trim();
export const kindCalled = (name: string) => KINDS.find((k) => NAMES[k].includes(plain(name)));
export const kindsIn = (list: string): IdeaKind[] => {
  if (plain(list) === "all") return [...KINDS];
  const said = list.split(",").map((s) => s.trim()).filter(Boolean);
  const wrong = said.filter((s) => !kindCalled(s));
  if (wrong.length) throw new Error(`not a kind of idea: ${wrong.map((w) => `"${w}"`).join(", ")}. There are: ${KINDS.map(nameOfKind).join(", ")}; or all`);
  if (!said.length) throw new Error("Choose at least one topic");
  return [...new Set(said.map((s) => kindCalled(s)!))];
};

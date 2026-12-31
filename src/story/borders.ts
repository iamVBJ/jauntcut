// Country borders for a map: cut from Natural Earth by `npm run map`, and never drawn without telling which of them
// are disputed. The country shapes follow India's official view, so a claimed area is simply inside one country
// there. Which areas those are comes from Natural Earth's own list of them.
import { type Box, type Camera, clipRing, landFor, type Point, ringPath, unwrap, view } from "./geo";
import type { Story } from "./schema";

export type Feature = { properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } };
export type Disputed = { name: string; names: string[]; note: string; rings: Point[][] }; // names: all it may be called by
// topics/<slug>/borders.json. `disputed`: what a drawn country holds, claims or touches. `others`: the rest of the box,
// which matters only if the story is about it.
export type Borders = { box: Box; countries: Record<string, Point[][]>; disputed: Disputed[]; others: Disputed[] };

const ringsOf = ({ geometry: { type, coordinates } }: Feature): Point[][] => (type === "Polygon" ? (coordinates as Point[][]) : (coordinates as Point[][][]).flat());
const cutTo = (rings: Point[][], box: Box) =>
  rings.flatMap((r) => [-360, 0, 360].map((turn) => clipRing(unwrap(r).map(([x, y]): Point => [x + turn, y]), box))).filter((r) => r.length > 2);
const short = (rings: Point[][]) => rings.map((r) => r.map(([x, y]): Point => [Number(x.toFixed(3)), Number(y.toFixed(3))]));
const inside = ([x, y]: Point, rings: Point[][]) => {
  let odd = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
  return odd;
};
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\uFEFF/g, "").trim() : "");
const nameOf = (f: Feature) => text(f.properties.ADMIN);
// Whether a claim on it is known. A base that is leased, or a zone that is patrolled, may be claimed by nobody.
const isDisputed = ({ properties: p }: Feature) => ["Disputed", "Indeterminate", "Breakaway"].includes(text(p.TYPE)) || /claimed/i.test(text(p.NOTE_BRK));

// What people call these places when it is not how Natural Earth writes them.
const ALSO: Record<string, string> = {
  "Jammu and Kashmir": "Kashmir/Jammu/काश्मीर/कश्मीर/जम्मू", "Azad Kashmir": "PoK/Pakistan-occupied Kashmir/Pakistan-administered Kashmir/आझाद काश्मीर", "Gilgit-Baltistan": "Gilgit/Baltistan/गिलगिट/गिलगित",
  "Siachen Glacier": "Siachen/सियाचिन/सियाचीन", "Aksai Chin": "अक्साई चिन/अक्साई चीन", "Arunachal Pradesh": "Arunachal/अरुणाचल", "Shaksam Valley": "Shaksam", "Near Om Parvat": "Om Parvat/Kalapani/Lipulekh/Limpiyadhura/कालापानी/लिपुलेख",
  "Bhutan (Chumbi salient)": "Chumbi/Doklam/डोकलाम", "Junagadh and Manavadar": "जूनागढ़/जुनागढ", Taiwan: "ताइवान/तैवान", Gaza: "गाझा/गाजा", Crimea: "क्रिमिया/क्रीमिया", Kosovo: "कोसोवो",
  "West of Essequibo River": "Essequibo/Esequibo", "Golan Heights": "Golan", "Shebaa Farms": "Shebaa", Artsakh: "Karabakh/Nagorno-Karabakh", "W. Sahara": "Western Sahara", "N. Cyprus": "Northern Cyprus/North Cyprus",
  "Pinnacle Is.": "Senkaku/Senkakus/Diaoyu", Dokdo: "Takeshima/Liancourt", "Spratly Is.": "Spratly/Spratlys", "Paracel Is.": "Paracel/Paracels", "Scarborough Reef": "Scarborough Shoal", "Kuril Is.": "Kuril/Kurils/Kuriles",
  "Falkland Is.": "Falkland/Falklands/Malvinas", "Br. Indian Ocean Ter.": "Chagos", "Diego Garcia NSF": "Diego Garcia", "Halayib Triangle": "Halayib/Halaib/Hala'ib", "Ilemi Triangle": "Ilemi", "Ilemi Triange": "Ilemi", "Guantanamo Bay USNB": "Guantanamo",
  "Luhansk People's Republic": "Luhansk/Lugansk", "Donetsk People's Republic": "Donetsk", "Isla del Perejil": "Perejil", "Tiran and Sanafir Is.": "Tiran/Sanafir", "Courantyne Headwaters": "Tigri",
};

const words = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
// Whether a text names a place. Marathi and Hindi write "of" and "in" onto the name, as in काश्मीरचा; काश्मीरी is a person.
const has = (all: string, name: string) => {
  const w = words(name);
  if (!w) return false;
  return /\p{Script=Devanagari}/u.test(w) ? new RegExp(`(^| )${w}(?!ी)`, "u").test(words(all)) : ` ${words(all)} `.includes(` ${w} `);
};
const callsOf = ({ properties: p }: Feature) => [p.ADMIN, p.NAME, p.NAME_LONG, p.NAME_EN, p.NAME_HI].map(text).filter(Boolean);
// All a place may be called by. "Jammu and Kashmir" is also meant by "Kashmir". Many places are filed under the country
// that holds them, or a region of it, as well: a story that says "India" or "Scotland" is not about each of those.
const namesFor = (f: Feature, countries: Feature[]) => {
  const p = f.properties, name = text(p.BRK_NAME), others = new Set(countries.map(callsOf).filter((c) => !c.includes(name)).flat());
  const long = text(p.NAME_LONG), same = words(long).split(" ").some((w) => w.length > 3 && has(name, w));
  const parts = [name, same ? long : "", text(p.NAME_EN), text(p.NAME_HI)].flatMap((n) => [n, ...n.split(/ and | \/ | \(/)]).map((n) => (n.includes("(") ? n : n.replace(/\)$/, "")));
  return [...new Set([name, ...parts.filter((n) => words(n).length > 2 && /^\P{Ll}/u.test(n) && !others.has(n)), ...(ALSO[name]?.split("/") ?? [])])];
};

// How many letters have to change to make one name of the other.
const apart = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j ? Math.min(up + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : i], []);
  return row[b.length];
};

export const cutBorders = (countries: Feature[], disputed: Feature[], wanted: string[], box: Box): Borders => {
  const drawn: Record<string, Point[][]> = {}, whole: Point[][] = [];
  for (const name of wanted) {
    const f = countries.find((c) => nameOf(c) === name);
    if (!f) {
      const low = name.toLowerCase(), close = countries.map(nameOf).filter((n) => n.toLowerCase().includes(low) || low.includes(n.toLowerCase()) || apart(n.toLowerCase(), low) <= 2).slice(0, 5);
      throw new Error(`there is no country "${name}" on this map${close.length ? `. Close to it: ${close.join(", ")}` : ". It goes by the usual English names, such as Myanmar, Czechia or United States of America"}`);
    }
    const rings = cutTo(ringsOf(f), box);
    if (!rings.length) throw new Error(`${name} is not in the map's box ${box.join(", ")}`);
    drawn[name] = short(rings);
    whole.push(...rings);
  }
  // A place belongs on the map of a country that holds it, claims it or touches it. It touches a drawn country if a point of either lies in the other, or they share a point of their edges: a map
  // of one country alone still ends where a claimed area begins.
  const edge = new Set(whole.flat().map(String));
  const touches = (rings: Point[][]) => rings.flat().some((p) => edge.has(String(p)) || inside(p, whole)) || whole.some((r) => r.some((p) => inside(p, rings)));
  // Who holds or claims it is told in a note, such as "Admin. by U.K.; Claimed by South Sudan", which is not Sudan.
  const undotted = (s: string) => s.replace(/\./g, ""), every = countries.flatMap(callsOf);
  const sides = countries.filter((c) => wanted.includes(nameOf(c))).flatMap((c) => {
    const calls = [...callsOf(c), ...[text(c.properties.ABBREV)].filter((a) => /^([A-Z]\.){2,}$/.test(a)).map(undotted)];
    return calls.map((call) => ({ call, longer: every.filter((e) => !calls.includes(e) && words(e) !== words(call) && has(e, call)) }));
  });
  const concerns = ({ properties: p }: Feature) => wanted.includes(text(p.ADMIN)) || sides.some(({ call, longer }) => has(longer.reduce((n, l) => n.replaceAll(l, "-"), undotted(text(p.NOTE_BRK))), call));
  const found = new Map<string, Disputed & { here: boolean }>();
  for (const f of disputed.filter(isDisputed)) {
    const rings = cutTo(ringsOf(f), box), p = f.properties, name = text(p.BRK_NAME);
    if (!rings.length) continue;
    const had = found.get(name); // one place may be listed in two parts, by who holds them
    found.set(name, { name, names: [...new Set([...(had?.names ?? []), ...namesFor(f, countries)])], note: had?.note || text(p.NOTE_BRK), rings: [...(had?.rings ?? []), ...short(rings)], here: had?.here || concerns(f) || touches(rings) });
  }
  const those = (here: boolean) => [...found.values()].filter((d) => d.here === here).map(({ here: _, ...d }): Disputed => d);
  return { box, countries: drawn, disputed: those(true), others: those(false) };
};

// The path of a country, or of a disputed area, for a camera. Made once for each story, outside its scenes. It takes
// borders.json as it is brought in.
export const shapesOf = (b: { countries: Record<string, number[][][]>; disputed: { name: string; rings: number[][][] }[] }) => {
  const cuts = new Map([...b.disputed.map((d) => [d.name, d.rings] as const), ...Object.entries(b.countries)].map(([name, rings]) => [name, landFor(rings as Point[][])]));
  return (name: string, cam: Camera): string => {
    const land = cuts.get(name);
    if (!land) throw new Error(`"${name}" was not cut for this map. There is ${[...cuts.keys()].join(", ")}`);
    return ringPath(land(cam), view(cam));
  };
};

// ---- saying that a border is disputed ----
export const borderCredits = (b: Borders): string[] => [
  "Map: Natural Earth. Borders follow India's official view.",
  ...(b.disputed.length ? [`Disputed, on this map: ${b.disputed.map((d) => d.name).join(", ")}.`] : []),
];

// Whether borders.json is what the story asks for now.
export const bordersWrong = (s: Story, b: Borders | undefined): string | undefined => {
  if (!s.borders) return b && `there is a borders.json, and story.ts asks for no \`borders\`: add them, or take the file away`;
  const again = `cut them ${b ? "again" : "first"}: npm run map ${s.slug}`;
  if (!b) return `the borders in story.ts are not cut yet: ${again}`;
  if (String(b.box) !== String(s.map) || String(Object.keys(b.countries)) !== String(s.borders.countries)) return `borders.json is of another box or other countries than story.ts asks for: ${again}`;
};

const SAYS = /(?<![\p{L}\p{M}])(disputed|contested|unclaimed|no man[’']s land|claim(s|ed)?(?! *\p{Nd})(?!.*\b(lives|victims|dead|deaths|people)\b))(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(विवादित|वादग्रस्त)(?!\s+(नहीं|नही|नाही|नव्हत))/iu;
// "Not disputed", "no longer disputed" and "isn't really disputed" say the opposite.
const DENIES = /(\b(not|never|no longer|cannot)|n[’']t)(\s+\p{L}+){0,2}\s+(disputed|contested|claimed)\b/iu;
const saysSo = (t: string) => SAYS.test(t) && !DENIES.test(t);
// Whether a name is on the screen: whole, or its end in the caption after the one it begins in.
const shows = (line: string[], name: string) => {
  const parts = words(name).split(" "), all = line.map(words);
  return line.some((t) => has(t, name)) || parts.slice(1).some((_, i) => all.some((t) => ` ${t}`.endsWith(` ${parts.slice(0, i + 1).join(" ")}`)) && all.some((t) => `${t} `.startsWith(`${parts.slice(i + 1).join(" ")} `)));
};

// Where a story is about a disputed place, a line has to show its name and that it is disputed. `drawn`: the words on
// the screen, line by line. Whether they say it well is for a person to see. The others go under the post. It knows the
// names above: a story that uses another one says which place it is about in `borders.about`.
export const disputeProblems = (s: Story, b: Borders | undefined, drawn: string[][]): string[] => {
  if (!s.borders || !b) return [];
  const about = s.borders.about ?? [], said = [s.title, ...s.lines.map((l) => l.caption)].join(" | "), all = [...b.disputed, ...b.others];
  const unknown = about.filter((a) => !all.some((d) => d.names.includes(a)));
  return [
    ...unknown.map((a) => `story.ts says it is about "${a}", which is no disputed place on this map. There is ${all.map((d) => d.name).join(", ") || "none"}`),
    ...all.filter((d) => d.names.some((n) => about.includes(n) || has(said, n)))
      .filter((d) => !drawn.some((line) => d.names.some((n) => shows(line, n)) && line.some(saysSo)))
      .map((d) => `the story is about ${d.name}, and no line shows its name together with a word such as "disputed" (${d.note || "its status is disputed"})`),
  ];
};

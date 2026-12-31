// Checks how country borders are cut, and that a disputed one is always told. No browser, no network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { borderCredits, type Borders, bordersWrong, cutBorders, disputeProblems, type Feature, shapesOf } from "../src/story/borders";
import type { Box, Point } from "../src/story/geo";
import type { Story } from "../src/story/schema";

const square = (x: number, y: number, side: number): Point[] => [[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]];
const land = (ADMIN: string, ring: Point[]): Feature => ({ properties: { ADMIN, NAME: ADMIN, NAME_LONG: ADMIN }, geometry: { type: "Polygon", coordinates: [ring] } });
const claimed = (BRK_NAME: string, ring: Point[], TYPE = "Disputed", NOTE_BRK: string | null = "Admin. by Nord; Claimed by Sud"): Feature => ({ properties: { BRK_NAME, TYPE, NOTE_BRK, NAME_HI: null }, geometry: { type: "MultiPolygon", coordinates: [[ring]] } });
// Nord fills 0 to 10, Sud lies right of it, 10 to 20, and Far is at 40.
const COUNTRIES = [land("Nord", square(0, 0, 10)), land("Sud", square(10, 0, 10)), land("Far", square(40, 0, 5)), land("Myanmar", square(60, 0, 5))];
const HILLS = claimed("Green Hills", square(8, 2, 2)); // in Nord, and its right edge is on the border to Sud
const BOX: Box = [-5, -5, 50, 30];
const story = (more: Partial<Story> = {}, ...captions: string[]) => ({ slug: "x", title: "X", voice: { id: "v", name: "V" }, map: BOX, borders: { countries: ["Nord"] }, lines: captions.map((caption) => ({ caption })), sources: [], ...more }) as Story;

test("cuts only the countries asked for, and only what is in the box", () => {
  const b = cutBorders(COUNTRIES, [], ["Nord", "Sud"], [5, 0, 15, 10]);
  assert.deepEqual(Object.keys(b.countries), ["Nord", "Sud"]);
  const xs = b.countries.Nord.flat().map((p) => p[0]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [5, 10]);
});

test("an unknown country is refused, with the names that come close", () => {
  assert.throws(() => cutBorders(COUNTRIES, [], ["Nordd"], BOX), /no country "Nordd".*Nord/);
  assert.throws(() => cutBorders(COUNTRIES, [], ["Burma"], BOX), /no country "Burma"/);
});

test("a country that is not in the box is refused, not left out without a word", () => {
  assert.throws(() => cutBorders(COUNTRIES, [], ["Nord", "Myanmar"], BOX), /Myanmar is not in the map's box/);
});

test("a disputed place is listed in the country that holds it, and when only its neighbour is drawn", () => {
  for (const one of ["Nord", "Sud"]) assert.deepEqual(cutBorders(COUNTRIES, [HILLS], [one], BOX).disputed.map((d) => d.name), ["Green Hills"], one);
});

test("one that no drawn country holds, claims or touches is kept apart, and one outside the box is not there", () => {
  const far = cutBorders(COUNTRIES, [HILLS], ["Far"], BOX);
  assert.deepEqual([far.disputed, far.others.map((d) => d.name)], [[], ["Green Hills"]]);
  assert.equal(disputeProblems(story({}, "Who owns the Green Hills?"), far, [[]]).length, 1, "a story about it still has to say so");
  assert.deepEqual(cutBorders(COUNTRIES, [HILLS], ["Nord"], [0, 5, 10, 10]).others, []);
  assert.deepEqual(cutBorders(COUNTRIES, [HILLS], ["Nord"], [0, 5, 10, 10]).disputed, []);
});

test("an island far out is listed on the map of a country that claims it, and not on one whose name is only part of that", () => {
  const isle = claimed("Isle", square(30, 20, 1), "Disputed", "Admin. by U.K.; Claimed by South Sud"), all = [...COUNTRIES, land("South Sud", square(20, 0, 5)), { ...land("Kingdom", square(26, 0, 3)), properties: { ADMIN: "Kingdom", ABBREV: "U.K." } }];
  const on = (one: string) => cutBorders(all, [isle], [one], BOX).disputed.length;
  assert.deepEqual([on("South Sud"), on("Kingdom"), on("Sud")], [1, 1, 0]);
});

test("a disputed place that holds a whole drawn country is listed", () => {
  assert.equal(cutBorders(COUNTRIES, [claimed("All of it", square(-2, -2, 14))], ["Nord"], BOX).disputed.length, 1);
});

test("a place that is leased or patrolled, and claimed by nobody, is not disputed. One that is claimed is, whatever its type", () => {
  const cut = (type: string, note: string | null) => cutBorders(COUNTRIES, [claimed("Place", square(2, 2, 2), type, note)], ["Nord"], BOX).disputed.length;
  assert.deepEqual([cut("Lease", "Leased to Sud"), cut("Overlay", "Patrolled"), cut("Geo subunit", null)], [0, 0, 0]);
  assert.deepEqual([cut("Lease", "Leased to Sud; Claimed by Far"), cut("Disputed", null), cut("Breakaway", null), cut("Indeterminate", null)], [1, 1, 1, 1]);
});

test("a shape is a closed path for the country, and one that was not cut is refused", () => {
  const shape = shapesOf(cutBorders(COUNTRIES, [], ["Nord"], BOX)), cam = { lon: 5, lat: 5, pxPerDeg: 40 };
  assert.match(shape("Nord", cam), /^M[\d.,L-]+Z$/);
  assert.throws(() => shape("Sud", cam), /"Sud" was not cut.*Nord/);
});

const cut = cutBorders(COUNTRIES, [HILLS, claimed("Jammu and Kashmir", square(1, 1, 2))], ["Nord"], BOX);
test("a story that names a disputed place has to say so on the picture, in one line with its name", () => {
  const s = story({}, "Who owns the Green Hills?", "Nobody knows.");
  assert.match(disputeProblems(s, cut, [["GREEN HILLS"], ["disputed"]]).join(), /Green Hills.*disputed/);
  assert.deepEqual(disputeProblems(s, cut, [["GREEN HILLS", "Disputed by two"], []]), []);
  assert.deepEqual(disputeProblems(s, cut, [["The green hills are contested"], []]), []);
});

test("a place filed under its country's name as well is not named by that country", () => {
  const filed = { ...HILLS, properties: { ...HILLS.properties, NAME_LONG: "Nord", NAME_EN: "Nord", NAME_HI: "नॉर्ड" } }, nord = { ...COUNTRIES[0], properties: { ...COUNTRIES[0].properties, NAME_HI: "नॉर्ड" } };
  const b = cutBorders([nord, ...COUNTRIES.slice(1)], [filed], ["Nord"], BOX);
  assert.deepEqual(b.disputed[0].names, ["Green Hills"]);
  assert.deepEqual(disputeProblems(story({}, "Nord is a large country."), b, [[]]), []);
});

test("half of a double name counts as naming it, and a word that only begins like it doesn't", () => {
  assert.equal(disputeProblems(story({}, "Why Kashmir?"), cut, [[]]).length, 1);
  assert.deepEqual(disputeProblems(story({}, "Why Kashmiris?"), cut, [[]]), []);
  assert.deepEqual(disputeProblems(story({}, "Why Kashmir?"), cut, [["Kashmir", "disputed"]]), []);
});

test("not disputed, or undisputed, is not saying that it is", () => {
  const s = story({}, "The Green Hills.");
  for (const words of ["undisputed", "not disputed", "No longer disputed", "It isn't disputed", "It isn’t really disputed", "never contested", "The quake claimed 80,000 lives", "It claimed many lives", "विवादित नहीं", "वादग्रस्त नाही"]) assert.equal(disputeProblems(s, cut, [["Green Hills", words]]).length, 1, words);
  for (const words of ["Disputed", "claimed by two countries", "Sud claims it", "no man's land", "विवादित", "वादग्रस्त भाग"]) assert.deepEqual(disputeProblems(s, cut, [["Green Hills", words]]), [], words);
});

test("a name that runs on from one short caption into the next is on the screen, and its two halves alone are not", () => {
  const s = story({}, "They say the Green Hills are theirs, and it is disputed.");
  assert.deepEqual(disputeProblems(s, cut, [["They say the Green", "Hills are theirs,", "and it is disputed."]]), []);
  assert.equal(disputeProblems(s, cut, [["Green fields", "and Hills", "disputed"]]).length, 1);
});

test("a story can say it is about a place the script does not name, and a name that isn't there is refused", () => {
  assert.equal(disputeProblems(story({ borders: { countries: ["Nord"], about: ["Green Hills"] } }, "Look here."), cut, [[]]).length, 1);
  assert.match(disputeProblems(story({ borders: { countries: ["Nord"], about: ["Blue Hills"] } }, "Look."), cut, [[]]).join(), /Blue Hills.*Green Hills/);
});

test("one that is only in the background goes under the post, and nothing fails", () => {
  assert.deepEqual(disputeProblems(story({}, "A river."), cut, [[]]), []);
  assert.deepEqual(borderCredits(cut), ["Map: Natural Earth. Borders follow India's official view.", "Disputed, on this map: Green Hills, Jammu and Kashmir."]);
  assert.equal(borderCredits(cutBorders(COUNTRIES, [], ["Far"], BOX)).length, 1);
});

test("other countries or another box than were cut are refused until they are cut again", () => {
  assert.equal(bordersWrong(story(), cut), undefined);
  assert.match(bordersWrong(story({ borders: { countries: ["Nord", "Sud"] } }), cut)!, /npm run map x/);
  assert.match(bordersWrong(story({ map: [0, 0, 1, 1] }), cut)!, /npm run map x/);
  assert.match(bordersWrong(story(), undefined)!, /npm run map x/);
  assert.match(bordersWrong(story({ borders: undefined }), cut)!, /borders/);
  assert.equal(bordersWrong(story({ borders: undefined }), undefined), undefined);
});

const FILES = [".cache/borders/ne_10m_admin_0_countries_ind.geojson", ".cache/borders/ne_10m_admin_0_disputed_areas.geojson"];
const missing = FILES.filter((f) => !existsSync(f));
test("on the real map, India has its disputed places", { skip: missing.length ? `NOT CHECKED, this Mac lacks ${missing.join(" and ")}` : false }, () => {
  const [countries, disputed] = FILES.map((f) => (JSON.parse(readFileSync(f, "utf8")) as { features: Feature[] }).features);
  const near = (wanted: string[], box: Box): Borders => cutBorders(countries, disputed, wanted, box);
  const names = near(["India"], [66, 5, 99, 38]).disputed.map((d) => d.name);
  for (const name of ["Aksai Chin", "Arunachal Pradesh", "Jammu and Kashmir", "Gilgit-Baltistan", "Azad Kashmir", "Siachen Glacier"]) assert.ok(names.includes(name), `${name} is not in ${names}`);
  const india = near(["India"], [66, 5, 99, 38]), only = (...lines: string[]) => disputeProblems(story({ borders: { countries: ["India"] } }, ...lines), india, [[]]).length;
  assert.equal(only("India is nearly two pieces.", "भारत बड़ा देश है।"), 0, "a story that says India is not about each of them");
  assert.equal(only("Who owns Aksai Chin?"), 1);
  for (const says of ["Why do soldiers live on Siachen?", "Who owns Arunachal?", "काश्मीर कोणाचे आहे?", "काश्मीरचा प्रश्न काय आहे?"]) assert.equal(only(says), 1, says);
  const on = (wanted: string[], box: Box, says: string) => disputeProblems(story({ borders: { countries: wanted } }, says), near(wanted, box), [[]]).length;
  assert.equal(on(["India", "Bhutan"], [66, 5, 99, 38], "Bhutan is a small country."), 0);
  assert.equal(on(["United Kingdom"], [-15, 49, 3, 62], "Scotland is in the north."), 0);
  assert.equal(on(["South Korea", "Japan"], [124, 30, 146, 46], "Korea has a south and a north."), 0);
  for (const [wanted, box, says] of [
    [["South Korea", "Japan"], [124, 30, 146, 46], "Who owns Dokdo?"], [["China", "Vietnam"], [100, 5, 122, 30], "Who owns the Spratly Islands?"], [["China", "Vietnam"], [100, 5, 122, 30], "Who owns the Paracel Islands?"],
    [["Argentina"], [-76, -56, -50, -20], "Who owns the Falklands?"], [["Venezuela", "Guyana"], [-74, 0, -56, 13], "Venezuela wants Essequibo."], [["Syria"], [32, 29, 43, 38], "Who owns the Golan?"], [["Taiwan"], [118, 21, 123, 26], "ताइवान किसका है?"],
  ] as [string[], Box, string][]) assert.equal(on(wanted, box, says), 1, says);
  assert.ok(near(["Pakistan"], [60, 23, 80, 38]).disputed.some((d) => d.name === "Siachen Glacier"), "Pakistan claims it");
  assert.ok(near(["South Korea", "Japan"], [124, 30, 146, 46]).disputed.some((d) => d.name === "Dokdo"));
  assert.ok(near(["China"], [70, 25, 100, 40]).disputed.some((d) => d.name === "Aksai Chin"), "seen from China, whose border ends there");
  assert.ok(!names.includes("Crimea") && !names.includes("Bir Tawil"));
  assert.deepEqual(near(["Egypt", "Sudan", "Bir Tawil"], [30, 20, 38, 25]).disputed.map((d) => d.name).sort(), ["Bir Tawil", "Halayib Triangle"]);
});

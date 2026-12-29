// Hindi and Marathi: the same checks as in English, in the words of the language.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Carousel } from "../src/carousel/schema";
import { checkedLine, goesStale, spans, VISA } from "../src/carousel/words";
import { languageProblems } from "../src/language";
import type { Story } from "../src/story/schema";
import { cueTime, estimateVoice, spokenText, wordCount } from "../src/story/timing";
import { checkCarousel, slideProblems } from "./carousel-rules";
import { amountsIn, numbersIn } from "./number-rules";
import { checkScript, onlyDrawn } from "./script-rules";

// How macOS itself writes 0 to 100 out in words, and a few larger ones: not taken from our own lists.
const HI = "शून्य,एक,दो,तीन,चार,पाँच,छह,सात,आठ,नौ,दस,ग्यारह,बारह,तेरह,चौदह,पन्द्रह,सोलह,सत्रह,अठारह,उन्नीस,बीस,इक्कीस,बाईस,तेईस,चौबीस,पच्चीस,छब्बीस,सत्ताईस,अट्ठाईस,उनतीस,तीस,इकतीस,बत्तीस,तैंतीस,चौंतीस,पैंतीस,छत्तीस,सैंतीस,अड़तीस,उनतालीस,चालीस,इकतालीस,बयालीस,तैंतालीस,चौवालीस,पैंतालीस,छियालीस,सैंतालीस,अड़तालीस,उनचास,पचास,इक्यावन,बावन,तिरेपन,चौवन,पचपन,छप्पन,सत्तावन,अट्ठावन,उनसठ,साठ,इकसठ,बासठ,तिरेसठ,चौंसठ,पैंसठ,छियासठ,सड़सठ,अड़सठ,उनहत्तर,सत्तर,इकहत्तर,बहत्तर,तिहत्तर,चौहत्तर,पचहत्तर,छिहत्तर,सतहत्तर,अठहत्तर,उनासी,अस्सी,इक्यासी,बयासी,तिरासी,चौरासी,पचासी,छियासी,सत्तासी,अट्ठासी,नवासी,नब्बे,इक्यानबे,बानबे,तिरानबे,चौरानबे,पंचानबे,छियानबे,सत्तानबे,अट्ठानबे,निन्यानबे,एक सौ".split(",");
const MR = "शून्य,एक,दोन,तीन,चार,पाच,सहा,सात,आठ,नऊ,दहा,अकरा,बारा,तेरा,चौदा,पंधरा,सोळा,सतरा,अठरा,एकोणीस,वीस,एकवीस,बावीस,तेवीस,चोवीस,पंचवीस,सव्वीस,सत्तावीस,अठ्ठावीस,एकोणतीस,तीस,एकतीस,बत्तीस,तेहतीस,चौतीस,पस्तीस,छत्तीस,सदतीस,अडतीस,एकोणचाळीस,चाळीस,एक्केचाळीस,बेचाळीस,त्रेचाळीस,चव्वेचाळीस,पंचेचाळीस,सेहेचाळीस,सत्तेचाळीस,अठ्ठेचाळीस,एकोणपन्नास,पन्नास,एक्कावन्न,बावन्न,त्रेपन्न,चौपन्न,पंचावन्न,छप्पन्न,सत्तावन्न,अठ्ठावन्न,एकोणसाठ,साठ,एकसष्ट,बासष्ट,त्रेसष्ट,चौसष्ट,पासष्ट,सहासष्ट,सदुसष्ट,अडुसष्ट,एकोणसत्तर,सत्तर,एकाहत्तर,बाहत्तर,त्र्याहत्तर,चौर्‍याहत्तर,पंच्याहत्तर,शहात्तर,सत्त्याहत्तर,अठ्ठ्याहत्तर,एकोणऐंशी,ऐंशी,एक्क्याऐंशी,ब्याऐंशी,त्र्याऐंशी,चौर्‍याऐंशी,पंच्याऐंशी,शहाऐंशी,सत्त्याऐंशी,अठ्ठ्याऐंशी,एकोणनव्वद,नव्वद,एक्याण्णव,ब्याण्णव,त्र्याण्णव,चौर्‍याण्णव,पंच्याण्णव,शहाण्णव,सत्त्याण्णव,अठ्ठ्याण्णव,नव्व्याण्णव,शंभर".split(",");
const LARGE = { hi: [[125, "एक सौ पच्चीस"], [150, "एक सौ पचास"], [250, "दो सौ पचास"], [350, "तीन सौ पचास"], [700, "सात सौ"], [999, "नौ सौ निन्यानबे"], [1100, "एक हज़ार एक सौ"], [1700, "एक हज़ार सात सौ"], [1905, "एक हज़ार नौ सौ पाँच"], [1980, "एक हज़ार नौ सौ अस्सी"], [2026, "दो हज़ार छब्बीस"], [12500, "बारह हज़ार पाँच सौ"], [100000, "एक लाख"], [150000, "एक लाख पचास हज़ार"], [10000000, "एक करोड़"], [1234567, "बारह लाख चौंतीस हज़ार पाँच सौ सड़सठ"]], mr: [[125, "एकशे पंचवीस"], [150, "एकशे पन्नास"], [250, "दोनशे पन्नास"], [350, "तीनशे पन्नास"], [700, "सातशे"], [999, "नऊशे नव्व्याण्णव"], [1100, "एक हजार शंभर"], [1700, "एक हजार सातशे"], [1905, "एक हजार नऊशे पाच"], [1980, "एक हजार नऊशे ऐंशी"], [2026, "दोन हजार सव्वीस"], [12500, "बारा हजार पाचशे"], [100000, "एक लाख"], [150000, "एक लाख पन्नास हजार"], [10000000, "एक कोटी"], [1234567, "बारा लाख चौतीस हजार पाचशे सदुसष्ट"]] } as const;
const values = (s: string, l?: "hi" | "mr") => numbersIn(s, l).map((n) => n.value);
const amounts = (s: string, l?: "hi" | "mr") => amountsIn(s, l).map(([a, b]) => s.slice(a, b));

test("every number from 0 to 100 is known in Hindi and in Marathi, as macOS writes it", () => {
  for (const [l, all] of [["hi", HI], ["mr", MR]] as const) {
    assert.equal(all.length, 101);
    const wrong = all.flatMap((w, n) => (values(w, l).join() === String(n) ? [] : [`${l} ${n} ${w}: ${values(w, l).join() || "no number"}`]));
    assert.deepEqual(wrong, []);
  }
});
test("the other common spellings of a number are known too, so it can't pass without a source", () => {
  const hi: Record<number, string> = {
    24: "चौबिस", 25: "पचीस पच्चिस", 27: "सताईस", 33: "तेतीस", 36: "छतीस", 38: "अड़त्तीस", 43: "तेतालीस", 57: "सतावन", 73: "तिहतर", 74: "चौहतर", 75: "पचहतर पिछत्तर पिछहत्तर", 76: "छिहतर छियत्तर", 77: "सतत्तर सतहतर", 78: "अठत्तर अठहतर",
    85: "पिचासी पच्चासी", 91: "इक्यानवें", 92: "बानवें", 93: "तिरानवें", 94: "चौरानवें", 95: "पिचानवे पिचानबे पचानवें", 96: "छियानवें", 97: "सतानवे सत्तानवें", 98: "अट्ठानवें", 99: "निन्यानवें निनानवे",
  };
  const mr: Record<number, string> = {
    23: "तेविस", 24: "चोविस", 25: "पंचविस", 27: "सत्ताविस", 28: "अठ्ठाविस", 29: "एकूणतीस", 33: "तेतीस", 39: "एकूणचाळीस", 41: "एकेचाळीस", 44: "चवेचाळीस", 46: "शेचाळीस", 49: "एकूणपन्नास", 51: "एकावन्न", 59: "एकूणसाठ", 67: "सदूसष्ट", 68: "अडूसष्ट अडसष्ट", 69: "एकूणसत्तर",
    72: "ब्याहत्तर", 73: "त्रेहत्तर", 75: "पंचाहत्तर", 77: "सत्ताहत्तर", 78: "अठ्ठाहत्तर", 79: "एकूणऐंशी", 81: "एक्काऐंशी", 82: "ब्यांशी", 83: "त्र्यांशी", 84: "चौऱ्यांशी", 85: "पंचाऐंशी पंच्यांशी", 87: "सत्ताऐंशी", 88: "अठ्ठाऐंशी अठ्ठ्यांशी", 89: "एकूणनव्वद",
    91: "एक्काण्णव", 95: "पंचाण्णव", 97: "सत्ताण्णव", 98: "अठ्ठाण्णव", 99: "नव्वाण्णव",
  };
  for (const [l, all] of [["hi", hi], ["mr", mr]] as const)
    assert.deepEqual(Object.entries(all).flatMap(([n, ways]) => ways.split(" ").flatMap((w) => (values(w, l).join() === n ? [] : [`${l} ${n} ${w}: ${values(w, l).join() || "no number"}`]))), []);
  assert.deepEqual(amounts("भारताच्या स्वातंत्र्याला पंचाहत्तर वर्षे झाली", "mr"), ["पंचाहत्तर"]);
  assert.deepEqual(amounts("गाँव के निवासी", "hi"), []); // residents, not 89
});
test("larger numbers in words have their value", () => {
  for (const l of ["hi", "mr"] as const) assert.deepEqual(LARGE[l].filter(([n, w]) => values(w, l).join() !== String(n)).map(([n, w]) => `${l} ${n} ${w}: ${values(w, l)}`), []);
});
test("numbers are read the way people say them", () => {
  const hi: [string, string][] = [["उन्नीस सौ अस्सी", "1980"], ["सत्रह सौ", "1700"], ["डेढ़ सौ", "150"], ["ढाई हज़ार", "2500"], ["साढ़े तीन सौ", "350"], ["सवा सौ", "125"], ["सवा दो लाख", "225000"], ["पौने दो सौ", "175"], ["आधा", "0.5"], ["5 लाख", "500000"], ["2.3 लाख", "230000"], ["१.५ लाख", "150000"], ["20 हज़ार करोड़", "200000000000"], ["पांच", "5"], ["पाँचों", "5"], ["हजार", "1000"], ["दो-तीन", "2,3"], ["पन्द्रह", "15"], ["पंद्रह", "15"], ["छः", "6"], ["निन्यानवे", "99"]];
  const mr: [string, string][] = [["तीनशे", "300"], ["एकोणीसशे ऐंशी", "1980"], ["सतराशे", "1700"], ["दीडशे", "150"], ["अडीच हजार", "2500"], ["साडेतीनशे", "350"], ["साडेतीन", "3.5"], ["साडे तीन", "3.5"], ["सव्वाशे", "125"], ["सव्वादोन लाख", "225000"], ["पावणेदोनशे", "175"], ["पाऊण", "0.75"], ["सातही", "7"], ["सातशेहून", "700"], ["पन्नासपेक्षा", "50"], ["पाच हजारांहून", "5000"], ["दोन कोटींचा", "20000000"], ["शंभर कोटी", "1000000000"], ["तिघांनी", "3"], ["चौघे", "4"], ["५ लाख", "500000"], ["चौऱ्याहत्तर", "74"]];
  for (const [l, all] of [["hi", hi], ["mr", mr]] as const) assert.deepEqual(all.filter(([w, n]) => values(w, l).join() !== n).map(([w, n]) => `${l} ${w} is ${n}, not ${values(w, l).join() || "nothing"}`), []);
});
test("one and two are mostly not amounts, as in English; the rest are, with their whole words", () => {
  assert.deepEqual(amounts("एक शहर में दो लोग", "hi"), []);
  assert.deepEqual(amounts("एका गावात दोन माणसं", "mr"), []);
  assert.deepEqual(amounts("तीन सौ साल पहले", "hi"), ["तीन सौ"]);
  assert.deepEqual(amounts("तीनशे वर्षांपूर्वी", "mr"), ["तीनशे"]);
  assert.deepEqual(amounts("हज़ारों साल, दर्जनों गाँव", "hi"), ["हज़ारों", "दर्जनों"]);
  assert.deepEqual(amounts("शेकडो वर्षं, लाखो लोक", "mr"), ["शेकडो", "लाखो"]);
  assert.deepEqual(amounts("२६ जनवरी", "hi"), ["२", "६"]);
});
test("words that only look like numbers are not", () => {
  for (const s of ["अरब सागर के किनारे", "सऊदी अरब", "चारों ओर पानी", "बचपन की बात", "हनुमान चालीसा", "सातारा नहीं", "तेरा घर"]) assert.deepEqual(amounts(s, "hi"), [], s);
  for (const s of ["शेतात पाणी", "शेती आणि शेतकरी", "तुमच्यासाठी", "सातारा आणि बारामती", "आठवडा", "आठवण", "चारा", "साठा", "सहाय्य", "चौघडा"]) assert.deepEqual(amounts(s, "mr"), [], s);
  assert.deepEqual(amounts("दो अरब लोग", "hi"), ["दो अरब"]);
});
test("Indian digits are digits, also beside each other and with Indian commas", () => {
  assert.deepEqual(values("१७०० में", "hi"), ["1700"]);
  assert.deepEqual(values("1,00,000 लोग", "hi"), ["100000"]);
  assert.deepEqual(values("१,००,००० लोक", "mr"), ["100000"]);
  assert.deepEqual(values("100,000 people"), ["100000"]);
  assert.equal(spans("२५०५ लोग", "२५०").length, 0);
  assert.equal(spans("२५० लोग", "२५०").length, 1);
});

// ---- the language itself ----
test("words in another language than the story says are refused, so nothing passes unread", () => {
  assert.deepEqual(languageProblems(["The sea rose at midnight."], undefined), []);
  assert.match(languageProblems(["तीन सौ साल पहले समुद्र उठा।"], undefined)[0], /language: "hi".*"mr"/);
  assert.match(languageProblems(["Teen sau saal pehle samudra utha."], "hi")[0], /Latin letters/);
  assert.deepEqual(languageProblems(["यह लहर जापान से आई थी, और किसी ने भूकंप महसूस नहीं किया।"], "hi"), []);
  assert.deepEqual(languageProblems(["ही लाट जपानहून आली होती, आणि कोणालाही भूकंप जाणवला नाही."], "mr"), []);
  assert.match(languageProblems(["यह लहर जापान से आई थी, और किसी ने भूकंप महसूस नहीं किया।"], "mr")[0], /reads as Hindi/);
  assert.match(languageProblems(["ही लाट जपानहून आली होती, आणि कोणालाही भूकंप जाणवला नाही."], "hi")[0], /reads as Marathi/);
  assert.deepEqual(languageProblems(["NASA का यान चाँद पर है।"], "hi"), []);
});
test("a letter written in its old one-piece form is refused, as it would match nothing", () => {
  assert.match(languageProblems(["ह\u095bार साल"], "hi")[0], /हज़ार/);
  assert.deepEqual(languageProblems(["ह\u091c\u093cार साल है"], "hi"), []);
});

// ---- a narrated video ----
const LINE = "समुद्र उस रात बहुत ऊपर उठा और गाँव के सब लोग पहाड़ की तरफ़ भागे।";
const story = (change: Partial<Story> = {}): Story => {
  const asks = ["पहला जवाब यहाँ मिलता है।", "दूसरा जवाब यहाँ मिलता है।", "तीसरा जवाब यहाँ मिलता है।", "चौथा जवाब यहाँ मिलता है।", "आख़िरी जवाब यहाँ मिलता है।"];
  return {
    slug: "x", title: "लहर", language: "hi", voice: { id: "v", name: "V" },
    lines: [{ caption: "यह लहर किसी ने नहीं देखी।" }, ...asks.map((caption) => ({ caption })), ...Array(13).fill({ caption: LINE })],
    questions: asks.map((answer, i) => ({ ask: `सवाल ${i}`, answer })), sources: [], ...change,
  };
};
const wrong = (change: Partial<Story> = {}) => checkScript(story(change)).problems;
test("a script in Hindi passes by its own speed, and its numbers need sources like any others", () => {
  assert.deepEqual(wrong(), []);
  const lines = [...story().lines, { caption: "तीन सौ साल पहले सब बदल गया।" }];
  assert.match(wrong({ lines }).join(), /line 20 gives a number without a source/);
  assert.deepEqual(wrong({ lines, sources: [{ claim: "c", url: "https://example.org", backs: ["तीन सौ साल पहले"] }] }), []);
});
test("the length is worked out at the speed of the language", () => {
  const secs = (language?: "hi" | "mr") => estimateVoice([{ caption: Array(60).fill("शब्द").join(" ") }], language).lines[0].to;
  assert.equal(Math.round(secs()), 27); // 135 words a minute
  assert.equal(Math.round(secs("hi")), 24); // 150
  assert.equal(Math.round(secs("mr")), 30); // 120
  assert.equal(checkScript(story()).seconds, Math.round((wordCount(spokenText(story().lines)) / 150) * 60));
});
test("a danda ends a sentence, and is not a word", () => {
  assert.equal(wordCount("सब बदल गया ।"), 3);
  const lines = [{ caption: "सब गया। अब" }, { caption: "सब गयाक अब" }];
  const rest = (i: number) => { const { alignment: a } = estimateVoice([lines[i]], "hi"), at = a.characters.lastIndexOf(" ") - 1; return a.character_end_times_seconds[at] - a.character_start_times_seconds[at]; };
  assert.ok(rest(0) > rest(1) * 4);
  assert.ok(cueTime(lines.slice(0, 1), estimateVoice(lines.slice(0, 1), "hi").alignment, [0], "अब") > 0);
});
test("a number drawn in digits is the one said in words", () => {
  const s = story({ lines: [{ caption: "सत्रह सौ में, पाँच लाख लोग थे।" }] });
  assert.deepEqual(onlyDrawn("1700", s), []);
  assert.deepEqual(onlyDrawn("१७००", s), []);
  assert.deepEqual(onlyDrawn("5,00,000 लोग", s), []);
  assert.deepEqual(onlyDrawn("5 लाख लोग", s), []);
  assert.deepEqual(onlyDrawn("6 लाख लोग", s), ["6 लाख"]);
  assert.deepEqual(onlyDrawn("तीन सौ गाँव", s), ["तीन सौ"]);
});

// ---- a carousel ----
const carousel = (change: (c: Carousel) => void = () => undefined): Carousel => {
  const c: Carousel = {
    slug: "x", title: "मलेशिया", type: "tips", language: "hi",
    slides: [
      { kind: "cover", alt: "एक घर की तस्वीर", words: { title: "मलेशिया जाने से पहले" } },
      { kind: "visa", alt: "एक दफ़्तर की तस्वीर", passport: "भारतीय पासपोर्ट", words: { rule: "अब वीज़ा पहले से लेना है।" } },
      ...["घर से निकलो", "नक्शा रखो", "पानी रखो"].map((t) => ({ kind: "tip" as const, alt: "एक तस्वीर", words: { t } })),
      { kind: "summary", alt: "एक तस्वीर", words: { t: "बस इतना ही है" } },
    ],
    caption: "सफ़र से पहले यह पढ़ लो। #मलेशिया", facts: [{ backs: ["वीज़ा पहले से लेना है"], url: "https://example.org", checked: "2026-12-20" }],
  };
  change(c);
  return c;
};
const found = (change?: (c: Carousel) => void) => checkCarousel(carousel(change), "2026-12-25").problems;
test("a Hindi carousel passes; its numbers, prices and visa rules need a source", () => {
  assert.deepEqual(found(), []);
  assert.match(found((c) => (c.slides[2].words.t = "बस तीस रुपये में")).join(), /"बस तीस रुपये में" has no source for every number/);
  assert.match(found((c) => (c.caption = "वीज़ा मुफ़्त है। घर चलो।")).join(), /"वीज़ा मुफ़्त है।" has no source for its visa rule/);
  assert.match(found((c) => { c.slides[2].words.t = "किराया तीस रुपये"; c.own = ["किराया तीस रुपये"]; }).join(), /own words .* need a source/);
  assert.match(found((c) => c.facts.push({ backs: ["घर"], url: "https://example.org", checked: "2026-12-20" })).join(), /backs "घर" alone/);
  assert.match(found((c) => delete c.language).join(), /language: "hi"/);
});
test("a Marathi one says visa, passport and money in its own words", () => {
  for (const said of ["व्हिसासाठी अर्ज करा", "पासपोर्टवर शिक्का हवा", "पारपत्र सोबत ठेवा"]) assert.match(found((c) => { c.language = "mr"; c.caption = `${said}. आणि मग निघा, हे नक्की आहे.`; }).join(), /has no source for its visa rule/, said);
  for (const own of ["भाडे तीस रुपये", "तीस रु. लागतात", "शुल्क तीस डॉलर"]) assert.match(found((c) => { c.language = "mr"; c.slides[2].words.t = own; c.own = [own]; }).join(), /own words .* need a source/, own);
});
test("electricity is not a visa, and percent, Europe, a tenant and Pondicherry are not prices", () => {
  const taken = (words: string[], as: (s: string) => boolean) => words.filter(as), visa = (s: string) => VISA.test(s);
  assert.deepEqual(taken(["वीजेचा वापर वाढला आहे", "वीजेच्या तारा", "वीजेवर चालणारी गाडी", "वीजांचा कडकडाट", "वीज गेली"], visa), []);
  const visas = ["वीज़ा लगता है", "वीजा लगता है", "वीजासाठी अर्ज", "ई-वीज़ा", "वीज़े महँगे हैं", "वीजे महँगे हैं", "दो वीज़ों के लिए", "वीजों की फ़ीस"];
  assert.deepEqual(taken(visas, visa), visas);
  assert.deepEqual(taken(["40 फीसदी जमीन", "40 फ़ीसदी ज़मीन", "40 फ़ीसद लोग", "40 फ़ी सदी लोग", "यूरोप में बारिश", "यूरोपीय शहर", "युरोपात पाऊस", "युरोपियन शहर", "पौंडिचेरी का किनारा", "किरायेदार घर में है", "किराएदार घर में है", "भाडेकरू घरात आहे"], goesStale), []);
  const prices = ["फ़ीस भरो", "फीस भरो", "फीसें बढ़ीं", "फ़ी भरा", "फीसाठी पैसे", "तीस यूरो", "तीस युरो", "युरोपेक्षा स्वस्त", "युरोपर्यंत खर्च", "तीस पौंड", "पौंडांत किंमत", "किराया बढ़ा", "किराये पर", "किराए पर", "भाडे वाढले", "भाड्याने घ्या"];
  assert.deepEqual(taken(prices, goesStale), prices);
  assert.deepEqual(found((c) => { c.language = "mr"; c.slides[2].words.t = "वीजेचा वापर वाढला आहे"; c.slides[1].words.rule = "आता व्हिसा आधी घ्यावा लागतो."; c.caption = "हे सगळं आधी वाचा."; c.facts[0].backs = ["व्हिसा आधी घ्यावा"]; }).filter((p) => /visa/.test(p)), []);
});
test("the day it was checked is said in the language of the slide", () => {
  const c = carousel();
  assert.equal(checkedLine(c, c.slides[1]), "जाँच: 20 दिसंबर 2026");
  assert.equal(checkedLine({ ...c, language: "mr" }, c.slides[1]), "तपासले: 20 डिसेंबर 2026");
  const drawn = (text: string) => ({ text, size: 40, boxes: [{ left: 100, top: 200, right: 400, bottom: 240 }] });
  assert.match(slideProblems(c, 3, { texts: [drawn("घर से निकलो")] }).join(), /letters were not looked at/);
  assert.match(slideProblems(c, 3, { letters: [], texts: [drawn("घर से निकलो"), { ...drawn("तीन सौ किलोमीटर"), boxes: [{ left: 100, top: 500, right: 400, bottom: 540 }] }] }).join(), /"तीन सौ किलोमीटर" shows a number that is not in carousel\.ts/);
});
test("a title like Day 3 is not a claim, in Hindi or Marathi either", () => {
  for (const [language, title] of [["hi", "दिन 3"], ["mr", "दिवस ३"]] as const) assert.doesNotMatch(found((c) => { c.language = language; c.slides[2].words.t = title; }).join(), /source for every number/);
});

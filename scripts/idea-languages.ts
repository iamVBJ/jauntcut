// The languages ideas are looked for in, and what is asked in Hindi and Marathi. English stays with its kinds,
// in knowledge-rules.ts, and its countries, in country-rules.ts. No network here.
import { type Language, NAMES, WORD } from "../src/language";

export type Spoken = "en" | Language;
const SPOKEN: readonly Spoken[] = ["en", "hi", "mr"];
export const isSpoken = (l: unknown): l is Spoken => SPOKEN.includes(l as Spoken);
export const languagesOf = (c: { languages?: Spoken[] }): Spoken[] => c.languages ?? ["en"];

const CALLED: Record<Spoken, string[]> = { en: ["english", "en"], hi: ["hindi", "hi", "हिन्दी", "हिंदी"], mr: ["marathi", "mr", "मराठी"] };
export const languagesIn = (list: string): Spoken[] => {
  const said = list.split(",").map((s) => s.trim()).filter(Boolean), which = (s: string) => SPOKEN.find((l) => CALLED[l].includes(s.normalize("NFC").toLowerCase()));
  const wrong = said.filter((s) => !which(s));
  if (wrong.length) throw new Error(`not a language ideas can be found in: ${wrong.map((w) => `"${w}"`).join(", ")}. There are: ${SPOKEN.map((l) => NAMES[l]).join(", ")}`);
  if (!said.length) throw new Error("Choose at least one language");
  return [...new Set(said.map((s) => which(s)!))];
};

// What people type into Google. Each of these was tried, and Google finishes it; "how does a missile" in Marathi, for one, it does not.
export const STARTS_IN: Record<Language, Record<"whatif" | "how" | "fact" | "farming" | "defence", string[]>> = {
  hi: {
    whatif: ["क्या होगा अगर", "अगर सूरज", "अगर चांद न हो", "यदि पृथ्वी", "अगर इंसान", "अगर धरती", "अगर बिजली न हो"],
    how: ["कैसे काम करता है", "क्यों होता है", "बिजली कैसे", "बारिश कैसे", "इंद्रधनुष कैसे", "भूकंप क्यों", "समुद्र का पानी", "हवाई जहाज कैसे"],
    fact: ["दुनिया का सबसे बड़ा", "दुनिया का सबसे पुराना", "भारत का सबसे बड़ा", "क्या यह सच है कि", "कितना बड़ा है", "किसने की खोज"],
    farming: ["किसान क्यों", "खेती कैसे", "धान की खेती कैसे", "केसर की खेती", "जैविक खेती कैसे"],
    defence: ["पनडुब्बी कैसे", "मिसाइल कैसे", "लड़ाकू विमान कैसे", "रडार कैसे", "टैंक कैसे", "भारत की सबसे तेज मिसाइल"],
  },
  mr: {
    whatif: ["जर पृथ्वी", "जर सूर्य", "सूर्य नसता तर", "पाणी नसते तर", "झाडे नसती तर"],
    how: ["कसे काम करते", "कसा तयार होतो", "वीज कशी", "विमान कसे", "पाऊस कसा", "इंद्रधनुष्य कसे", "भूकंप कसा", "समुद्राचे पाणी", "आकाश निळे का"],
    fact: ["जगातील सर्वात मोठा", "जगातील सर्वात जुने", "भारतातील सर्वात मोठे", "शोध कोणी लावला", "चंद्रावर"],
    farming: ["शेती कशी", "सेंद्रिय शेती कशी", "केशर शेती", "ठिबक सिंचन", "आंबा लागवड"],
    defence: ["लढाऊ विमान", "क्षेपणास्त्र म्हणजे", "पाणबुडी म्हणजे", "ब्रह्मोस", "भारतीय नौदल"],
  },
};
export const NEWS_IN: Record<Language, Record<"farming" | "defence", string>> = {
  hi: { farming: "किसान OR खेती OR फसल", defence: "सेना OR नौसेना OR वायुसेना OR मिसाइल" },
  mr: { farming: "शेतकरी OR शेती OR पिके", defence: 'लष्कर OR नौदल OR "हवाई दल" OR क्षेपणास्त्र' },
};

// Where people say another name than the standard list does.
const SAID: Record<Language, Record<string, string>> = {
  hi: { GB: "ब्रिटेन", US: "अमेरिका", AE: "यूएई", GE: "जॉर्जिया देश" },
  mr: { GB: "ब्रिटन", US: "अमेरिका", AE: "यूएई", GE: "जॉर्जिया देश" },
};
const standard = { hi: new Intl.DisplayNames(["hi"], { type: "region" }), mr: new Intl.DisplayNames(["mr"], { type: "region" }) };
export const countryIn = (code: string, l: Language) => (SAID[l][code] ?? standard[l].of(code) ?? code).normalize("NFC");

// For travel: `to` is one chosen country, `home` when it is the viewer's own.
export const TRIPS_IN: Record<Language, { anywhere: string[]; about: (to: string, home: boolean) => string[]; news: string[]; newsAbout: (to: string, home: boolean) => string[] }> = {
  hi: {
    anywhere: ["बिना वीजा के", "घूमने के लिए सबसे अच्छा देश", "सस्ती विदेश यात्रा", "विदेश जाने के लिए"],
    about: (to, home) => [...(home ? [] : [`${to} का वीजा`]), `${to} घूमने का`, `${to} में घूमने`],
    news: ["वीजा नियम", "नई सीधी उड़ान"],
    newsAbout: (to, home) => [...(home ? [] : [`${to} वीजा`]), `${to} पर्यटन`],
  },
  mr: {
    anywhere: ["व्हिसा म्हणजे", "पासपोर्ट कसा", "पर्यटन स्थळे", "महाराष्ट्रातील पर्यटन"],
    about: (to, home) => [...(home ? [] : [`${to} व्हिसा`]), `${to} पर्यटन`],
    news: ["व्हिसा नियम", "थेट विमानसेवा"],
    newsAbout: (to, home) => [...(home ? [] : [`${to} व्हिसा`]), `${to} पर्यटन`],
  },
};

// ---- where it is asked ----
// Google News has one edition in each of the two, India's.
export const editionsFor = (countries: string[], l: Spoken) => (l === "en" ? countries : ["IN"]);
const edition = (country: string, l: Spoken) => ({ hl: l === "en" ? `en-${country}` : l, gl: country, ceid: `${country}:${l}` });
export const suggestUrl = (start: string, country: string, l: Spoken) => `https://suggestqueries.google.com/complete/search?${new URLSearchParams({ client: "firefox", hl: l, gl: country.toLowerCase(), q: start })}`;
export const newsUrl = (about: string, country: string, l: Spoken, days: number) => `https://news.google.com/rss/search?${new URLSearchParams({ q: `${about} when:${days}d`, ...edition(country, l) })}`;
export const headlinesUrl = (topic: string, country: string, l: Spoken) => `https://news.google.com/rss/headlines/section/topic/${topic}?${new URLSearchParams(edition(country, l))}`;
export const inLanguage = (l: Spoken) => (l === "en" ? "" : ` in ${NAMES[l] ?? l}`); // English goes without saying

// ---- an idea in one of them ----
const IFS: Record<Language, string[]> = { hi: ["अगर", "यदि"], mr: ["जर", "तर"] };
export const ifWords = (l: Language | undefined) => (l ? IFS[l].join(" or ") : "if");
export const asksIf = (hook: string, l: Language | undefined) => (l ? (hook.match(WORD) ?? []).some((w) => IFS[l].includes(w)) : /\bif\b/i.test(hook));
// Added to a what if, whose answer has to keep the two apart.
export const KNOWN_OR_GUESS: Record<Spoken, string> = { en: "What is known, and what is only a guess?", hi: "क्या पता है, और क्या सिर्फ़ अंदाज़ा है?", mr: "काय माहीत आहे, आणि काय फक्त अंदाज आहे?" };

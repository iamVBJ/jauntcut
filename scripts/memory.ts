// What Jauntcut remembers: ideas, what was posted where, pages read, preferences, choices, approvals,
// jobs and results. One file, jauntcut.db, never in git. How far a post is comes from its own files and
// is not in here. More than one program may have it open.
import { execFileSync } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { uptime } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { USUAL } from "./country-rules";
import { ENDED, FIRST_VOICES } from "./first-voices";
import type { Idea } from "./idea-rules";
import type { Reading } from "./result-rules";
import { type AnyStyle, isDeck, type Kept, type Origin, type Row as SeriesRow, styleProblems, withoutLength } from "./styles";
import { FIRST } from "./styles-first";
import { type Answer, type Counted, countPattern, FIRST_NINE, type Notes, type Pattern, REWORDED, type Said, type Shelf, type Studied } from "./study-rules";
import { readJson } from "./topic-files";
import { type Approvable, type Choices, type IdeaFrom, type IdeaState, type JobRecord, type JobState, type KeptIdea, type Edit, type NoSource, type Outcome, type PageRead, type Post, type Posted, Refused, type Session } from "./wizard/types";

export const DB = "jauntcut.db";
const VERSION = 5;
const TABLES = `
create table ideas (id integer primary key, idea text not null, list text not null, origin text not null, state text not null);
create table posts (slug text primary key, idea integer references ideas(id), look text, started text not null);
create table posted (post text not null, place text not null, day text not null, primary key (post, place));
create table pages (url text not null, day text not null, claim text not null, primary key (url, claim));
create table preferences (id integer primary key, text text not null unique);
create table choices (name text primary key, value text not null);
create table approvals (slug text not null, step text not null, print text not null, at text not null, primary key (slug, step));
create table nosource (slug text not null, text text not null, why text not null, agreed integer not null, primary key (slug, text));
create table jobs (id integer primary key, kind text not null, what text not null, slug text, state text not null, said text not null, why text, until text, input text not null, result text, settled integer not null, session text, pid integer, began text not null, ended text);
create table results (id integer primary key, reading text not null);
create table heavy (one integer primary key check (one = 1), pid integer not null, what text not null, since text not null);
create table moved (what text primary key, at text not null);
create table opened (job integer not null references jobs(id), url text not null, day text not null, primary key (job, url));
create table handed (list text primary key, print text not null, ideas text not null);
`;
// Since 2: which programs were started for what, as they go on when the one that started them is killed, and
// which post a connected app's command works on. `held`: since when the number beside it is the owner's.
const SECOND = `
alter table jobs add column held text;
create table children (pid integer primary key, since text not null, owner integer not null, held text not null, job integer references jobs(id), what text not null, heavy integer not null, paid integer not null);
create table users (pid integer primary key, since text not null, slug text not null, what text not null);
`;
// Since 3: your own styles, which of all are hidden, and the series. Of a built-in one only `hidden` is here.
const THIRD = `
create table styles (id text primary key, style text, origin text, hidden integer not null default 0);
create table series (id integer primary key, name text not null, style text not null, next integer not null);
`;
// Since 4: the carousels a person studied, the patterns over them, and what was said of each for each. A pattern a post
// has no answer for is one that can't be told of it.
const FOURTH = `
create table studied (id integer primary key autoincrement, link text not null unique, account text not null, shelf text not null, day text not null, slides integer not null, whole integer not null, times real, notes text not null);
create table patterns (id text primary key, shelf text not null, says text not null, off integer not null default 0, whole integer not null default 0, first text);
create table answers (post integer not null references studied(id) on delete cascade, pattern text not null references patterns(id) on delete cascade, said text not null, slide integer, primary key (post, pattern));
`;
// Since 5: what became of what a job handed in, which lines a person typed themself or put back, and the conversations
// that are kept for a post. `outcome`: see Outcome in wizard/types.ts. `rules` and `tools`: what the conversation was begun with,
// letter for letter. `seen`: the print of each line it last saw. `warm`: until when going on with it is cheap.
const FIFTH = `
alter table jobs add column outcome text;
create table edits (id integer primary key, slug text not null, n integer not null, print text not null, how text not null, at text not null);
create table sessions (id text primary key, slug text not null, sort text not null, rules text not null, tools text not null, effort text, home integer not null, model text, size integer, warm text, job integer, seen text not null, shown text, failed integer not null, began text not null, ended text, why text);
`;
const FROM = [TABLES, SECOND, THIRD, FOURTH, FIFTH]; // what each version added
const named = (l: keyof typeof FIRST_VOICES) => ({ id: FIRST_VOICES[l].id, name: FIRST_VOICES[l].name });
const LIMIT = "limit"; // stands with the choices, but is none: whoever saves those must not bring back one that is over
export const FIRST_CHOICES: Choices = { ideas: USUAL, language: "en", look: "drawn", narrators: { en: named("en"), hi: named("hi"), mr: named("mr") } };

// Node's own SQLite. 22.16 is the first with all that is used here; it came to 24 after 23, which never got it.
export const nodeIsEnough = (version: string) => {
  const [major, minor] = version.split(".").map(Number);
  return major >= 24 || (major === 22 && minor >= 16);
};
let kept: typeof import("node:sqlite") | undefined;
const sqlite = () => {
  if (kept) return kept;
  if (!nodeIsEnough(process.versions.node)) throw new Error(`Jauntcut needs Node 22.16 or newer (but not 23) to remember your ideas, and this is ${process.versions.node}. Get a newer one from https://nodejs.org, then try again`);
  // Node 22 says that this part of it is experimental each time a command starts, which tells nobody anything.
  const warn = process.emitWarning;
  process.emitWarning = ((w: string | Error, ...rest: []) => (/SQLite/.test(String(w)) ? undefined : warn.call(process, w, ...rest))) as typeof warn;
  try {
    return (kept = process.getBuiltinModule("node:sqlite"));
  } finally {
    process.emitWarning = warn;
  }
};
export const openFile = (file: string, readOnly = false): DatabaseSync => new (sqlite().DatabaseSync)(file, { readOnly });

// SQLite waits for another program by itself, but not where a new file is switched to the way of writing that
// lets several in: there two that open it at the same moment would get "database is locked" at once.
const WAIT = 5000, BUSY = 5; // ms, and SQLite's number for it
const inTurn = (what: () => void) => {
  for (const until = Date.now() + WAIT; ; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 + Math.random() * 20)) try {
    return what();
  } catch (e) {
    if (((e as { errcode?: number }).errcode ?? 0) % 256 !== BUSY || Date.now() > until) throw e;
  }
};

export const sameWords = (a: string, b: string) => { const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim(); return plain(a) === plain(b); };
const OLDER = `What Jauntcut remembers is from an older version. Start the app once with npm run app, which brings it up to date`;
const WORKING = `Jauntcut is still working in another window. Wait until it is done and close that window, then start this one again`;
type Row = Record<string, string | number | null>;
// In UTC, as the hour when summer time ends comes twice, and the time ps says doesn't tell which one it was.
const PS = { ...process.env, LC_ALL: "C", TZ: "UTC" };
// Whether the program that wrote this is still there. Numbers are used again after a restart, so one that
// began later than what was written is another program.
const alive = (pid: number, since: string) => {
  if (pid <= 0) return false; // given up by its owner
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EPERM") return false;
  }
  try {
    const began = Date.parse(`${execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", env: PS }).trim()} UTC`);
    return Number.isNaN(began) || began <= Date.parse(since);
  } catch {
    return false; // it ended in between
  }
};
// A program started for a job, or by a connected app (then without a job). Each leads a group of its own, so
// what it started counts too. left: whoever started it is gone. paid: it is charged for, so it is never ended
// for nothing.
export type Child = { pid: number; since: string; job?: number; what: string; heavy: boolean; paid: boolean; left: boolean };
const running = () => execFileSync("ps", ["-axo", "pid=,pgid=,stat=,lstart="], { encoding: "utf8", env: PS }).trim().split("\n").map((l) => l.trim().split(/\s+/))
  .filter(([, , stat]) => !stat.startsWith("Z")).map(([pid, group, , ...began]) => ({ pid: Number(pid), group: Number(group), began: Date.parse(`${began.join(" ")} UTC`) }));
const goesOn = ({ pid, since }: { pid: number; since: string }, all: ReturnType<typeof running>) => {
  const first = all.find((p) => p.pid === pid);
  if (first) return Number.isNaN(first.began) || first.began <= Date.parse(since);
  return all.some((p) => p.group === pid) && Date.parse(since) >= Date.now() - uptime() * 1000; // since the Mac was started: a group's number is not given out again while it is there
};
const OF_A_POST = ["posts", "approvals", "nosource", "edits", "sessions"]; // the tables that know a post by its folder, beside jobs
const asSession = (r: Row): Session => ({ ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? undefined])), seen: JSON.parse(r.seen as string) }) as Session;
const asJob = (r: Row): JobRecord => ({
  id: r.id as number, kind: r.kind as string, what: r.what as string, slug: (r.slug as string) ?? undefined, state: r.state as JobState, said: JSON.parse(r.said as string), why: (r.why as string) ?? undefined, until: (r.until as string) ?? undefined,
  input: JSON.parse(r.input as string), result: r.result === null ? undefined : JSON.parse(r.result as string), settled: !!r.settled, session: (r.session as string) ?? undefined, pid: (r.pid as number) ?? undefined, began: r.began as string, ended: (r.ended as string) ?? undefined,
  ...(r.outcome === null ? {} : { outcome: r.outcome as Outcome }),
});

export class Memory {
  readonly db: DatabaseSync;
  private wipe = false; // something was deleted for good, and still stands in the file next to the database
  // upgrade: whether this program may bring a file of an older version up to date. Only the app's own start does.
  constructor(readonly root: string, { upgrade = false }: { upgrade?: boolean } = {}) {
    mkdirSync(root, { recursive: true });
    this.db = openFile(join(root, DB));
    try {
      this.db.exec(`pragma busy_timeout = ${WAIT}; pragma foreign_keys = on; pragma secure_delete = on;`); // what is deleted is overwritten, not only let go
      inTurn(() => this.db.exec("pragma journal_mode = wal"));
      const had = this.version();
      if (had > 0 && had < VERSION && !upgrade) throw new Refused(OLDER);
      const copied = had > 0 && had < VERSION ? this.copyOf(had) : undefined;
      this.together(() => {
        const v = this.version();
        if (v > VERSION) throw new Error(`${DB} was made by a newer Jauntcut: update this one`);
        if (v < VERSION) {
          if (v > 0 && copied !== this.changes()) throw new Refused(WORKING); // somebody wrote after the copy was made, or brought it here
          this.db.exec(`${FROM.slice(v).join("")}pragma user_version = ${VERSION};`);
          if (v < 4) for (const p of FIRST_NINE) this.addPattern(p);
        }
        for (const [id, was] of REWORDED) this.do("update patterns set says = ? where id = ? and says = ?", FIRST_NINE.find((p) => p.id === id)!.says, id, was);
      });
    } catch (e) {
      this.db.close();
      throw /not a database|malformed/.test((e as Error).message) ? new Error(`${DB} can't be read, it is damaged. Put one from a backup in its place, or move it away to start with an empty one`) : e;
    }
  }
  close() {
    this.db.close();
  }
  private version = () => (this.db.prepare("pragma user_version").get() as { user_version: number }).user_version;
  private changes = () => (this.db.prepare("pragma data_version").get() as { data_version: number }).data_version; // another number once another program has written
  // All of it as it is, beside it and under a name that says which version it is. One that is there already stays.
  // Gives back what was the state then. Refused while something works, as that may have been started by an older Jauntcut.
  private copyOf = (v: number): number => {
    const busy = v >= 2 && (this.jobs({ states: ["waiting", "going"] }).some((j) => this.ownerLives(j.id)) || this.children().length > 0 || this.all("select pid, since from users").some((u) => alive(u.pid as number, u.since as string)));
    if (busy) throw new Refused(WORKING);
    const at = this.changes();
    let n = 1, file = join(this.root, `${DB}.version-${v}`);
    while (existsSync(file)) file = join(this.root, `${DB}.version-${v}-${++n}`);
    // It gets its name once it is whole, so that one with that name can always be put back.
    const part = `${file}.part-${process.pid}`;
    try {
      rmSync(part, { force: true });
      this.do("vacuum into ?", part);
      renameSync(part, file);
    } catch (e) {
      rmSync(part, { force: true });
      throw new Refused(`What Jauntcut remembers could not be copied first, so nothing was changed. Make room on this Mac and start again (${(e as Error).message})`);
    }
    return at;
  };
  // All of it or nothing, with nobody else writing meanwhile. Inside another one it is part of that.
  together<T>(what: () => T): T {
    if (this.db.isTransaction) return what();
    this.db.exec("begin immediate");
    try {
      const got = what();
      this.db.exec("commit");
      // If another program reads just then it is tried again at the next change.
      if (this.wipe) this.wipe = (this.db.prepare("pragma wal_checkpoint(truncate)").get() as { busy: number }).busy !== 0;
      return got;
    } catch (e) {
      if (this.db.isTransaction) this.db.exec("rollback"); // a full disk has undone it already
      throw e;
    }
  }
  private all = (sql: string, ...with_: (string | number | null)[]) => this.db.prepare(sql).all(...with_) as Row[];
  private one = (sql: string, ...with_: (string | number | null)[]) => this.db.prepare(sql).get(...with_) as Row | undefined;
  private do = (sql: string, ...with_: (string | number | null)[]) => this.db.prepare(sql).run(...with_);

  // ---- ideas ----
  private asIdea = (r: Row): KeptIdea => ({ id: r.id as number, idea: JSON.parse(r.idea as string) as Idea, list: r.list as string, from: r.origin as IdeaFrom, state: r.state as IdeaState, posts: this.all("select slug from posts where idea = ? order by started, slug", r.id).map((p) => p.slug as string) });
  ideas = (): KeptIdea[] => this.all("select * from ideas order by id").map(this.asIdea);
  idea = (id: number): KeptIdea | undefined => {
    const r = this.one("select * from ideas where id = ?", id);
    return r && this.asIdea(r);
  };
  addIdeas = (ideas: Idea[], { list, from, state = "suggested" }: { list: string; from: IdeaFrom; state?: IdeaState }): number[] =>
    this.together(() => ideas.map((i) => Number(this.do("insert into ideas (idea, list, origin, state) values (?, ?, ?, ?)", JSON.stringify(i), list, from, state).lastInsertRowid)));
  // Another version of the same idea, which may put it in a newer list.
  changeIdea = (id: number, idea: Idea, list: string) => void this.do("update ideas set idea = ?, list = ?, origin = 'list' where id = ?", JSON.stringify(idea), list, id);
  dropIdea = (id: number) => void this.do("delete from ideas where id = ?", id); // refused while a post is made from it
  setIdea = (id: number, state: IdeaState) => void this.do("update ideas set state = ? where id = ?", state, id);

  // ---- posts ----
  post = (slug: string): Post | undefined => {
    const r = this.one("select * from posts where slug = ?", slug);
    return r && { slug, idea: (r.idea as number) ?? undefined, look: (r.look as Post["look"]) ?? undefined, started: r.started as string };
  };
  keepPost = (p: Post) => this.together(() => {
    this.do("insert into posts (slug, idea, look, started) values (?, ?, ?, ?) on conflict (slug) do update set idea = excluded.idea, look = excluded.look", p.slug, p.idea ?? null, p.look ?? null, p.started);
    if (p.idea !== undefined) this.setIdea(p.idea, "made");
  });
  // A folder that got another name. What is there under the new one is of a folder that is gone, but for
  // when it was posted and how it did: those of two posts could not be told apart again, so that is refused.
  renamePost = (from: string, to: string) => this.together(() => {
    if (from === to) return;
    if (this.one("select 1 as x from posted where post = ?1 union select 1 from results where json_extract(reading, '$.post') = ?1", to)) throw new Error(`there are already results or posting days of a post called ${to}`);
    for (const t of OF_A_POST) this.do(`delete from ${t} where slug = ?`, to);
    // A job that goes on later runs its commands, and those name the post as well.
    for (const j of this.jobs({ slug: from })) if (Array.isArray(j.input.steps)) this.do("update jobs set input = ? where id = ?", JSON.stringify({ ...j.input, steps: (j.input.steps as unknown[]).map((s) => (Array.isArray(s) && s[1] === from ? [s[0], to, ...s.slice(2)] : s)) }), j.id);
    for (const t of [...OF_A_POST, "jobs"]) this.do(`update ${t} set slug = ? where slug = ?`, to, from);
    this.do("update posted set post = ? where post = ?", to, from);
    this.do("update results set reading = json_set(reading, '$.post', ?) where json_extract(reading, '$.post') = ?", to, from);
    this.setPostName(to, this.named(from));
    this.setPostName(from);
  });
  // What the person calls a post, and says about it. None: it has the title in its files.
  named = (slug: string): { name: string; says: string } | undefined => { const all = this.choices().postNames ?? {}; return Object.hasOwn(all, slug) ? all[slug] : undefined; };
  private setPostName = (slug: string, to?: { name: string; says: string }) => {
    const { [slug]: was, ...others } = this.choices().postNames ?? {};
    if (was || to) this.choose({ postNames: { ...others, ...(to ? { [slug]: to } : {}) } });
  };
  namePost = (slug: string, to: { name: string; says: string }) => this.together(() => this.setPostName(slug, to));
  // A post that is deleted. Its jobs stay as empty lines, so that no later one gets the number of one a page has seen. What was posted is not
  // suggested again: the idea of any other goes back to the list, unless something else was made from it.
  forgetPost = (slug: string) => this.together(() => {
    const idea = this.post(slug)?.idea, out = this.posted().some((p) => p.post === slug);
    for (const j of this.jobs({ slug })) {
      this.emptyJob(j.id);
      this.do("update jobs set slug = null, what = 'A post that was deleted' where id = ?", j.id);
    }
    for (const t of OF_A_POST) this.do(`delete from ${t} where slug = ?`, slug);
    this.setPostName(slug);
    this.do("delete from posted where post = ?", slug);
    this.do("delete from results where json_extract(reading, '$.post') = ?", slug);
    if (idea !== undefined && !out && !this.idea(idea)?.posts.length) this.setIdea(idea, "suggested");
    this.wipe = true;
  });
  // Whether anything is remembered under that name.
  knows = (slug: string): boolean => [...OF_A_POST, "jobs"].some((t) => this.one(`select 1 as x from ${t} where slug = ?`, slug))
    || !!this.one("select 1 as x from posted where post = ?1 union select 1 from results where json_extract(reading, '$.post') = ?1", slug);
  posted = (): Posted[] => this.all("select post, place, day from posted order by day, post").map((r) => ({ post: r.post as string, where: r.place as string, day: r.day as string }));
  addPosted = (p: Posted) => void this.do("insert into posted (post, place, day) values (?, ?, ?) on conflict (post, place) do update set day = excluded.day", p.post, p.where, p.day);
  dropPosted = (post: string, where: string) => void this.do("delete from posted where post = ? and place = ?", post, where);

  // ---- pages read ----
  pagesRead = (url?: string): PageRead[] => this.all(`select * from pages ${url ? "where url = ? " : ""}order by day desc, rowid desc`, ...(url ? [url] : [])).map((r) => ({ url: r.url as string, day: r.day as string, claim: r.claim as string }));
  // What was handed in last stands last, also if it was there before.
  addPages = (pages: PageRead[]) => this.together(() => pages.forEach((p) => this.do("insert or replace into pages (url, day, claim) values (?, max(?, coalesce((select day from pages where url = ? and claim = ?), '')), ?)", p.url, p.day, p.url, p.claim, p.claim)));

  // ---- preferences and choices ----
  preferences = (): { id: number; text: string }[] => this.all("select * from preferences order by id").map((r) => ({ id: r.id as number, text: r.text as string }));
  addPreference = (text: string) => void (text.trim() && this.do("insert into preferences (text) values (?) on conflict do nothing", text.trim()));
  // Changed into one that is there already, the two are one.
  changePreference = (id: number, text: string) => this.together(() => {
    if (!text.trim()) return;
    if (this.one("select id from preferences where text = ? and id <> ?", text.trim(), id)) return this.dropPreference(id);
    this.do("update preferences set text = ? where id = ?", text.trim(), id);
  });
  dropPreference = (id: number) => void this.do("delete from preferences where id = ?", id);
  choices = (): Choices => {
    const kept = Object.fromEntries(this.all("select * from choices where name <> ?", LIMIT).map((r) => [r.name, JSON.parse(r.value as string)]));
    const own = Object.fromEntries(Object.entries((kept.narrators ?? {}) as Choices["narrators"]).filter(([, n]) => n.id !== ENDED));
    return { ...FIRST_CHOICES, ...kept, narrators: { ...FIRST_CHOICES.narrators, ...own } }; // a language without a voice of your own has the first one
  };
  choose = (some: Partial<Omit<Choices, "narrators">> & { narrators?: Partial<Choices["narrators"]> }) => this.together(() => Object.entries(some).forEach(([name, v]) => (v === undefined ? this.do("delete from choices where name = ?", name) : this.do("insert into choices (name, value) values (?, ?) on conflict (name) do update set value = excluded.value", name, JSON.stringify(v)))));

  // ---- styles ----
  // Those that come with the tool first, then your own by name.
  styles = (): Kept[] => {
    const rows = this.all("select * from styles"), hidden = new Set(rows.filter((r) => r.hidden).map((r) => r.id));
    const mine = rows.filter((r) => r.style !== null).map((r): Kept => ({ id: r.id as string, style: withoutLength(JSON.parse(r.style as string) as AnyStyle), own: true, hidden: !!r.hidden, ...(r.origin === null ? {} : { from: JSON.parse(r.origin as string) as Origin }) }));
    const names = this.choices().styleNames ?? {};
    return [...FIRST.map(({ id, style }): Kept => ({ id, style: { ...style, ...names[id] }, own: false, hidden: hidden.has(id) })), ...mine.sort((a, b) => a.style.name.localeCompare(b.style.name))];
  };
  style = (id: string): Kept | undefined => this.styles().find((s) => s.id === id);
  private theStyle = (id: string, toChange = false): Kept => {
    const s = this.style(id);
    if (!s) throw new Refused("This style was deleted. Reload the page");
    if (toChange && !s.own) throw new Refused(`${s.style.name} is a built-in style and can’t be edited. Make a copy and edit that`);
    return s;
  };
  private canBeKept = (style: AnyStyle, not?: string) => {
    const wrong = styleProblems(style), like = this.styles().find((s) => s.id !== not && s.style.name.toLowerCase() === style.name?.trim().toLowerCase());
    if (like) wrong.push(`There is already a style called ${like.style.name}`);
    if (wrong.length) throw new Refused(wrong.join(". "));
  };
  addStyle = (style: AnyStyle, from?: Origin): string => this.together(() => {
    this.canBeKept(style);
    const id = `own-${randomBytes(5).toString("hex")}`; // never one that was used before: posts and series go by it
    this.do("insert into styles (id, style, origin) values (?, ?, ?)", id, JSON.stringify(style), from ? JSON.stringify(from) : null);
    return id;
  });
  changeStyle = (id: string, style: AnyStyle) => this.together(() => {
    if (isDeck(this.theStyle(id, true).style) !== isDeck(style)) throw new Refused("A video style can’t become a carousel style, or the other way round");
    this.canBeKept(style, id);
    this.do("update styles set style = ? where id = ?", JSON.stringify(style), id);
  });
  // Its name and the sentence under it, which a built-in one may get too: those are kept beside it.
  nameStyle = (id: string, { name, says }: { name: string; says: string }) => this.together(() => {
    const k = this.theStyle(id), style = { ...k.style, name, says };
    this.canBeKept(style, id);
    if (k.own) this.do("update styles set style = ? where id = ?", JSON.stringify(style), id);
    else this.choose({ styleNames: { ...this.choices().styleNames, [id]: { name, says } } });
  });
  hideStyle = (id: string, hidden: boolean) => this.together(() => {
    this.theStyle(id);
    this.do("insert into styles (id, hidden) values (?, ?) on conflict (id) do update set hidden = excluded.hidden", id, Number(hidden));
  });
  deleteStyle = (id: string) => this.together(() => {
    this.theStyle(id, true);
    this.do("delete from styles where id = ?", id);
  });

  // ---- series ----
  series = (): SeriesRow[] => this.all("select * from series order by name").map((r) => ({ id: r.id as number, name: r.name as string, style: r.style as string, next: r.next as number }));
  private theSeries = (id: number): SeriesRow => {
    const s = this.series().find((x) => x.id === id);
    if (!s) throw new Refused("This series was deleted. Reload the page");
    return s;
  };
  addSeries = ({ name, style }: { name: string; style: string }): number => this.together(() => {
    if (!name.trim() || name.trim().length > 40) throw new Refused("Use a name of 1 to 40 characters");
    if (isDeck(this.theStyle(style).style)) throw new Refused("A series is made of videos, and this style is for carousels");
    if (this.series().some((s) => s.name.toLowerCase() === name.trim().toLowerCase())) throw new Refused(`There is already a series called ${name.trim()}`);
    const id = randomInt(1, 2 ** 47); // never one that was used before: directions made for a series that is gone go by it
    this.do("insert into series (id, name, style, next) values (?, ?, ?, 1)", id, name.trim(), style);
    return id;
  });
  // The number of a post that is started now. Nobody else gets the same one.
  takeNumber = (id: number): number => this.together(() => {
    const { next } = this.theSeries(id);
    this.do("update series set next = ? where id = ?", next + 1, id);
    return next;
  });
  // Its last number, of a post that left the series before it had words. One in between stays out: others came after it.
  giveBack = ({ name, number }: { name: string; number: number }) => void this.do("update series set next = ? where name = ? and next = ?", number, name, number + 1);
  nextNumber = (id: number, next: number) => this.together(() => {
    this.theSeries(id);
    if (!Number.isInteger(next) || next < 1) throw new Refused("Enter a whole number from 1");
    this.do("update series set next = ? where id = ?", next, id);
  });
  deleteSeries = (id: number) => this.together(() => {
    this.theSeries(id);
    this.do("delete from series where id = ?", id);
  });

  // ---- studied carousels ----
  private addPattern = (p: Pattern) => void this.do("insert into patterns (id, shelf, says, off, whole, first) values (?, ?, ?, ?, ?, ?)", p.id, p.shelf, p.says, Number(p.off), Number(!!p.whole), p.first ? JSON.stringify(p.first) : null);
  private asStudied = (r: Row): Studied => ({ id: r.id as number, link: r.link as string, account: r.account as string, shelf: r.shelf as Shelf, day: r.day as string, slides: r.slides as number, whole: !!r.whole, ...(r.times === null ? {} : { times: r.times as number }), notes: JSON.parse(r.notes as string) as Notes });
  studied = (shelf?: Shelf): Studied[] => this.all("select * from studied where ?1 is null or shelf = ?1 order by id desc", shelf ?? null).map(this.asStudied);
  answersOf = (post: number): Record<string, Answer> => Object.fromEntries(this.all("select pattern, said, slide from answers where post = ?", post).map((r) => [r.pattern, { said: r.said as Said, ...(r.slide === null ? {} : { slide: r.slide as number }) }]));
  // Counted anew each time, so nothing can stand there that the posts don't show. The rules first.
  patterns = (shelf?: Shelf): (Pattern & Counted)[] => {
    const posts = new Map(this.studied(shelf).map((p) => [p.id, p])), said = this.all("select post, pattern, said from answers");
    return this.all("select * from patterns where ?1 is null or shelf = ?1 order by rowid", shelf ?? null).map((r) => {
      const p: Pattern = { id: r.id as string, shelf: r.shelf as Shelf, says: r.says as string, off: !!r.off, ...(r.whole ? { whole: true } : {}), ...(r.first === null ? {} : { first: JSON.parse(r.first as string) as Pattern["first"] }) };
      return { ...p, ...countPattern(p, said.flatMap((a) => { const post = a.pattern === p.id ? posts.get(a.post as number) : undefined; return post ? [{ post, said: a.said as Said }] : []; })) };
    }).sort((a, b) => Number(b.rule) - Number(a.rule) || b.seen / (b.of || 1) - a.seen / (a.of || 1) || b.seen - a.seen);
  };
  // `before`: what the new pattern is for posts studied earlier.
  keepStudy = (post: Omit<Studied, "id">, answers: Record<string, Answer>, fresh: { says: string; whole?: boolean; said: Said; slide?: number; before: Record<number, Said> }[]): number => this.together(() => {
    const same = this.studied().find((p) => p.link === post.link), there = this.patterns(post.shelf);
    if (same) throw new Refused(`You already added this post on ${new Date(same.day).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`);
    const id = Number(this.do("insert into studied (link, account, shelf, day, slides, whole, times, notes) values (?, ?, ?, ?, ?, ?, ?, ?)", post.link, post.account, post.shelf, post.day, post.slides, Number(post.whole), post.times ?? null, JSON.stringify(post.notes)).lastInsertRowid), earlier = this.studied(post.shelf);
    const say = (of: number, pattern: string, a: Answer) => void this.do("insert into answers (post, pattern, said, slide) values (?, ?, ?, ?)", of, pattern, a.said, a.said === "yes" ? (a.slide ?? null) : null);
    for (const [pattern, a] of Object.entries(answers)) {
      if (!there.some((p) => p.id === pattern)) throw new Refused("One of these isn’t there any more. Reload the page");
      say(id, pattern, a);
    }
    for (const f of fresh) {
      if (this.patterns(post.shelf).some((p) => sameWords(p.says, f.says))) throw new Refused(`“${f.says}” is there already`);
      const pattern = `own-${randomBytes(5).toString("hex")}`;
      this.addPattern({ id: pattern, shelf: post.shelf, says: f.says, off: false, ...(f.whole ? { whole: true } : {}) });
      say(id, pattern, f);
      for (const [of, said] of Object.entries(f.before)) {
        const was = earlier.find((p) => p.id === Number(of));
        if (!was || was.id === id) throw new Refused("An earlier post isn’t there any more. Reload the page");
        say(was.id, pattern, { said: f.whole && !was.whole ? "unsure" : said });
      }
    }
    return id;
  });
  turnPattern = (id: string, off: boolean) => {
    if (!this.do("update patterns set off = ? where id = ?", Number(off), id).changes) throw new Refused("This isn’t there any more");
  };
  // What it said goes with it, and so does a pattern no other post shows. The first nine stay.
  forgetStudy = (id: number) => this.together(() => {
    if (!this.do("delete from studied where id = ?", id).changes) throw new Refused("This post isn’t there any more");
    this.do("delete from patterns where first is null and not exists (select 1 from answers where pattern = patterns.id and said = 'yes')");
    this.wipe = true;
  });

  // ---- approvals ----
  approval = (slug: string, step: Approvable): { print: string; at: string } | undefined => this.one("select print, at from approvals where slug = ? and step = ?", slug, step) as { print: string; at: string } | undefined;
  approve = (slug: string, step: Approvable, print: string, at: Date) => void this.do("insert into approvals (slug, step, print, at) values (?, ?, ?, ?) on conflict (slug, step) do update set print = excluded.print, at = excluded.at", slug, step, print, at.toISOString());
  noSource = (slug: string): NoSource[] => this.all("select * from nosource where slug = ? order by rowid", slug).map((r) => ({ text: r.text as string, why: r.why as string, agreed: !!r.agreed }));
  // The whole list for a post. A line that was agreed to stays so only while its words and the reason are the same.
  keepNoSource = (slug: string, lines: { text: string; why: string }[]) => this.together(() => {
    const before = new Map(this.noSource(slug).filter((l) => l.agreed).map((l) => [l.text, l.why]));
    this.do("delete from nosource where slug = ?", slug);
    for (const l of lines) this.do("insert into nosource (slug, text, why, agreed) values (?, ?, ?, ?) on conflict do nothing", slug, l.text, l.why, before.get(l.text) === l.why ? 1 : 0);
  });
  agree = (slug: string, texts: string[]) => this.together(() => texts.forEach((t) => this.do("update nosource set agreed = 1 where slug = ? and text = ?", slug, t)));

  // ---- what a person typed ----
  edits = (slug: string): Edit[] => this.all("select n, print, how, at from edits where slug = ? order by id desc", slug).map((r) => ({ n: r.n as number, print: r.print as string, how: r.how as Edit["how"], at: r.at as string }));
  // For slides that change places: `to` gives the new place of each.
  moveEdits = (slug: string, to: (n: number) => number) => this.together(() => { for (const r of this.all("select id, n from edits where slug = ?", slug)) this.do("update edits set n = ? where id = ?", to(r.n as number), r.id as number); });
  // The newest of a line counts, so those before it go.
  addEdit = (slug: string, e: Omit<Edit, "at">, now: Date) => this.together(() => {
    this.do("delete from edits where slug = ? and n = ?", slug, e.n);
    this.do("insert into edits (slug, n, print, how, at) values (?, ?, ?, ?, ?)", slug, e.n, e.print, e.how, now.toISOString());
  });
  dropEdits = (slug: string) => void this.do("delete from edits where slug = ?", slug);

  // ---- sessions: the control block of each ----
  session = (id: string): Session | undefined => {
    const r = this.one("select * from sessions where id = ?", id);
    return r && asSession(r);
  };
  // The newest first.
  sessions = (slug: string, sort?: string): Session[] => this.all("select * from sessions where slug = ?1 and (?2 is null or sort = ?2) order by rowid desc", slug, sort ?? null).map(asSession);
  addSession = (s: Session) => this.together(() => {
    this.do("insert or replace into sessions (id, slug, sort, rules, tools, home, seen, failed, began) values (?, ?, ?, ?, ?, ?, '{}', 0, ?)", s.id, s.slug, s.sort, s.rules, s.tools, s.home, s.began);
    this.changeSession(s.id, s);
  });
  changeSession = (id: string, c: Partial<Session>) => this.together(() => {
    for (const [k, v] of Object.entries(c)) if (k !== "id") this.do(`update sessions set ${k} = ? where id = ?`, v === undefined ? null : typeof v === "object" ? JSON.stringify(v) : v, id);
  });
  endSessions = (slug: string, why: string, now: Date) => void this.do("update sessions set ended = ?, why = ? where slug = ? and (ended is null or why <> ?2)", now.toISOString(), why, slug);
  // The model that answered last, in whichever session: what the program takes just now.
  lastModel = (): string | undefined => (this.one("select model from sessions where model is not null and warm is not null order by job desc, warm desc limit 1")?.model as string | undefined);

  // ---- the limit of the assistant's plan ----
  // What was met last counts, also where it ends sooner. All that wait for a limit wait for this one. None: it is over.
  limit = (): string | undefined => {
    const r = this.one("select value from choices where name = ?", LIMIT);
    return r && (JSON.parse(r.value as string) as string);
  };
  setLimit = (limit?: string) => this.together(() => {
    this.do("delete from choices where name = ?", LIMIT);
    if (limit) this.do("insert into choices (name, value) values (?, ?)", LIMIT, JSON.stringify(limit));
    for (const p of this.jobs({ states: ["paused"] })) if (p.until && p.until !== limit) this.changeJob(p.id, { until: limit });
  });

  // ---- jobs ----
  addJob = (j: { kind: string; what: string; slug?: string; input?: Record<string, unknown>; pid?: number }, now: Date): number =>
    Number(this.do("insert into jobs (kind, what, slug, state, said, input, settled, pid, began) values (?, ?, ?, 'waiting', '[]', ?, 0, ?, ?)", j.kind, j.what, j.slug ?? null, JSON.stringify(j.input ?? {}), j.pid ?? process.pid, now.toISOString()).lastInsertRowid);
  job = (id: number): JobRecord | undefined => {
    const r = this.one("select * from jobs where id = ?", id);
    return r && asJob(r);
  };
  // All that work on the same as this one, itself among them, the first one first.
  partsOf = (id: number): JobRecord[] => {
    const j = this.job(id), first = j && (typeof j.input.first === "number" ? j.input.first : j.id);
    return j ? this.all("select * from jobs where id = ?1 or (kind = ?2 and json_extract(input, '$.first') = ?1) order by id", first!, j.kind).map(asJob) : [];
  };
  jobs = ({ slug, kind, states }: { slug?: string; kind?: string; states?: JobState[] } = {}): JobRecord[] =>
    this.all(`select * from jobs where (?1 is null or slug = ?1) and (?2 is null or kind = ?2)${states ? ` and state in (${states.map((s) => `'${s}'`).join(", ")})` : ""} order by id desc`, slug ?? null, kind ?? null).map(asJob);
  // One that is paused would hold its post for good once it is closed, as nothing can stop it any more.
  changeJob = (id: number, c: Partial<Pick<JobRecord, "state" | "why" | "until" | "result" | "settled" | "outcome" | "session" | "pid" | "began" | "ended">>) => this.together(() => {
    if (c.settled && !c.state && this.job(id)?.state === "paused") c = { ...c, state: "stopped", until: undefined };
    for (const [k, v] of Object.entries(c)) this.do(`update jobs set ${k} = ? where id = ?`, v === undefined ? null : k === "result" ? JSON.stringify(v) : typeof v === "boolean" ? Number(v) : (v as string | number), id);
    if (c.pid !== undefined) this.do("update jobs set held = ? where id = ?", new Date().toISOString(), id);
  });
  // Nothing of what it was about stays, only that there was one. It can't be gone on with.
  emptyJob = (id: number) => this.together(() => {
    if (this.job(id)?.state === "going" || this.job(id)?.state === "waiting") throw new Refused("This is still going. Stop it first");
    this.do("update jobs set input = '{}', result = null, said = '[]', why = null, session = null, until = null, settled = 1, outcome = null, state = case state when 'paused' then 'stopped' else state end where id = ?", id);
    this.do("delete from opened where job = ?", id);
    this.wipe = true;
  });
  // One that works on the same as another (wizard/parts.ts) says it there too, so that it stands in one place in the order it was said.
  sayInJob = (id: number, line: string) => void this.do("update jobs set said = json_insert(said, '$[#]', ?1) where id = ?2 or id = (select json_extract(input, '$.first') from jobs where id = ?2)", line, id);
  // The pages a job really read on the web, as the program that ran it saw them. The assistant can't add to it.
  addOpened = (job: number, url: string, day: string) => void this.do("insert into opened (job, url, day) values (?, ?, ?) on conflict (job, url) do update set day = max(day, excluded.day)", job, url, day);
  opened = (job: number): { url: string; day: string }[] => this.all("select url, day from opened where job = ? order by rowid", job).map((r) => ({ url: r.url as string, day: r.day as string }));
  // Whether the app a job belongs to is still there.
  ownerLives = (id: number): boolean => {
    const r = this.one("select pid, coalesce(held, began) as since from jobs where id = ?", id);
    return !!r?.pid && alive(r.pid as number, r.since as string);
  };
  // Jobs of an app that is gone are stopped, not going. Those of which something still runs are not touched,
  // but given back with what runs, for whoever looks to end it or wait for it.
  closeLeft = (now: Date): { job: JobRecord; children: Child[] }[] => this.together(() => {
    const children = this.children(true), left = this.jobs({ states: ["waiting", "going"] }).filter((j) => !this.ownerLives(j.id)).map((job) => ({ job, children: children.filter((c) => c.job === job.id) }));
    for (const { job, children: some } of left) if (!some.length) this.changeJob(job.id, { state: "stopped", why: "Jauntcut was closed before this was done", ended: now.toISOString() });
    return left.filter((l) => l.children.length);
  });

  // ---- programs that were started ----
  addChild = (c: { pid: number; job?: number; what: string; heavy: boolean; paid: boolean }) => {
    const now = new Date().toISOString(); // the real time: it is compared with when the program began
    this.do("insert or replace into children (pid, since, owner, held, job, what, heavy, paid) values (?, ?, ?, ?, ?, ?, ?, ?)", c.pid, now, process.pid, now, c.job ?? null, c.what, Number(c.heavy), Number(c.paid));
  };
  dropChild = (pid: number) => void this.do("delete from children where pid = ?", pid);
  // Those that still run, or have left something running.
  children = (tidy = false): Child[] => {
    const rows = this.all("select * from children order by since, pid");
    if (!rows.length) return [];
    const all = running(), on = (r: Row) => goesOn({ pid: r.pid as number, since: r.since as string }, all);
    if (tidy) rows.filter((r) => !on(r)).forEach((r) => this.do("delete from children where pid = ? and since = ?", r.pid, r.since));
    return rows.filter(on).map((r) => ({ pid: r.pid as number, since: r.since as string, job: (r.job as number) ?? undefined, what: r.what as string, heavy: !!r.heavy, paid: !!r.paid, left: !alive(r.owner as number, r.held as string) }));
  };
  // A job of an app that is gone becomes this one's, with what runs for it. For one window only.
  takeOver = (j: JobRecord): boolean => this.together(() => {
    const now = new Date().toISOString();
    if (!this.do("update jobs set pid = ?, held = ? where id = ? and pid is ? and state in ('waiting', 'going')", process.pid, now, j.id, j.pid ?? null).changes) return false;
    this.do("update children set owner = ?, held = ? where job = ?", process.pid, now, j.id);
    return true;
  });

  // This app goes away and what runs for the job doesn't: whoever starts next takes it over.
  giveUp = (id: number) => this.together(() => {
    this.do("update jobs set pid = null, held = null where id = ?", id);
    this.do("update children set owner = 0 where job = ?", id);
  });

  // ---- the post a connected app's command works on, one for each app ----
  useFor = (slug: string, what: string) => void this.do("insert or replace into users (pid, since, slug, what) values (?, ?, ?, ?)", process.pid, new Date().toISOString(), slug, what);
  doneWith = () => void this.do("delete from users where pid = ?", process.pid);
  usedBy = (slug: string): { what: string } | undefined => {
    const r = this.all("select * from users where slug = ?", slug).find((u) => {
      if (alive(u.pid as number, u.since as string)) return true;
      const its = this.all("select pid from children where owner = ? and job is null", u.pid).map((c) => c.pid);
      return its.length > 0 && this.children().some((c) => its.includes(c.pid));
    });
    return r && { what: r.what as string };
  };

  // ---- one heavy job at a time, on the whole Mac ----
  // Taken as long as whoever took it is there, or anything heavy that was started still runs.
  heavy = (): { pid: number; what: string } | undefined => {
    const r = this.one("select pid, what, since from heavy") as { pid: number; what: string; since: string } | undefined;
    if (r && alive(r.pid, r.since)) return { pid: r.pid, what: r.what };
    const c = this.children().find((one) => one.heavy);
    return c && { pid: c.pid, what: (c.job && this.job(c.job)?.what) || c.what };
  };
  takeHeavy = (what: string, now: Date): boolean => this.together(() => {
    if (this.heavy()) return false;
    this.do("insert or replace into heavy (one, pid, what, since) values (1, ?, ?, ?)", process.pid, what, now.toISOString());
    return true;
  });
  freeHeavy = () => void this.do("delete from heavy where pid = ?", process.pid);

  // ---- results ----
  results = (): Reading[] => this.all("select reading from results order by id").map((r) => JSON.parse(r.reading as string) as Reading);
  addResult = (r: Reading) => void this.do("insert into results (reading) values (?)", JSON.stringify(r));
  // One read on the same day on the same account takes the place of the one before, which is given back.
  noteResult = (r: Reading): Reading | undefined => this.together(() => {
    const before = this.one("select id, reading from results where json_extract(reading, '$.post') = ? and json_extract(reading, '$.where') = ? and json_extract(reading, '$.read') = ?", r.post, r.where, r.read);
    if (before) this.do("delete from results where id = ?", before.id);
    this.addResult(r);
    return before && (JSON.parse(before.reading as string) as Reading);
  });
  // All that was read of a post on one account, whichever way its name was written.
  private readingsOf = (post: string, where: string) => this.all("select id, reading from results where json_extract(reading, '$.post') = ?", post).map((r) => ({ id: r.id, reading: JSON.parse(r.reading as string) as Reading })).filter(({ reading }) => reading.where.toLowerCase() === where.toLowerCase());
  // Where or when it went out was put right.
  moveResults = (post: string, from: string, to: Pick<Reading, "where" | "posted">) => this.together(() => this.readingsOf(post, from).forEach(({ id, reading }) => this.do("update results set reading = ? where id = ?", JSON.stringify({ ...reading, ...to }), id)));
  dropResults = (post: string, where: string) => this.together(() => this.readingsOf(post, where).forEach(({ id }) => this.do("delete from results where id = ?", id)));

  // Whether something was read in from the old files already.
  movedIn = (what: string) => !!this.one("select 1 as x from moved where what = ?", what);
  markMoved = (what: string, now: Date) => void this.do("insert into moved (what, at) values (?, ?)", what, now.toISOString());
  moved = (): string[] => this.all("select what from moved").map((r) => r.what as string);

  // A list of ideas given as a file: the print of the file as it was last read, and the ideas it brought.
  handed = (list: string): { print: string; ideas: number[] } | undefined => {
    const r = this.one("select print, ideas from handed where list = ?", list);
    return r && { print: r.print as string, ideas: JSON.parse(r.ideas as string) as number[] };
  };
  handedLists = (): string[] => this.all("select list from handed").map((r) => String(r.list));
  keepHanded = (list: string, print: string, ideas: number[]) => void this.do("insert into handed (list, print, ideas) values (?, ?, ?) on conflict (list) do update set print = excluded.print, ideas = excluded.ideas", list, print, JSON.stringify(ideas));
}

export const OLD_FILES = "the files from before"; // marked once they are read in
export const RESULTS = "results.json";
// The results as they are kept, for who only looks: from the database, or from the file before it is read in.
export const resultsIn = (root: string, memory?: Memory): Reading[] => {
  const open = memory ?? (existsSync(join(root, DB)) ? new Memory(root) : undefined);
  try {
    if (open?.movedIn(OLD_FILES)) return open.results();
    const old = existsSync(join(root, RESULTS)) ? readJson<Reading[]>(join(root, RESULTS)) : [];
    if (!Array.isArray(old)) throw new Error(`${RESULTS} can't be read as it is: it is not a list`);
    return old;
  } finally {
    if (!memory) open?.close();
  }
};
// Where and when posts were noted as posted, for who only looks.
export const postedIn = (root: string, memory?: Memory): Posted[] => {
  const open = memory ?? (existsSync(join(root, DB)) ? new Memory(root) : undefined);
  try {
    return open?.posted() ?? [];
  } finally {
    if (!memory) open?.close();
  }
};

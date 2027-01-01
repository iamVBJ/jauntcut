// The style a post is told in: its own copy, from the day it was picked. Every step reads this one and never the
// collection, so a style that is changed, hidden or deleted later changes no post.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ASSISTANT } from "../assistant";
import { type AnyStyle, styleProblems, withoutLength } from "../styles";
import { topicDir } from "./files";
import { Refused } from "./types";

const FILE = "style.json";
export type PostStyle = { id: string; style: AnyStyle }; // id: the one of the collection it was
export const keepStyle = (root: string, slug: string, { id, style }: PostStyle) => writeFileSync(join(topicDir(root, slug), FILE), `${JSON.stringify({ id, style }, null, 1)}\n`);
// Why it can't be read, for the pages.
export const styleWrong = (root: string, slug: string): string | undefined => {
  try {
    styleOf(root, slug);
  } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
};
export const styleOf = (root: string, slug: string): PostStyle | undefined => {
  const file = join(topicDir(root, slug), FILE);
  if (!existsSync(file)) return undefined; // told without one, or made before there were styles
  let wrong: string[] = [];
  try {
    const p = JSON.parse(readFileSync(file, "utf8")) as PostStyle;
    wrong = [...(typeof p?.id === "string" ? [] : ["It does not say which style it was"]), ...styleProblems(p?.style)];
    if (!wrong.length) return { ...p, style: withoutLength(p.style) };
  } catch { /* said below */ }
  throw new Refused(`The style of this post can’t be read, because its file was edited outside Jauntcut. Ask ${ASSISTANT.name} to remove it. The post then continues without it${wrong.length ? `. What is wrong: ${wrong.join(". ")}` : ""}`);
};

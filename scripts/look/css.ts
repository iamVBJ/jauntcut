// The look of every page in one sheet: what all share first, then each group of pages, which may change what is before it.
// A rule of one group of pages goes in the file of that group, and names something only that group has.
import { CSS_BASE } from "./css-base";
import { CSS_IDEAS } from "./css-ideas";
import { CSS_LEARN } from "./css-learn";
import { CSS_POSTS } from "./css-posts";
import { CSS_RESEARCH } from "./css-research";
import { CSS_SERIES } from "./css-series";
import { CSS_SETTINGS } from "./css-settings";
import { CSS_STEPS } from "./css-steps";
import { CSS_STYLES } from "./css-styles";

export const CSS = [CSS_BASE, CSS_IDEAS, CSS_POSTS, CSS_STYLES, CSS_SERIES, CSS_LEARN, CSS_SETTINGS, CSS_STEPS, CSS_RESEARCH].join("");

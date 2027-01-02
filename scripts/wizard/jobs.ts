// Every job the assistant can be given. One may read the web or hand in code, never both: what a web page
// says could steer it, and code runs on this Mac.
import { checkJobs } from "./check-job";
import { finishJobs } from "./finish-jobs";
import { ideaJobs } from "./idea-jobs";
import { aheadJobs } from "./research-ahead";
import { lookJobs } from "./look-jobs";
import { directionsJobs } from "./directions-jobs";
import { learnJobs } from "./learn-jobs";
import type { JobKind } from "./types";
import { orderJob } from "./order-job";
import { studyJobs } from "./study-jobs";
import { wordsJobs } from "./words-jobs";

export const JOBS: JobKind[] = [...ideaJobs, ...directionsJobs, ...aheadJobs, ...wordsJobs, ...checkJobs, ...lookJobs, orderJob, ...finishJobs, ...studyJobs, ...learnJobs];
export const jobKind = (name: string): JobKind => {
  const k = JOBS.find((j) => j.name === name);
  if (!k) throw new Error(`no job called ${name}`);
  if (k.web && k.code) throw new Error(`${name} may read the web and hand in code: it can only do one of them`);
  return k;
};

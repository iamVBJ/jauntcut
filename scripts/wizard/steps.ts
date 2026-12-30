// Every step of the wizard by its name, as it is in the address.
import { finishStep } from "./finish";
import { formatStep } from "./format";
import { ideaStep } from "./idea";
import { lookStep } from "./look";
import type { StepModule, StepName } from "./types";
import { voiceStep } from "./voice";
import { wordsStep } from "./words";

export const MODULES: Record<StepName, StepModule> = { idea: ideaStep, format: formatStep, words: wordsStep, look: lookStep, voice: voiceStep, finish: finishStep };

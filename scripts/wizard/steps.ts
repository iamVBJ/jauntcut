// Every step of the wizard by its name, as it is in the address.
import { finishStep } from "./finish";
import { ideaStep } from "./idea";
import { lookStep } from "./look";
import { directionsStep } from "./directions";
import { previewStep } from "./preview";
import type { StepModule, StepName } from "./types";
import { voiceStep } from "./voice";
import { wordsStep } from "./words";

export const MODULES: Record<StepName, StepModule> = { idea: ideaStep, directions: directionsStep, words: wordsStep, look: lookStep, voice: voiceStep, preview: previewStep, finish: finishStep };

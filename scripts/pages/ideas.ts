// The ideas in the frame of the page Ideas (/ideas). The screen itself is that of the first step: wizard/idea.ts.
import { page } from "./frame";

export const ideasPage = ({ title, body }: { title: string; body: string }) => page(title, "Ideas", `<div class="step">${body}</div>`);

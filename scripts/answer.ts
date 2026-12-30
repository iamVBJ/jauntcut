// Remotion opens a page and then asks what the server answered. The browser tells that in two parts, the
// answer and its headers, and Remotion counts it only once both are in. But it asks the moment the page has
// loaded and does not wait. The headers can come later than that, mostly in the second after a still was
// drawn, and then it stops with "Visited ... but got no response", though the page is there, answered with 200.
// So here it waits for them. Nothing is opened twice and no answer is made up: what comes is what the browser
// says, and if nothing comes it stops as before. drawing.ts and remotion.config.ts put this in place.
import { partOf } from "./walls";

const LATEST = 10_000, LOOK = 5; // ms. The latest seen was one second
type Opening = { navigationResponse(): unknown };
let up = false;
export const waitForAnswer = (latest = LATEST) => {
  if (up) return;
  const { prototype } = partOf<{ prototype: Opening }>("browser/LifecycleWatcher", "LifecycleWatcher").was, was = prototype.navigationResponse;
  if (typeof was !== "function") throw new Error("Remotion asks for the page's answer in another way now (scripts/answer.ts): nothing is drawn until that is looked at again");
  up = true;
  prototype.navigationResponse = async function () {
    for (const until = Date.now() + latest; ; await new Promise((ok) => setTimeout(ok, LOOK))) {
      const answer = was.call(this);
      if (answer || Date.now() > until) return answer;
    }
  };
};

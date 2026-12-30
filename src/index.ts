// What the studio opens: every post, designs included. Pictures and videos are drawn from an entry of
// their own, with only the post they are of: scripts/bundle.ts.
import { registerRoot } from "remotion";
import { carousels, stories, topics } from "./designs.generated";
import { rootOf } from "./Root";

registerRoot(rootOf({ topics, stories, carousels }));

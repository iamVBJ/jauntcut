// Estimated times are for looking at a design. A video needs the real voice.
export const videoProblem = (slug: string, estimated: string | undefined, { isRendering, stills }: { isRendering: boolean; stills: boolean }) =>
  estimated && isRendering && !stills ? `${slug} can't be made into a video: ${estimated}. Record it first: npm run voice ${slug}` : undefined;

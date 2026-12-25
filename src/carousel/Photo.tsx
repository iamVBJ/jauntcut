// A photo taken with `npm run photos <slug> take`, filling the box it is given. The slide waits for
// it to load, and the export finds its licence and credit by its name.
import React from "react";
import { Img, staticFile } from "remotion";

export const Photo: React.FC<{ slug: string; name: string; style?: React.CSSProperties }> = ({ slug, name, style }) => (
  <Img src={staticFile(`${slug}/photos/${name}.jpg`)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...style }} />
);

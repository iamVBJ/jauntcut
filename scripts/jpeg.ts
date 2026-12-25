// Reads a JPEG's own headers: its size, and anything written in it besides the picture.
import { HEIGHT, WIDTH } from "../src/carousel/schema";

export const jpegProblems = (file: Buffer): string[] => {
  if (file[0] !== 0xff || file[1] !== 0xd8) return ["not a JPEG"];
  const problems: string[] = [];
  let size = "";
  if (file.length > 8_000_000) problems.push(`${(file.length / 1e6).toFixed(1)} MB, 8 MB at most`);
  for (let i = 2; i + 4 <= file.length; ) {
    const kind = file[i + 1], long = file.readUInt16BE(i + 2);
    if (file[i] !== 0xff || kind === 0xda) break; // the picture itself starts
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) size = `${file.readUInt16BE(i + 7)}x${file.readUInt16BE(i + 5)}`;
    const name = file.toString("latin1", i + 4, i + 2 + long).split("\0")[0];
    if (kind === 0xfe) problems.push(`has a comment in it: ${name.slice(0, 40)}`);
    // JFIF is the format itself, ICC_PROFILE and Adobe say how to read the colours
    else if (kind >= 0xe0 && kind <= 0xef && !["JFIF", "ICC_PROFILE"].includes(name) && !name.startsWith("Adobe")) problems.push(`has ${name.slice(0, 40) || "unnamed"} data in it`);
    i += 2 + long;
  }
  if (size !== `${WIDTH}x${HEIGHT}`) problems.push(`${size || "no size"}, needs ${WIDTH}x${HEIGHT}`);
  return problems;
};

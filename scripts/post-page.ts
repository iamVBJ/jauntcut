// What the pages made here share: words made safe to put in one, and pictures held inside it, so that it
// shows them wherever it is opened.
import { execFileSync } from "node:child_process";

export const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const inside = (data: Buffer, type: string) => `data:${type};base64,${data.toString("base64")}`;
export const still = (path: string, at: number) => inside(execFileSync("ffmpeg", ["-v", "error", "-ss", String(at), "-i", path, "-frames:v", "1", "-vf", "scale=540:-2", "-f", "mjpeg", "-"], { maxBuffer: 2e7 }), "image/jpeg");

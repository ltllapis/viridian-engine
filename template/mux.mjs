// Mix voice + ducked music + sfx onto a silent video: node mux.mjs <day-dir> <silent.mp4> <out.mp4> [from] [dur]
// Same audio chain the renderer has always used; split out so chunked (parallel) renders can be joined and muxed once.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function muxAudio(day, silent, out, FROM = 0, DUR) {
  const hasSfx = fs.existsSync(path.join(day, "sfx.wav"));
  const dur = DUR ?? JSON.parse(fs.readFileSync(path.join(day, "timing.json"))).duration - FROM;
  // voice on top, music bed ducked under the voice, louder on the end card
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", silent, ...["voice.wav", "music.wav", ...(hasSfx ? ["sfx.wav"] : [])].flatMap(f => ["-ss", String(FROM), "-t", String(dur), "-i", path.join(day, f)]),
    "-filter_complex",
    "[1:a]aresample=44100,pan=stereo|c0=c0|c1=c0,volume=1.5,asplit=2[v][vk];" +
    "[2:a]volume=0.45[m];[m][vk]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[md];" +
    (hasSfx ? "[3:a]aresample=44100[sx];[v][md][sx]amix=inputs=3:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]" : "[v][md]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]"),
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], { stdio: "inherit" });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [day, silent, out, from, dur] = process.argv.slice(2);
  muxAudio(path.resolve(day), silent, out, from ? Number(from) : 0, dur ? Number(dur) : undefined);
}

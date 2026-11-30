// Render a daily recap: node render.mjs <day-dir> [--stills 1,12,30] [--no-captions] (3D pages: captions are ON by default since Nov 17 2026)
// Needs <day-dir>/script.json, timing.json, voice.wav, music.wav (from voice.py).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { spawn } from "node:child_process";
import { muxAudio } from "./mux.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const day = path.resolve(process.argv[2]);
const arg = k => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const script = JSON.parse(fs.readFileSync(path.join(day, "script.json")));
const timing = JSON.parse(fs.readFileSync(path.join(day, "timing.json")));
// Motion-blur / high-fps options (all default to the old 30 fps, no blur look):
//   --fps 60        output frame rate
//   --blur N        sub-frames rendered per output frame and averaged (1 = off)
//   --shutter 0.5   shutter angle as a fraction of the frame time (0.5 = 180 degrees)
//   --silent f.mp4  write only the silent video (no audio mux), for chunked renders
const FPS = Number(arg("--fps") || 30);
const BLUR = Math.max(1, Number(arg("--blur") || 1));
const SHUTTER = Number(arg("--shutter") || 0.5);

import http from "node:http";
const srv = http.createServer((req, res) => { const f = path.join(here, decodeURIComponent(req.url.split("?")[0])); fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream" }); res.end(d); }); }).listen(0);
await new Promise(r => srv.once("listening", r)); const port = srv.address().port;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
page.on("pageerror", e => console.error("PAGE ERROR", e.message));
await page.goto(`http://127.0.0.1:${port}/${arg("--scene") || "flat5.html"}?pr=${arg("--pr") || 1.5}`);
await page.waitForFunction("typeof window.init==='function'", null, { timeout: 120000 });
await page.evaluate(async ([s, t, c]) => { await document.fonts.ready; await window.init(s, t, { captions: c }); }, [script, timing, !process.argv.includes("--no-captions")]);

// preload-wait: let SVG <image> assets decode
await page.evaluate(() => window.render(1));
await page.waitForTimeout(800);

if (arg("--stills")) {
  for (const t of arg("--stills").split(",").map(Number)) {
    await page.evaluate(t => window.render(t), t);
    await page.screenshot({ path: path.join(day, `still_${t}.png`) });
  }
  await browser.close();
  process.exit(0);
}

const silent = path.join(day, `_video_${process.pid}.mp4`);
const FROM = Number(arg("--from") || 0), DUR = Number(arg("--dur") || (timing.duration - FROM));
const frames = Math.round(DUR * FPS);
// With blur, sub-frames come in at FPS*BLUR; tmix averages each run of BLUR sub-frames and select keeps one result per output frame.
const vf = BLUR > 1 ? ["-vf", `tmix=frames=${BLUR},select='eq(mod(n\\,${BLUR})\\,${BLUR - 1})',setpts=N/(${FPS}*TB)`] : [];
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS * BLUR), "-c:v", "mjpeg", "-i", "-", ...vf,
  "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", silent], { stdio: ["pipe", "inherit", "inherit"] });
const t0 = Date.now();
for (let i = 0; i < frames; i++) {
  for (let k = 0; k < BLUR; k++) {
    // sub-frame times are centred on the output frame time and spread over the shutter window
    const t = FROM + i / FPS + (BLUR > 1 ? ((k + 0.5) / BLUR - 0.5) * SHUTTER / FPS : 0);
    await page.evaluate(t => window.render(t), Math.max(0, t));
    const buf = await page.screenshot({ type: "jpeg", quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once("drain", r));
  }
  if (i % (FPS * 5) === 0) console.log(`frame ${i}/${frames} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await new Promise(r => ff.on("close", r));
await browser.close(); srv.close();

if (arg("--silent")) { fs.renameSync(silent, path.resolve(arg("--silent"))); console.log("silent video", arg("--silent"), ((Date.now() - t0) / 1000).toFixed(0) + "s"); process.exit(0); }
const out = path.join(day, arg("--out") || "recap.mp4");
muxAudio(day, silent, out, FROM, DUR);
fs.unlinkSync(silent);
console.log("done", out, ((Date.now() - t0) / 1000).toFixed(0) + "s");

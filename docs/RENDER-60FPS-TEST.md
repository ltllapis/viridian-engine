# Test: render on GitHub Actions at 60 fps with motion blur

Test only. The daily routine and existing videos are unchanged. Input: the Nov 25 recap ("Whipsaw", 42.68 s), copied to `examples/2026-11-25/`.
Workflow: `.github/workflows/render-60fps-test.yml` (run it from the Actions tab, inputs: fps, blur, shutter, chunk_seconds).
Run measured here: https://github.com/ltllapis/viridian-engine/actions/runs/46313962525

## How the blur works
The scene is a pure function of time (`window.render(t)`), so real motion blur is possible: for each output frame the renderer draws `blur` sub-frames spread over a 180-degree shutter (half the frame time) and ffmpeg averages them (`tmix`). That is true temporal supersampling: exact blur, nothing invented. I picked it over ffmpeg `tblend`/`minterpolate` because those can only blend or guess in-between frames from a 30 fps render, which smears text and fabricates motion. I did not run those two as a comparison.

New flags on `template/render3d.mjs` (defaults unchanged = old 30 fps, no blur): `--fps`, `--blur`, `--shutter`, `--silent` (video only, for chunked renders). `template/mux.mjs` is the old audio chain split out so chunks can be joined and muxed once.
The workflow renders 6-second chunks in parallel jobs, joins them, muxes the existing voice/music/sfx, and builds a before/after clip and frame strips.

## Results (Nov 25 recap, 60 fps, 4 sub-frames, shutter 0.5)
| | 30 fps, no blur (today) | 60 fps + blur x4 |
|---|---|---|
| frames | 1,281 | 2,561 |
| file size | 14.2 MB | 15.4 MB (+8%) |
| render compute | 769 s in one job (13 billed min) | 6,675 s across 8 chunk jobs (113 billed min) |
| wall-clock | about 13 min | about 20 min (chunks ran in parallel; slowest 1,170 s) |
| whole test run | | about 129 billed Linux minutes in total, baseline included |

Compute is about 8.7 times the 30 fps cost. Sub-frames are what cost: each one is a full 1080x1920 software-WebGL screenshot, about 0.8 s on the Actions 2-core runner (about 0.27 s on a 4-core box).
Same box, 3 s clip, for the trade-off: 30 fps 31 s, 60 fps no blur 54 s, 60 fps x2 98 s, 60 fps x4 205 s.

## Does it fit free Actions limits?
- Public repo: Actions minutes are free, so yes.
- Private repo on the Free plan: 2,000 Linux minutes per month. One 60 fps x4 test is about 113 minutes (about 129 with the baseline). A daily run on about 22 trading days would use about 2,500 to 2,800 minutes: does not fit. 60 fps x2 would be roughly half (about 55 to 60 minutes a run, estimated, not measured): about 1,300 a month, fits but uses most of the allowance.
- Today's 30 fps render on Actions: about 13 minutes a run, about 290 a month. Fits easily.
- Per-job limit is 6 hours, and chunking keeps each job to about 20 minutes, so no limit problem there.

## Visual result
Frame strips are in `docs/render-test-60fps/` (strip-30-* = today, 6 consecutive frames; strip-test-* = 60 fps, 12 consecutive frames over the same time). The extra frames make camera moves and the chart line draw smoother, but the blur is subtle because most of this scene moves slowly. One small side effect: where text changes in steps (the clock label on the chart), averaging shows a brief ghost of the old text for one frame.

## Recommendation
Do not adopt 60 fps with blur for the daily videos yet. It costs about 9 times the render and, on a private repo, would exhaust the free minutes. The gain is small for slow scenes, and Instagram Reels is commonly re-encoded to 30 fps (not verified here), so the smoothness would partly be lost there anyway.
If you want smoother motion, the cheap middle path is 30 fps with blur x2 (about 2x today's cost, about 26 minutes a run), which gives natural motion blur without doubling the frame count. Moving the ordinary 30 fps render onto Actions is cheap and fits the free tier. I can test either next.

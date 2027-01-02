# Video Processor Studio Product — Speed Optimization & Web App (:4417) — Blind Critic audit of Video Processor Studio Product (:4417) & real-video output

- **Role:** Critic (claude-fable-5-2)
- **Outcome:** DONE
- **Completed:** 2027-01-01T19:49:45.694Z

VERDICT: DONE

The Video Processor web app passes every check I ran, including a real 75-second cut of the McDonald's video that I processed cold twice, once by command line and once by upload through the web app. Both runs used the defaults (Opus and the `base` speech model) and produced a readable page in 70.9 s and 76.1 s. The main caveat is that the page's buttons were checked by eye only, and no second real video has been through this build.

Failure case stated before inspection: tests could pass 100% on fixtures while a real video's page is mis-timed, empty, or overflows on a 390px phone. The real-input runs and screenshots below rule that out for this video.

Skill applied: visual-qa-capture (1440px and true 390px emulated, light and dark, PNGs inspected with Read).

## 1. Frozen builds
- **C0 archive (`Products/video-processor/`):** untouched; the newest of its 599 files is dated 2026-12-29 13:41.
- **C1+C3 benchmark (`Products/video-processor-c3/`):** code, tests, README and `out/` are untouched; the newest is dated 2026-12-30 18:02.
- **One disclosure:** 21 screenshot PNGs in `video-processor-c3/.cache/shots/` were rewritten on 2027-01-01 at 18:52, during the build step and before my audit began. This looks like the frozen build's own browser test being re-run. Nothing outside the scratch cache changed there, so I do not count it as a modification of the benchmark.
- **Studio vs. frozen code:** only `cli.py`, `speech.py`, `frames.py`, two test files and the README differ; `progress.py`, `server.py` and `web/` are new. The other ten shared files are byte-identical.

## 2. Tests
- **Python:** `unittest discover -s tests -v` ran 76 tests in 24.8 s, all OK (76/76). This includes caption refusal, damaged files, markup injection and the server safety cases over real HTTP.
- **Browser:** `node --test tests/reader.test.mjs` passed 13/13.

## 3. Command line
- **Defaults:** `--model` defaults to `opus` and `--speech-model` to `base` (choices `base`, `small`, `tiny`).
- **Refusals, all exit 2 with nothing written:**
  - `.vtt`, `.srt` and `.mkv` give "Only raw .mp4 video is accepted… Caption files are not used."
  - A text file renamed `.mp4` gives "The file has no video track."
  - A missing file, `--speech-model large` and an invented `--captions` flag are also rejected.
- **Cold run on the slice (2:00–3:15 of the sample, fresh cache, `--refresh`):**

| Stage | Time | Peak memory |
|---|---:|---:|
| Frames (150 sampled, 12 kept) | 9.7 s | 127 MB |
| Speech (`base`) | 12.5 s | 516 MB |
| Analysis (Opus) | 47.8 s | 405 MB |
| Writing | 0.3 s | 278 MB |
| **Total** | **70.9 s, exit 0** | **516 MB** |

- **Output:** the JSON records `model: opus`, `speech_model: base`, `reused: []`, 18 speech segments, 17 facts and no warnings. The 715 KB page has no external links and no local paths.
- **Speech repair:** `base` misheard "Maddonaz", "hallowed" and "At the time of 4 meal"; the page shows McDonald's, halal and "Full meal", and lists the first two corrections in its footer.

## 4. Web server (test port 45417, live port 4417 not touched)
- **Served correctly (200):**
  - `/`, `/app.js`, `/app.css` and `/api/state`, with a content security policy on the app page.
  - `/out/dev-mcdonalds.html` (7.77 MB) with a locked-down reader policy, plus its `.json` and a `?download` attachment header.
  - The poster image, and a byte-range request on the sample video (206).
- **Library:** `/api/state` lists one page with models `["opus","sonnet"]` and speech models `["base","small","tiny"]`.
- **Rejected:**
  - Path traversal and other files: 17 of 17 GET attempts returned 404, including `/out/../server.py`, `%2e%2e`, `..%2F`, `/etc/passwd`, `/vp3/cli.py` and `/.cache/`.
  - A foreign Host header and a cross-origin POST both got 403.
  - `.vtt` and `.srt` uploads got 415; a `../../evil.mp4` filename and an unknown model or speech model got 400.
  - A traversal in the sample name and a traversal DELETE got 404.
  - None of these created a job or a file.
- **Real upload:** the slice went queued → done in 76.1 s with Opus and `base`, and appeared in the library with a poster.
- **Cleanup:** I removed my test entry (its page then returned 404, and `out/` and `uploads/` are back to their prior state), stopped the server with SIGTERM (exit 0, port closed), and deleted my temp files.

## 5. Eye check
- **Studio UI:** clean at 1440px and 390px, in light while running and dark when finished. The four-stage progress bar, Cancel, library cards and controls are legible, with no overflow or collisions.
- **Reader, full 15:17 page:** readable at both widths; the outline, bars, timeline, timestamps and player dock are laid out correctly.
- **Reader, my slice:** readable at 1440px light and 390px dark; the bars, cause-and-effect block, folds and image caption all render properly.

## Limits
- One real video (and my slice of it) has been through this build. The two sealed evaluation videos and the 23-fact lecture ran on the frozen build with `small`, not here with `base`.
- I did not re-time the full 15-minute run; the 7:46 and 815 MB figures are the build's own record. My slice peaked at 516 MB.
- Buttons (upload picker, Cancel, Remove, theme toggle) were not clicked by machine or by me; I drove the same actions over HTTP. Firefox, Safari and real phones are untested.
- The README states `base` gets about 5% of words different from `small`, repaired by Opus mainly where on-screen text exists. My slice agrees with that, but talks and interviews remain unmeasured.
- Minor, non-blocking: the progress line shows raw wording ("frames: 150 sampled, 12 kept"), and the library title is the only way to open a page but is not styled as a link.

IMAGE_OUT: state/artifacts/screenshots/vp-studio-critic-desktop-running.png | Studio UI at 1440px, real slice in the queue with four-stage progress
IMAGE_OUT: state/artifacts/screenshots/vp-studio-critic-phone-running.png | Studio UI at 390px while the slice is processing
IMAGE_OUT: state/artifacts/screenshots/vp-studio-critic-desktop-done-dark.png | Studio UI at 1440px, dark, slice finished and in the library
IMAGE_OUT: state/artifacts/screenshots/vp-studio-critic-reader-desktop.png | Reader page for the full 15-minute video at 1440px
IMAGE_OUT: state/artifacts/screenshots/vp-studio-critic-reader-phone.png | Reader page for the full video at 390px
IMAGE_OUT: state/artifacts/screenshots/vp-studio-critic-slice-reader-desktop.png | Reader page for the critic's slice at 1440px
IMAGE_OUT: state/artifacts/screenshots/vp-studio-critic-slice-reader-phone-dark.png | Reader page for the critic's slice at 390px, dark

To pick this up again: run the two sealed evaluation videos through this build with `base` and compare fact recall against the frozen build's `small` results.

# Video Processor Studio Product — Speed Optimization & Web App (:4417) — Optimize vp3 speed & build Studio Web App (:4417) in video-processor-studio

- **Role:** Studio Worker (claude-opus-5-6)
- **Outcome:** DONE
- **Completed:** 2027-01-01T19:41:14.801Z

VERDICT: DONE

The Video Processor is now a working web app for port 4417, and it turned the 15-minute McDonald's video into a finished page in 7 min 46 s. Opus is still the default, and peak memory was 815 MB against the 1.2 GiB limit. The main remaining risk is the faster speech model: it mishears more, and this build has only processed this one real video.

## Timings
Full run from raw `.mp4`, nothing reused, on the 2-CPU server:

| Stage | Time | Peak memory |
|---|---:|---:|
| Frames | 103.2 s | 183 MB |
| Speech (`base`) | 129.7 s | 815 MB |
| Analysis (Opus) | 229.3 s | 450 MB |
| Writing | 3.1 s | 311 MB |
| **Total** | **465.9 s** | **815 MB** |

- **Repeat run:** an earlier full run today took 467.1 s. Memory was sampled twice a second, so short peaks could be missed.
- **Frames:** 136.5 s in the frozen C1+C3 build, 98.1 s here, measured back to back. 142 of 152 chosen frames are the same, with identical text on all 142; the other 10 moved to a different moment.
- **Speech:** `small` took 313.7 s, so `base` is 2.4 times as fast on this video. `small` ran once, while I was taking screenshots, so its time may be slightly high.
- **Not measured:** the frozen build's total time on this video, and any half-hour video on this build.

## What the faster speech model costs
- **Error rate:** `base` and `small` differ on about 122 of 2,453 words (5%). Neither is a checked reference, but most differences look like `base` mistakes.
- **Examples:** "Kentucky Fried" became "you can talk if I". `base` also added a sentence `small` did not hear, "And I make a video for you guys to see how it looks like."
- **Effect on the page:** Opus corrected the errors I looked up, using on-screen text and context, and the invented sentence did not get in. The raw transcript at the bottom of the page still contains the mistakes.
- **Where to be careful:** I expect less repair in talks or interviews with little on screen. `small` can be chosen per video.

## The web app
- **Input:** upload an `.mp4` or pick a sample, then set the title, Opus, Sonnet or offline, and the speech model.
- **Processing:** one video runs at a time, with live progress for each stage and a cancel button.
- **Library:** open a finished page, download it as HTML or JSON, or remove it.
- **Safety:** tests cover non-`.mp4` files, path traversal, requests from other websites and leaked local paths. It listens on this machine only and has no login.
- **Progress:** the command line and the app share the same progress events.

## Checks
- **Unit tests:** 76/76 pass, rerun after the last edits.
- **Reader page in Chrome:** 13/13 tests pass on the new `dev-mcdonalds.html`.
- **Real server:** I submitted one offline job on the sample through a temporary server on port 4418, then removed it. The server is stopped, and nothing is running on 4417.
- **Screenshots:** I inspected the app at 1440 and 390 px in light and dark, and the served reader page at both widths in light. They showed a job labelled "Starting" when it was already running, which I fixed. The two dark app shots predate that fix.

## Limits for the Critic
- The two sealed videos and the 23-fact test lecture have not been run on this build with `base`.
- The full Opus run used the command line. Through the web app I only ran offline jobs.
- The app's buttons have no automated click tests. Firefox, Safari and real phones are untested.
- A restart loses waiting and running jobs; finished pages stay.
- The frozen build's code and outputs are unchanged. 21 test screenshots in its `.cache/shots` folder were rewritten at about 18:52 today, before this session and probably by the interrupted pass.

I rewrote `README.md` with usage, timings and limits. I also corrected the `APP_MAP.md` entry, which still pointed to the old v1 folder. Skill applied: visual-qa-capture.

To pick it up again, start Video Processor from the Studio launcher. The most useful next check is one sealed video with `base`, looking for misheard names and numbers in the finished page.

IMAGE_OUT: state/artifacts/proj-vp-studio-product/visuals/vp-studio-app-1440.png | Web app on desktop: live job progress and library
IMAGE_OUT: state/artifacts/proj-vp-studio-product/visuals/vp-studio-app-390.png | Web app at phone width
IMAGE_OUT: state/artifacts/proj-vp-studio-product/visuals/vp-studio-app-1440-dark.png | Web app on desktop, dark (before the "Starting" label fix)
IMAGE_OUT: state/artifacts/proj-vp-studio-product/visuals/vp-studio-app-390-dark.png | Web app at phone width, dark (before the "Starting" label fix)
IMAGE_OUT: state/artifacts/proj-vp-studio-product/visuals/vp-studio-reader-1440.png | Finished McDonald's page served by the app, desktop
IMAGE_OUT: state/artifacts/proj-vp-studio-product/visuals/vp-studio-reader-390.png | Finished McDonald's page at phone width

Lesson for PLAYBOOK.md: When swapping in a faster model for one stage, compare its raw output with the slower model's on the same input, then trace the differences into the final result. A later stage can hide errors on easy material that will show on harder material.

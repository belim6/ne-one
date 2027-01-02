# Real-Video Evaluation — Video Processor v1

**Date:** 2026-12-29  
**Platform:** macOS Apple Silicon (`bin/vp-frames` via Apple `AVFoundation` + `Vision`, `--interval 1.0`, WebVTT transcripts supplied via `--transcript`).  
**Verification:** All 3 outputs passed `python3 -m vp check` (`valid`), plus full repo regression suite (`68/68` Python `unittest`, `10/10` Node viewer tests).

## Summary Across 3 Real YouTube Documentaries

| Video | Length | Spoken words | Audio obs | Visual obs | Omitted (reason) | Nodes (central / supp) | `both` (merged) | Repeats merged | Relations | Conflicts | Sections | `vp check` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| *Artificial Intelligence Must Die* | 27m 19s (`1638.6s`) | 4,239 | 373 | 2,512 | 26 (`no letters or digits`) | 1,910 (77 / 1,833) | 6 | 560 | 45 | 0 | 57 | `valid` |
| *The real reason dating is broken* | 29m 16s (`1755.6s`) | 5,640 | 568 | 4,441 | 27 (`no letters or digits`) | 3,573 (101 / 3,472) | 19 | 801 | 250 | 0 | 197 | `valid` |
| *Why McDonald's Avoids 1.4 Billion People* | 15m 17s (`917.4s`) | 2,447 | 267 | 3,291 | 13 (`no letters or digits`) | 2,466 (28 / 2,438) | 15 | 579 | 56 | 2 | 74 | `valid` |
| **Total (3 real videos)** | **71m 52s** | **12,326** | **1,208** | **10,244** | **66** (`0` audio) | **7,949 (206 / 7,743)** | **40** | **1,940** | **351** | **2** | **328** | **3/3 valid** |

### Generated Artifacts
- `out/real-ai-must-die.json` & `out/real-ai-must-die.html`
- `out/real-dating-broken.json` & `out/real-dating-broken.html`
- `out/real-mcdonalds-india.json` & `out/real-mcdonalds-india.html`
- Structured counts: `eval/real-videos-results.json`

## What Held Up on Real Videos
1. **Zero silent word loss held at documentary scale:** `0` of `12,326` spoken words were lost across 72 minutes of real YouTube videos (`0` of `15,175` spoken words across all 10 videos tested in v1). Every omitted item (`66/66`) was a non-alphanumeric visual OCR fragment (`no letters or digits`) logged in `omitted`.
2. **Standalone HTML pages built cleanly:** All 3 interactive HTML pages generated and kept timestamp links across `328` sections (`short_text: 170`, `slide_speech: 86`, `timeline: 31`, `causal_flow: 12`, `exact_block: 9`, `argument_map: 8`, `comparison_matrix: 8`, `steps: 4`).

## Honest Failure Modes Exposed on Real Videos (Why v2 Is Needed)
1. **8.1× Visual OCR Noise Flood (`7,041` `visual_only` vs. `868` `audio_only` nodes):** Real YouTube video essays use kinetic titles, maps, film clips, and blurry transitions rather than clean static slides. Sampling 1 frame/sec flooded the visual track with garbled fragments (e.g. `«OLOG,`, `*inctio`, `ВИсКенОНІ`, `ВHоКCКоН`, `ADHOMDWE`, `[AD`, `shopir,`, `s a | a`).
2. **Near-zero audio/visual alignment (`40 / 7,949` = `0.5%` `both` nodes):** Real documentaries illustrate narration with charts, maps, and B-roll rather than repeating spoken sentences verbatim on slides, so exact/near-text matching rarely links speech to visuals.
3. **Section over-fragmentation & noisy central-layer picks:** Rule-based splitting produced `197` sections on a 29-minute video (mostly `short_text`), and heuristic cue words promoted conversational filler (`"You look happy."`, `"Hello guys, my name is Ismail."`, `"Think we win that fight."`) into the `central` layer.
4. **Spurious OCR conflicts:** On *Why McDonald's Avoids 1.4 Billion People*, the 2 flagged conflicts compared spoken `"34 degrees Celsius"` against an on-screen label `"9°C"` (partial/separate map temperature).
5. **macOS-only execution in v1:** `bin/vp-frames` depends on Apple `AVFoundation` + `Vision`, preventing v1 from running natively on Linux servers (`neone-vps`).

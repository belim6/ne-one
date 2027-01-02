# Critic audit: video processor

2026-12-27, Studio Critic. Independent of the builder. The full file with the same content lives in the product folder under `eval/critic-audit.md`; data in `eval/critic/critic-results.json`.

## In short

- **Nothing is silently dropped.** All 2,849 spoken words in seven videos are in the knowledge file, and every fact of the unseen video is on the fully opened page (26 of 26).
- **On-screen text is read well; pictures are not read at all.** 144 of 148 slide lines came back with the right words. Drawings and charts are listed as "not described", never guessed.
- **No link is invented, but most real ones are missed.** All 60 links point at real statements with valid times and name their cue word. On the unseen video the tool found 0 of 4 argument links.
- **The format choice fails on unseen material.** It picked the best format for 1 of 6 slides and drew two misleading diagrams.
- **The first view hides the wrong things.** On the unseen video the opening layer showed 1 of 3 main points; plain prose of the same length showed 3 of 3.

Verdict against the two delivery bars: the pipeline bar is met for keeping and timing facts, not for telling main points from minor ones. The comparison bar is met as a measurement; its result is negative for the layout.

## What was run

| Check | Result |
|---|---|
| Python compile, 18 files | clean |
| Python tests | 68 of 68 pass |
| Viewer tests | 6 of 6 pass |
| Viewer syntax check, 3 scripts | clean |
| Validator on 7 knowledge files | 7 of 7 valid |
| Saved comparison results | reproduced: a test rebuilds them and compares |

## The unseen video

The Critic wrote a 112-second video with six slides and its answer key **before** running the tool on it. It was scored once. It has an argument with no cue words, a short story, a table, a process drawn with arrows, quantities that look like years, and one statement repeated in other words. The Critic had read the rules first, so it is a stress check, not a typical video.

### Extraction, before any layout

| Measure | Unseen video | Builder's four samples (their report, page all open) |
|---|---|---|
| Speech-only facts found | 8 of 8 | 24 of 24 |
| Picture-only facts found, exact | 15 of 15 | 30 of 31 |
| Shown and said, joined into one | 1 of 1 | not scored separately |
| Repeats in other words, joined | 0 of 2 | 2 of 12 |
| Speech and slide disagree, flagged | 1 of 2 | 2 of 5 |
| Links in the key, found | 3 of 7 | not totalled |
| Main points marked as main | 1 of 3 | 4 of 12 |
| Minor details in the second layer | 3 of 3 | 12 of 12 |

### Page against prose, same length

Reading time assumes 238 words a minute; nobody was timed.

| | Transcript | Speech summary, a third | Prose, speech and slides | Page, opening | Page, all open |
|---|---|---|---|---|---|
| Words | 216 | 72 | 250 | 251 | 360 |
| Main points | 3 of 3 | 2 of 3 | 3 of 3 | 1 of 3 | 3 of 3 |
| Minor details | 2 of 3 | 0 of 3 | 2 of 3 | 1 of 3 | 3 of 3 |
| Speech only | 8 of 8 | 1 of 8 | 8 of 8 | 5 of 8 | 8 of 8 |
| Picture only | 0 of 15 | 0 of 15 | 12 of 15 | 12 of 15 | 15 of 15 |
| All facts | 11 of 26 | 3 of 26 | 23 of 26 | 18 of 26 | 26 of 26 |
| Less time than watching | 51% | 66% | 44% | 44% | 19% |

### Format choice

| Slide | Expected | Chosen | Verdict |
|---|---|---|---|
| Story with three slide facts | slide and speech | timeline | wrong: two weekly quantities were read as years |
| Argument without cue words | argument map | slide and speech | wrong: no link found, both reasons folded away |
| Three ovens | comparison table | comparison table | best |
| Process with arrows | steps | cause flow | allowed |
| Results after a year | slide and speech | cause flow | wrong: a change from 3 to 0 is drawn as a process |
| Closing teaser | short text | (no part of its own) | wrong: merged into the slide before |

Best format 1 of 6, best or allowed 2 of 6. The builder's first unseen score was 7 of 10.

## The four tests asked for

1. **Silent summarising: pass, with one design fault.** 0 of 2,849 spoken words are missing; 0 captions or slide lines are unaccounted for. Nine statements drop an opening connective such as "but"; the original stays one click away. The fault: folding relies on the main-point label, which is wrong more often than right, so the first view hid both reasons of the argument.
2. **Picture-only facts: pass for text, fail for pictures.** Of 148 slide lines, 137 were read exactly, 7 with changed spacing, 4 wrongly and without a warning. A film frame showing two people at a table is listed as "not described". The film has 35 such stretches. No test video has a chart or a diagram made of shapes.
3. **Links without grounding: pass on structure, weak on meaning.** Of 60 links, 0 point at a missing statement, 0 have a time outside the video, 0 lack a cue. Three are of the wrong kind on short videos, and the film's 17 "cause" links are a narrator's reasons. 4 of 7 expected links were missed.
4. **Forced formats: fail.** Three of five parts of the unseen page are mismatched; two of them add load.

## Against the delivery bars

| Bar | Verdict |
|---|---|
| Tests pass 100% | met, 68 of 68 |
| Knowledge file validates on all test videos | met, 7 of 7 |
| Picture-only facts kept with valid times | met for on-screen text; pictures and charts are not described |
| Minor layers kept, not dropped | met |
| Core separated from supporting context | not met: 1 of 3 unseen, 4 of 12 on samples |
| Repetition removed | not met for rewording: 0 of 2 unseen, 2 of 12 on samples |
| Reproducible results with recall per group | met |
| Layout beats prose baseline | not met: 18 against 23 of 26 unseen, 52 against 58 of 67 on samples |

Public wording should say only what holds: the tool reads speech and slide text into one timestamped file, loses nothing, and flags what it could not read. It should not claim that it separates core arguments, removes repetition, or saves reading time against plain text.

## Required fixes, by category only

1. Reasons and objections stated without a cue word: 4 missed of 4.
2. Numbers of four digits followed by a counted noun, read as years: 2 of 2.
3. An arrow between two values of one quantity, read as a process: 2 of 2.
4. Folding driven by an unreliable label: 2 of 3 main points hidden on first view.
5. Rewording not recognised as a repeat: 0 of 2.
6. Speech and slide give different figures in different wording: 1 missed of 2.
7. A closing slide without a heading gets no part of its own: 1 of 1.
8. Misread text reported with full confidence: 4 of 148 lines.

Items 1, 4, 5 and 6 need meaning, not more cue words.

## Limits of this audit

- **No sound was listened to.** The six slide videos are silent; their "speech" is a caption file. Only the film has sound. On-device speech recognition matched 1,728 of the 1,754 caption words, compared as a bag of words, not in order.
- **Five images were viewed by eye:** four stills and one page.
- **One rater** wrote the answer key and judged the links.
- **The unseen video is short, clean and written to be hard.**
- **The four public test videos were still not run.**
- **Ease of understanding was not measured.**

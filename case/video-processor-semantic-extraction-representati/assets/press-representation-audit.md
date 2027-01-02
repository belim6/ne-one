# Press audit: video-representation spec

Audited 2026-12-27 by the Press Critic. Subject: docs/video-representation-spec.md and its Living Worldview records.

## In short

The spec passes on sources, rule count and test videos. It fails as written on one point: the scoring does not explicitly penalise silently dropped minor details. Nothing has been watched or heard, so every test fact is confirmed against a published document only.

## 1. Verdicts

| Check | Verdict | Note |
|---|---|---|
| Every cited quote found in its source | Pass | 12 of 12. 3 read directly as PDFs, 9 through a page-reading tool with two matching reads |
| At least 4 concrete format rules | Pass | 7 rules. Rules 4 and 6 need sharper triggers |
| Rules map observable structure to a format | Pass with fixes | No definition of a "part"; no tie-break |
| Scoring penalises dropped minor details | Fail | No separate group, no penalty for an undeclared omission |
| Scoring penalises missed on-screen facts | Partial | Counted for layout, not for extraction |
| 3 to 5 public test videos with reachable pages | Pass | 4 pages reachable. 3 usable publicly, 1 for private testing only |
| Spoken-only and on-screen-only facts checkable | Pass with fixes | 47 of 47 match documents. 4 on-screen facts are partly spoken |

## 2. Sources

"Direct" means the Critic read the PDF itself. "Tool" means a page-reading tool returned the stored quote on a separate second read.

| No. | Source | Claim in the spec | Result | How |
|---|---|---|---|---|
| 1 | Whisper model card | Output may include text never spoken | Confirmed | Tool |
| 2 | Gemini video documentation | Fast action may lose detail at 1 frame per second | Confirmed, needs qualifier | Tool |
| 3 | Concept-map meta-analysis, 2018 | g = 0.43 for studying ready-made maps | Confirmed, abstract only | Tool |
| 4 | Vessey and Galletta, 1991 | Matching format to task helped exact-value tasks | Confirmed, abstract only | Tool |
| 5 | Larkin and Simon, 1987 | Equal information can differ in ease of use; a diagram must be built to use its advantages | Confirmed, pp. 67, 98-99 | Direct |
| 6 | Nielsen Norman Group | Beyond two levels usability is typically low | Confirmed | Tool |
| 7 | Modality importance score, 2024 | Video question sets lean on one channel | Confirmed, abstract only | Tool |
| 8 | Deutsch, Bedrax-Weiss and Roth, 2021 | Word matching scored 47.2; a human judged 84.3% correct | Confirmed, Table 2 | Direct |
| 9 | Paas, van Merrienboer and Adam, 1994 | 9-point effort rating is reliable and sensitive | Confirmed, pp. 419-422 | Direct |
| 10 | MIT OpenCourseWare terms | CC BY-NC-SA 4.0 | Confirmed | Tool |
| 11 | Energy Department web policies | Government information is public domain | Confirmed | Tool |
| 12 | W3C, using WAI material | Use the entire video; no derivative works for most material | Confirmed | Tool |

Notes on single sources:

- **Source 2.** The page now says fixed 1-frame-per-second sampling is the default only for earlier models. The newest model adjusts frame rate by default. The old address redirects to the cited one.
- **Source 8.** The 84.3% figure comes from one author marking the answers.
- **Sources 3, 4 and 7.** The spec claims nothing beyond their abstracts.

Claims with no published support, all already labelled in the spec: the basis for rules 4, 5 and 6, and the one-third empty-cell limit.

## 3. Format rules

| Rule | Trigger observable? | Wrong-if test usable? | Verdict |
|---|---|---|---|
| 1. Argument | Yes | Yes | Pass |
| 2. Comparison | Yes, counts given | Yes, threshold given | Pass |
| 3. Cause or process | Yes | Yes | Pass |
| 4. Time | Yes, three dated events | "Irrelevant" is a judgement | Fix |
| 5. Procedure | Yes | Yes | Pass |
| 6. Exact form | No, "matters" is a judgement | No, "equally well" is a judgement | Fix |
| 7. No structure | Yes, by exclusion | Yes | Pass |

Gaps across the rules:

- "Split the video into parts" has no boundary rule.
- "Apply the first rule that fits" conflicts with "a part may use two formats".
- Nothing tests whether two people applying the rules pick the same format.

The worked example holds. Slide 16 of the first MIT lecture lists two reasons why hand-written rules failed.

## 4. Scoring

| Requirement | In the spec? | Verdict |
|---|---|---|
| On-screen-only facts counted separately | Yes | Pass |
| Spoken-only facts counted separately | Yes | Pass |
| Minor details counted separately | No | Fail |
| Undeclared omission penalised | No | Fail |
| "Left out" list cannot hide dropped facts | No | Fail |
| Conflicts required in the verdict rule | Table yes, verdict rule no | Fix |
| Extraction of on-screen facts tested | No, both versions share one fact list | Fail |
| Length limit set so prose cannot keep everything | No | Fail |
| Blind marking by a person | Yes | Pass |

The saved checkup on the prose-versus-structured prediction already carries the fixes. The spec text does not.

## 5. Test videos

| Video | Page reachable | Playable file found | Facts matching documents | Public use |
|---|---|---|---|---|
| A. MIT Lecture 1 | Yes | Yes, on the page | 14 of 14 | Yes, non-commercial |
| B. MIT Lecture 3, first half | Yes | Yes, on the page | 14 of 14 | Yes, non-commercial |
| C. Small Modular Reactors | Yes | Not found by the Critic's tools | 11 of 11 | Yes, with credit |
| D. Web accessibility | Yes | Yes, file and YouTube links on the page | 8 of 8 | Private testing only |

Totals recomputed: 22 spoken-only, 21 on-screen-only, 4 conflicts, 47 entries.

Checkpoints that need a change:

| ID | Problem | Fix |
|---|---|---|
| A-X2 | "22.6" may be a captioning slip for 0.226 | Listen; if the speaker says 0.226, relabel as "both" and note the transcript error |
| A-P5 | The speaker gives 0.2 and 0.5 for an earlier, different model | Name the three-node network in the question |
| B-P1 | The speaker says the output is a sigmoid | Ask for the exact code line |
| B-P4 | The speaker says "d of loss, dW" | Ask for the step-size symbol, or relabel as "both" |
| B-P5 | The speaker says "choose the runtime to be GPU" | Ask for the exact menu label |
| C-P2 | The narration names the same three facilities | Reduce to "power goes down in most of the city" |
| C-S1 | The picture shows a pie chart that may display the figure | Check the frame |

Additions worth making:

- First MIT lecture, slide 40 says "taxi" where the speaker says "Uber". A third minor conflict.
- Reactor script row 3 shows "1,000,000,000" while the narration says "over a billion". A second repeat check.

Not checked:

- No frames and no audio for any video.
- The second MIT lecture's notebook is not published on the course site.
- The Critic viewed 34 of 110 slides for lecture 1 and 32 of 44 for lecture 3, covering every cited slide.

## 6. Required fixes for Studio

1. Add a "minor details kept" row and a "silent omissions" row (pass at zero) to the measures table. Count "left out" entries as not kept.
2. Put "conflicts shown" into the verdict rule.
3. Add an extraction score: checkpoint facts the tool found per channel, before any layout.
4. Fix the length limit before either version is written. Run a pilot; if prose keeps 90% or more of the facts, cut the limit. The 90% line is a working choice.
5. Define a "part" (slide change, script row or topic shift) and one tie-break for parts with two relationships.
6. Give rule 6 an observable trigger: code, equation, on-screen label, number with unit, attributed quotation or conflict. Replace "irrelevant" in rule 4.
7. Apply the seven checkpoint changes in section 5.
8. Qualify the Gemini sentence: the fixed sampling rate is the default for earlier models only.
9. Before the first scored run, watch all four videos, confirm each fact, add timestamps, and find a playable file for the reactor film.
10. Have two people apply the rules to the same parts and report how often they agree.

## 7. Known limits of this audit

- Nine of twelve sources are web pages the Critic could read only through a page-reading tool.
- A match with a transcript or script does not prove what is on screen or in the audio.
- Whether a restructured page of the W3C video is a derivative work is a legal question this audit does not settle.

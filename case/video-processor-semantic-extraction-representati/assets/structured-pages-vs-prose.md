# Structured video pages against plain prose

2026-12-27. Copy of `eval/report.md` in the Video Processor folder, shortened. Full data: `eval/results.json`.

## In short

The page keeps nearly every fact, including those shown only on slides. That gain comes from reading the slides, not from the layout: at the same length, plain prose made from the same speech and slide text kept more facts than the page's opening layer (58 against 52 of 67). The router picks good formats for tables, timelines, steps, code and drawn flows, but recognised 1 of 7 arguments.

**The four public test videos were not run.** Their files are not on this machine and this step had no download tool. All scores come from short sample videos written by the author of the rules.

## Facts kept, four sample videos

| | Transcript | Speech summary | Same-length prose | Page, opening | Page, all open |
|---|---|---|---|---|---|
| Words | 737 | 238 | 959 | 990 | 1,231 |
| Main points | 12 of 12 | 5 of 12 | 12 of 12 | 12 of 12 | 12 of 12 |
| Minor details | 8 of 12 | 2 of 12 | 11 of 12 | 11 of 12 | 12 of 12 |
| Speech only | 24 of 24 | 7 of 24 | 22 of 24 | 18 of 24 | 24 of 24 |
| Picture only | 0 of 31 | 0 of 31 | 24 of 31 | 22 of 31 | 30 of 31 |
| All facts | 36 of 67 | 12 of 67 | 58 of 67 | 52 of 67 | 66 of 67 |
| Conflicts flagged | 0 of 5 | 0 of 5 | 0 of 5 | 2 of 5 | 2 of 5 |
| Repeats still given twice | 4 of 12 | 3 of 12 | 10 of 12 | 9 of 12 | 10 of 12 |
| Estimated reading time | 3:06 | 1:00 | 4:02 | 4:10 | 5:10 |
| Less than watching (6:44) | 54% | 85% | 40% | 38% | 23% |

Reading time assumes 238 words a minute. Nobody was timed. The prose is made of whole sentences chosen by word frequency; a skilled writer would do better.

## Format choice

| | Best format |
|---|---|
| Two unseen videos, first run | 7 of 10 |
| All five videos | 15 of 24 |
| Always giving the commonest answer | 7 of 24 |

## Worst failures

- **A story is cut up** into cause diagrams, apart from the sentences around them.
- **A reason is drawn as a cause.** "Accounts get locked" is shown as causing "I don't buy it".
- **Wrong emphasis.** 4 of 12 main points are marked, so the page says "possible main point".

## What this does not show

- Whether the page helps people understand faster.
- How the tool does on real lectures. The samples are 90 to 106 seconds long, with clean slides.
- Whether two people would agree on the expected formats.

# Do past tickets help Opus route Rostock's hardest reports?

**Status:** inconclusive on both questions. Counts were tallied by hand by the Lab Worker; the Critic's independent recount on 2026-12-26 confirmed them (see "Independent check" at the end).
**Source:** Lab Worker's step 4 report, saved here by the Chief Engineer on 2026-12-26. The engineer checked that batch counts add up to the run totals, but did not rescore the replies.

## Result
**Past tickets look helpful, but this isn't confirmed.** Opus got a median of 43 of the 89 hard Rostock reports right. That compares with 32 in the earlier study without office descriptions and past tickets, and 21 for a plain majority vote of the same three past tickets.

**The 0.65 confidence cutoff doesn't work.** About half the answers above it are right, roughly the same as accepting everything. Hard reports should keep going to a person.

**Why it is inconclusive:** in run 2, Opus answered for report 126880, which nobody asked about, and left out 126879. The locked rule makes any missing report number inconclusive for both questions. Neither answer would have changed the outcome:
- **Past tickets:** the median is 43 whether 126879 counts as right or wrong.
- **Confidence cutoff:** no cutoff comes close to the bar in any run.

## Accuracy
| | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Correct | 43/89 (48.3%) | 40/88 (45.5%), one unknown | 45/89 (50.6%) |
| Correct per batch, B01–B10 | 5, 3, 2, 2, 7, 6, 5, 4, 4, 5 | 3, 3, 3, 1, 7, 6, 5, 4, 3, 5 | 5, 3, 3, 4, 7, 5, 5, 4, 4, 5 |

## Accuracy against coverage
Each cell shows correct/accepted answers, then the share of the 89 reports accepted. The same counts are in `routing-v2-curve.csv`.

| Cutoff | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| 0.50 | 28/54 (61%) | 28/59 (66%) | 31/58 (65%) |
| 0.60 | 17/34 (38%) | 17/33 (37%) | 18/37 (42%) |
| **0.65** | **12/25 (28%)** | **12/23 (26%)** | **13/25 (28%)** |
| 0.70 | 11/24 (27%) | 10/20 (22%) | 13/25 (28%) |
| 0.75 | 8/18 (20%) | 9/16 (18%) | 9/16 (18%) |
| 0.80 | 5/8 (9%) | 6/9 (10%) | 6/9 (10%) |
| 0.85 | 3/5 (6%) | 3/5 (6%) | 4/5 (6%) |
| 0.90 | 0/1 (1%) | 0/1 (1%) | 0/1 (1%) |
| 0.95 | 0/0 | 0/0 | 0/0 |

- **The bar:** at least 27 reports accepted, with 63.3%, 60.5% and 65.6% of them right in runs 1, 2 and 3.
- **Closest result:** only 0.50 and 0.60 accept enough reports, and the best share right there is 53.4%.

| Confidence quality | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Ranks right above wrong (AUROC; 0.5 is chance) | 0.548 | 0.561 | 0.530 |
| Brier score (lower is better) | 0.268 | 0.263 | 0.267 |
| Five-bin calibration error | 0.117 | 0.094 | 0.131 |

## A better handoff signal to test
This was found after seeing the scores, so it is an idea to test, not a finding.
- **Opus agrees with the majority vote:** 17/25, 16/24 and 18/26 of those answers were right (67–69%). That beats stated confidence at similar coverage, but falls just short of the 27-report minimum.
- **Opus repeats its own answer:** this doesn't help. All three runs named the same office on 77 of 88 reports, and only 38 of those were right.

## Checks and limits
- **Replies:** 0 of 30 are cut off. Station shows 30 of 30 calls, three runs and 377,315 tokens of the 730,000 cap.
- **Scoring method:** tallied by hand, without a script. The Critic should recompute everything.
- **Bins:** the plan didn't define the bin edges for calibration error. Five equal bins were used, each including its lower edge.
- **Cause of the gain:** thinking, wording, masking, batching and reply format differ from the earlier study, so the gain can't be credited to past tickets alone.
- **Scope:** all 89 reports were chosen because the category lookup fails on them. Ordinary reports are untested.
- **Run 2:** 88 scored reports; 126879 is unknown and is not counted as accepted at any cutoff.

## Evidence
- **Study:** `experiment-17` in Experiment Station
- **Current result:** `result-1d111301-cf8f-4927-9809-16c4fc440109`
- **Baseline record:** `baseline-b701c823-902c-4297-8273-ae6bd0166261`
- **Replies:** `state/artifacts/proj-triage-v2-lab/native.json`
- **Batch lists:** `state/artifacts/proj-triage-v2-lab/rag-kit/manifest.json`
- **Recorded offices:** the five `score-sheet-hard-batch-*.csv` files in `city-reports/office-routing-full-test-2026-11-30/`

## Independent check (Critic, 2026-12-26)
Recounted by hand from the 30 stored replies, the batch lists and the five score sheets, without using the tables above. No script was run.

**Confirmed**
- **Accuracy:** 43/89, 40/88 and 45/89, with the same per-batch counts as above.
- **Accuracy against coverage:** all 27 points match.
- **Replies:** 0 of 30 cut off. Runs 1 and 3 return each of the 89 report numbers once. Run 2 returns 126880 (confidence 0) in place of 126879.
- **Past tickets shown:** 267, all with a creation date on or before 26 Sep 2026. The highest past-ticket number is below the first test report's number.
- **Tokens:** the 30 calls sum to 377,315.
- **Baseline:** the sealed file marks 21 of 89 right; 7 of its guesses were spot-checked against the score sheets.

**Reading if run 2 had been complete**
- **Past tickets:** would be held (median 43, bar 41, baseline 21).
- **Confidence cutoff:** would be not held. At 0.50 and 0.60 the share right is 47.5% to 53.4%, against bars of 63.3%, 60.5% and 65.6%.
- The locked rule still makes both inconclusive.

**Not verified**
- **Last-updated dates:** the prompts show only creation dates. The filter rests on the kit builder's own count of 1,503 tickets removed for later updates.
- **Baseline votes:** not recomputed from the neighbours' offices beyond the spot checks.
- **Confidence quality table:** AUROC, Brier score and calibration error are the Lab Worker's numbers.
- **"A better handoff signal to test":** neither pattern was recounted.

**Limits to keep in any public wording**
- The 43-against-32 comparison mixes several changed settings and is not a clean test of past tickets.
- The three runs are near-repeats with thinking off, so the 40–45 range understates the uncertainty on 89 reports.
- No cutoff was calibrated; the finding is that stated confidence does not separate right from wrong answers on these reports.

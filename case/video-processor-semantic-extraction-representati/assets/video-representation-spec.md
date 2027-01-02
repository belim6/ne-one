# Turning a video into the right representation: rules, scoring and test videos

## In short

Choose the format for each part of a video by the relationship its content holds: support, comparison, cause, date, order or exact value. Use short prose when there is none. Read speech and picture separately, state each fact once, and move minor detail one level down instead of deleting it. Test the result with questions that have known answers, against a prose summary of the same length.

The rules are a design inference. The studies behind them did not test video, and nothing has been built or scored yet.

## 1. What to extract

Make one list of facts before choosing any format. Each entry has:

| Field | Content |
|---|---|
| Statement | One checkable fact |
| Channel | Speech only, picture only, both, or conflict |
| Location | Start and end time, plus the slide or frame |
| Exact form | Verbatim quote, number, code or equation |
| Role | Central or supplementary |
| Relationship | Supports, compares, causes, dated, next step, exact value, none |
| Speaker | Who says it, and whether it is a claim or an established fact |

Extraction rules:

1. **Transcribe speech with timestamps.** Check names, numbers and repeated passages. The Whisper model card warns that output may include "texts that are not actually spoken in the audio input" [1].
2. **Read the picture separately.** Take a still frame whenever the slide, code or screen changes, and read small text at higher resolution. Gemini's documentation says fast action "might lose detail due to the 1 FPS sampling rate" [2]. That is a vendor default and may change.
3. **Never merge a conflict silently.** Keep both values, name the channel of each, and say which one can be checked.
4. **Mark unreadable or inaudible content as missing.** Do not guess.

## 2. Format-selection matrix

Split the video into parts, then apply the first rule that fits each part. A part with two relationships may use two formats, but each fact is stated in only one of them.

| Rule | Use when | Format | Must contain | The choice is wrong if | Basis |
|---|---|---|---|---|---|
| 1. Argument | A claim is backed or challenged by reasons | Claim-evidence map | Claim, evidence, objections, who says it | No link can be labelled "supports" or "challenges" | Inference; evidence for argument maps is weak. Studying ready-made concept maps, a related format, showed g = 0.43 [3] |
| 2. Comparison | Two or more items share two or more attributes | Table | Same attributes for every item, blanks marked | Over a third of cells are empty (working threshold) | Matching format to task helped exact-value tasks [4] |
| 3. Cause or process | One thing changes or feeds another | Diagram with labelled arrows | Direction, and what each arrow means | Removing the arrows loses nothing | A diagram must be built to use its advantages [5] |
| 4. Time | Three or more dated events | Timeline | Date, event, uncertainty | Dates are missing or irrelevant | Inference |
| 5. Procedure | The viewer must act in order | Numbered steps | Action, exact input, expected result | Steps can be shuffled without harm | Inference |
| 6. Exact form | Wording, code, equation or screen setting matters | Verbatim block | Exact text and location | A paraphrase would serve equally well | Inference |
| 7. No structure | None of the above fits | One to three sentences | The point and its source | A relationship from rules 1-6 is present | Fallback |

Rules for the whole page:

- **Two layers.** Central facts come first; supplementary facts sit one click or one section below. Usability guidance says designs beyond two levels "typically have low usability" [6]. That is practitioner advice, not a controlled study.
- **Nothing dropped.** Every listed fact appears in one layer or in a visible "left out" list with a reason.
- **Once only.** Later mentions link back to the first.
- **Source on every fact.** Give its time and channel.

Worked example, first MIT lecture:

| Part of the video | Rule | Result |
|---|---|---|
| Why hand-written rules failed | 1 | Map: claim, with two reasons |
| Patient data | 2 | Table |
| How numbers flow through the network | 3 | Diagram with weights on the arrows |
| 0.226 on the slide, "22.6" in speech | 6 | Verbatim block showing both values |
| The puppy's name | 7 | One sentence in the second layer |

## 3. Scoring against a prose summary

**Fair baseline.** Write the prose summary from the same fact list, with the same word limit. Count words inside tables and diagram labels. The writer may include picture facts. Otherwise the test measures extraction, not format.

**Method**

1. Write one question per checkpoint in section 4. Freeze the questions and answers before making either version.
2. Check for leaks. A picture-only question must not be answerable from the transcript, nor a speech-only question from the slides. Bias toward one channel is a known problem in video question sets [7].
3. A person answers each question using only one version. Use different people for each version, or swap the order.
4. A second person marks the answers without knowing which version they came from. Automatic word matching is not enough: in one study it scored a model's answers 47.2, while a human judged 84.3% of the same answers correct [8].

**Measures**

| Measure | How to count | Structured page passes if |
|---|---|---|
| Speech-only facts kept | Correct answers / questions | No fewer than prose |
| Picture-only facts kept | Correct answers / questions | No fewer than prose |
| Central facts kept | Correct answers / central questions | No fewer than prose |
| Conflicts shown | Both values visible / conflicts | All shown (added requirement) |
| Unsupported statements | Statements with no source in the video | Zero |
| Repeat rate | Statements repeating an earlier fact / all statements | Lower than prose |
| Relationships kept | Correct links / links in the fact list | Report only |
| Reading time | Seconds to finish the questions | Report only |
| Mental effort | 9-point self-rating after reading | Report only |

The 9-point effort scale was found reliable and sensitive enough for instructional research [9]. Keeping the facts and being easy to use are separate tests, because two representations can hold the same information yet differ in how easily it is used [5].

**Verdict**

- **Supported:** all four videos pass on kept facts, unsupported statements and repeat rate.
- **Refuted:** the structured page keeps fewer facts in any of the three groups on two or more videos.
- **Mixed:** anything else.

Report counts, not only percentages. With six questions in a group, one answer moves the score by about 17 points.

## 4. Test videos

**Status of these facts.** No video was watched. Picture facts come from published slides, a script or a descriptive transcript. Before the first scored run, confirm each one on screen and add its timestamp. Replace any that do not appear. C = central, S = supplementary.

| Video | Type | Speech only | Picture only | Conflicts |
|---|---|---|---|---|
| A. MIT Lecture 1 | Technical lecture with slides | 6 | 6 | 2 |
| B. MIT Lecture 3, first half | Step-by-step walkthrough | 6 | 6 | 2 |
| C. Small Modular Reactors | Short persuasive film | 6 | 5 | 0 |
| D. Web accessibility | Explainer with an argument | 4 | 4 | 0 |
| **Total** | | **22** | **21** | **4** |

### A. MIT 15.773 (Spring 2024), Lecture 1

- Video: https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024/resources/15773-sp24-lecture-1-version-3_mp4/
- Transcript: https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024/15773-sp24-lecture-1-version-3_transcript.pdf
- Slides: https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024/mit15_773_s24_lec01.pdf
- Licence: CC BY-NC-SA 4.0 [10]. Credit MIT, non-commercial use, share alike. Some slide images are excluded, so do not republish those marked "excluded".
- Checked: all 18 transcript pages against all 110 slide pages.
- Skip slides 2-9. The recorded speech starts after them.

| ID | Channel | Fact | Location | Role |
|---|---|---|---|---|
| A-S1 | Speech | The founders thought AI would be substantially solved "by that fall" | Transcript p. 1 | S |
| A-S2 | Speech | McCarthy invented LISP; Shannon invented information theory | p. 1 | S |
| A-S3 | Speech | The puppy in the picture was named Google | p. 3 | S |
| A-S4 | Speech | Regina Barzilay's cancer-detection system flagged her own earlier mammogram, which had been called fine | p. 5 | S |
| A-S5 | Speech | Without a nonlinear function in the middle, the added layers are "a total waste of time" | p. 11 | C |
| A-S6 | Speech | People often count 12 parameters instead of 13 because they forget a bias | p. 16 | S |
| A-P1 | Picture | Patient aged 60: smoker, exercise 20, cholesterol 250, blood pressure 145/95, cardiac arrest yes | Slide 21 | S |
| A-P2 | Picture | Other methods listed include support vector machines, random forests and gradient boosted machines | Slide 19 | S |
| A-P3 | Picture | The smart binoculars label the bird "Cedar Waxwing" (image excluded from licence) | Slide 38 | S |
| A-P4 | Picture | Bird 2: beak 0.5 cm, wingspan 19 cm, yellow (image excluded from licence) | Slide 24 | S |
| A-P5 | Picture | Weights from the first input to the three middle nodes: 0.5, -0.1, 0.2 | Slide 100 | C |
| A-P6 | Picture | Inputs 2.3 and 10.2 give middle values 1.87, 3.03 and 0 | Slide 103 | C |
| A-X1 | Conflict | Slide: 4 furniture probabilities. Speech: 10 | Slide 40; p. 6 | S |
| A-X2 | Conflict | Slide: 0.226. Speech: "22.6", no unit. The slide's own numbers give about 0.226 | Slide 104; p. 17 | C |

### B. MIT 15.773 (Spring 2024), Lecture 3, first half

- Video: https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024/resources/15773-sp24-lecture-3-version-2_mp4/
- Transcript: https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024/15773-sp24-lecture-3-version-2_transcript.pdf
- Slides: https://ocw.mit.edu/courses/15-773-hands-on-deep-learning-spring-2024/mit15_773_s24_lec03a.pdf
- Licence: as for A.
- Test only the part before the speaker turns to computer vision (transcript p. 19).
- Checked: transcript pp. 1-20 against all 44 slide pages. The live notebook was not inspected. A speech-only fact that also appears there must be replaced.

| ID | Channel | Fact | Location | Role |
|---|---|---|---|---|
| B-S1 | Speech | Batch sizes such as 32 and 64 suit the parallel hardware | Transcript p. 3 | S |
| B-S2 | Speech | Geoff Hinton called early stopping a "beautiful free lunch" | p. 5 | S |
| B-S3 | Speech | The validation set is never used to calculate gradients | p. 6 | C |
| B-S4 | Speech | The course avoids PyTorch because it demands more programming background | p. 9 | S |
| B-S5 | Speech | Retype the code instead of pasting it; you learn more | p. 10 | S |
| B-S6 | Speech | Moving from 0.49 to 0.51 barely changes the loss but flips the accuracy result | pp. 18-19 | C |
| B-P1 | Picture | Exact code: `output = keras.layers.Dense(1, activation="sigmoid")(h)` | Slide 36 | C |
| B-P2 | Picture | Dropout typically zeroes 50% of the nodes | Slide 18 | S |
| B-P3 | Picture | Example vector: (42, 23.4, 11.2) | Slide 23 | S |
| B-P4 | Picture | Update rule: new w = w - α × dLoss(w)/dw | Slide 6 | C |
| B-P5 | Picture | The graphics processor setting is under Runtime > "Change runtime type" | Slide 43 | S |
| B-P6 | Picture | The two recommended sites are tensorflow.org and keras.io | Slide 35 | S |
| B-X1 | Conflict | Training set is 194 on the slide and early in speech, 193 later in speech | Slide 10; pp. 3, 15, 16 | S |
| B-X2 | Conflict | Slide labels the rising error curve "Validation set"; the speaker says "training data" | Slide 14; p. 5 | C |

### C. US Department of Energy, "Energy 101: Small Modular Reactors"

- Video page: https://www.energy.gov/node/4448470
- Script: https://www.energy.gov/sites/prod/files/2020/05/f75/SMR%20Video%20Script_0.pdf
- Licence: department policy puts government information on its sites in the public domain and asks for credit. Contributed third-party material may be protected [11].
- Checked: full two-page script. The final cut may differ. The script numbering skips row 16.
- These are the department's claims. The output must attribute them.

| ID | Channel | Fact | Location | Role |
|---|---|---|---|---|
| C-S1 | Speech | Cleaner sources meet almost 40% of the nation's power needs | Row 2 | S |
| C-S2 | Speech | Nuclear produces more clean energy than all other sources combined | Row 4 | C |
| C-S3 | Speech | Parts can also travel by rail or barge (the picture shows a truck) | Row 8 | S |
| C-S4 | Speech | The reactors are designed to shut down and cool autonomously | Row 10 | C |
| C-S5 | Speech | One unit can heat and power a remote Alaskan fishing village, avoiding diesel transport | Row 13 | C |
| C-S6 | Speech | Several units can help restore fresh water after a storm | Row 14 | S |
| C-P1 | Picture | A watering can pours coins onto a landscape | Row 1 | S |
| C-P2 | Picture | Power fails in most of the city while three facilities stay on | Row 12 | C |
| C-P3 | Picture | Exactly three reactor icons appear for the island | Row 14 | S |
| C-P4 | Picture | Scientists work at a whiteboard | Row 15 | S |
| C-P5 | Picture | Flowers grow around the building's entrance sign | Row 18 | S |

Timing check: the picture shows the reactor going below ground in row 10; the narration says so in row 11. The tool should treat this as one fact.

### D. World Wide Web Consortium, "Video Introduction to Web Accessibility and W3C Standards"

- Video and transcript: https://www.w3.org/WAI/videos/standards-and-benefits/
- Licence: **private testing only unless permission is given.** Use is allowed with a link, but the terms ask for the entire video and most material "does not allow modifications or the creation of derivative works" [12]. Whether a restructured page counts as one is a legal question.
- Checked: transcript through a page-reading tool only. Confirm its wording first.

| ID | Channel | Fact | Role |
|---|---|---|---|
| D-S1 | Speech | Over one billion people have disabilities, about 15-20% of the population | C |
| D-S2 | Speech | Most countries have ratified the UN convention covering access to the Web | C |
| D-S3 | Speech | Text descriptions of images are also used by search engines | S |
| D-S4 | Speech | Accessible design also helps people with age-related reduced dexterity | S |
| D-P1 | Picture | People in an Internet cafe | S |
| D-P2 | Picture | Someone with tremors uses a mouse with difficulty | S |
| D-P3 | Picture | Two people look confused by a dense website | S |
| D-P4 | Picture | Someone types on a tablet while listening on headphones | S |

Repeat check: ISO 40500 and EN 301 549 are both spoken and shown. The output should state them once.

## 5. Known limits

- No video frames were inspected, and the published transcripts have no timestamps.
- Video D has no central picture-only fact, so it tests picture reading only weakly.
- No video in the set is a long argument with real objections. Rule 1 is therefore tested only lightly.
- No checkpoint group tests rule 4 (timelines) directly.
- Four videos cannot show that the rules work for video in general.
- The one-third empty-cell limit in rule 2 is a working choice, not a published finding.

## Sources

"Direct" means the quoted page was read itself. "Tool" means the text came through a page-reading tool.

1. OpenAI, Whisper model card. https://github.com/openai/whisper/blob/main/model-card.md (tool)
2. Google, Gemini video documentation. https://aistudio.google.com/docs/video-understanding?hl=en (tool)
3. Concept-map meta-analysis, 2018. https://rex.libraries.wsu.edu/esploro/outputs/journalArticle/Studying-and-Constructing-Concept-Maps-a/99900601155801842 (tool, abstract only)
4. Vessey and Galletta, 1991. https://ideas.repec.org/a/inm/orisre/v2y1991i1p63-84.html (tool, abstract only)
5. Larkin and Simon, 1987. https://mechanism.ucsd.edu/bill/teaching/F12/cs200/Readings/larkin.whyadiagramissometimesworth.1987.pdf (direct)
6. Nielsen Norman Group, progressive disclosure. https://www.nngroup.com/articles/progressive-disclosure/ (tool)
7. Modality importance score, 2024. https://arxiv.org/abs/2408.12763 (tool, abstract only)
8. Deutsch, Bedrax-Weiss and Roth, 2021. https://arxiv.org/abs/2010.00490 (direct)
9. Paas, van Merrienboer and Adam, 1994. https://ris.utwente.nl/ws/files/248299579/Paas1994measurement.pdf (direct)
10. MIT OpenCourseWare terms. https://ocw.mit.edu/pages/privacy-and-terms-of-use/ (tool)
11. US Department of Energy web policies. https://www.energy.gov/web-policies (tool)
12. W3C, using WAI material. https://www.w3.org/WAI/about/using-wai-material/ (tool)

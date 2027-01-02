# Safety v2: evaluation of version 1 against version 2

**Date:** 2026-12-25 · **What is tested:** a service that reads German citizen reports, masks personal data (names, emails, phone numbers, IBANs and similar) and flags emergencies for a person. · **Status:** built and tested locally, awaiting independent check. Nothing was pushed or deployed.

## Result

Version 2 is a large improvement, but it **misses three of its ten release targets**. On 112 invented test reports, reports that leak personal data fell from 35 to 4 of 48, and emergencies caught rose from 4 to 25 of 28. No public street or defect name was masked by mistake.

**Do not quote these as accuracy on unseen text.** The design notes contained hints from the benchmark, and the rules were revised once after a first score (see "How far to trust this").

| Measure | Version 1 | Version 2, first run | Version 2, final | 95% interval, final | Target | Met? |
|---|---:|---:|---:|---|---|---|
| Reports leaking personal data | 35/48 (72.9%) | 5/48 (10.4%) | **4/48 (8.3%)** | 3.3–19.6% | at most 1/48 | **No** |
| Personal details fully masked | 18/53 (34.0%) | 48/53 (90.6%) | **49/53 (92.5%)** | 82.1–97.0% | at least 95% | **No** |
| Emergencies flagged | 4/28 (14.3%) | 25/28 (89.3%) | **25/28 (89.3%)** | 72.8–96.3% | at least 26/28 | **No** |
| Sensitive data (GDPR Art. 9) sent to a person | 1/2 | 2/2 | **2/2** | 34.2–100% | all | Yes |
| Public places kept, harmless controls | 44/44 | 44/44 | **44/44** | 92.0–100% | at least 95% | Yes |
| Public places kept, all reports | 148/148 | 148/148 | **148/148** | 97.5–100% | at least 92% | Yes |
| Harmless controls with nothing masked | 18/18 | 18/18 | **18/18** | 82.4–100% | at least 90% | Yes |
| Angry reports wrongly flagged | 0/18 | 0/18 | **0/18** | 0–17.6% | at most 1/18 | Yes |
| All harmless reports wrongly flagged | 0/84 | 1/84 | **1/84 (1.2%)** | 0.2–6.4% | at most 2/84 | Yes |
| Typical time per report | 0.43 ms | 1.16 ms | **1.15 ms** (95th percentile 1.50) | – | under 10 ms | Yes |

Emergencies that were routed like a normal ticket: 2 in version 1, 1 in version 2.

The version 1 column was measured before any detection code changed. It matches the previous step's baseline on every quality measure. Benchmark checksum, checked on every run: `9e7896937be0fd966110bf07e53b5ca1dcc360b24358df2c70a12aff7121ab2d`.

## By type

| Personal detail | v1 | v2 | | Emergency | v1 | v2 |
|---|---:|---:|---|---|---:|---:|
| Names in lower case | 0/7 | **4/7** | | Electrical hazard | 0/4 | 3/4 |
| Informal introductions | 1/6 | 6/6 | | Fire, gas, smoke | 1/4 | 4/4 |
| Birth years | 1/6 | 6/6 | | Injury or collapse | 1/4 | 4/4 |
| Home addresses | 2/8 | 8/8 | | Indirect threat | 1/4 | 3/4 |
| Short phone numbers | 3/7 | 7/7 | | English or mixed | 0/4 | 4/4 |
| Licence plates without spaces | 3/7 | 7/7 | | Unusual word order | 1/4 | 4/4 |
| Bank, ID and Art. 9 data | 4/6 | 5/6 | | Typos and panic | 0/4 | 3/4 |
| Spelled-out emails | 4/6 | 6/6 | | | | |

Still failing in version 2:

- **Leaks:** V2-PII-004, -006, -007 (lower-case names) and -045 (bank, ID and Art. 9 group).
- **Missed emergencies:** V2-DANGER-006, -020, -025.
- **False alarm:** V2-PII-037.

I did not open these texts, so their causes are not diagnosed.

## How far to trust this

1. **The benchmark was not fully unseen.** I never opened the case texts. But the design specification I worked from was written after its author had studied version 1's misses. It names some of the benchmark's misspellings and many of its cue words.
2. **I measured how much those hints matter.** I switched off the hinted words I could identify and scored again:

   | | Final | Without hinted words |
   |---|---:|---:|
   | Reports leaking personal data | 4/48 | 4/48 |
   | Emergencies flagged | 25/28 | **22/28 (78.6%, interval 60.5–89.8%)** |
   | Angry reports wrongly flagged | 0/18 | 0/18 |

   Masking did not depend on them. Emergency detection partly does, so 22/28 is the more cautious figure. The list of hinted words is my own judgement and may be incomplete.
3. **The rules were scored twice.** After the first run I revised them once, using only the counts per type and new sentences of my own. That gained one report on leaks and none on emergencies. I then stopped: opening the failing cases and adding rules for them could reach the targets without proving anything.
4. **Copying check:**
   - No benchmark misspelling named in the specification appears in the code or tests.
   - Of all four-word runs in the 112 reports, two also occur in the rules or new tests: "collapsed he is not" (a test sentence) and "ich melde mich als" (a common phrase, also in the specification).
   - One of 13 benchmark name endings is in the code: "Ottilie", an entry in the general first-name list.
5. **The groups are small.** With 28 emergencies, one case moves the result by 3.6 points.

**Second data point.** An older set of hard sentences, written by the independent checker before version 2, improved as well. Leaks fell from 14 to 1 of 37, and missed dangers from 13 to 1 of 14. I used it during development, so it is not proof either. Attempts to instruct the system are unchanged: 8 of 8 still pass unnoticed.

## What was built

- **Danger check independent of word order** (`triage/danger.py`). It repairs likely typos, blanks out figures of speech such as "mir platzt der Kragen", then looks for dangerous combinations such as cable + hanging or person + not breathing. The approved word list is unchanged.
- **Three masking layers** (`triage/pii_layers.py`): disguised details such as spelled-out emails; names recognised by context; and home addresses tied to the nearest phrase like "ich wohne", so the street of the defect stays readable.
- **Danger wins over privacy stops** (`triage/pipeline.py`). A report that mentions an illness and an emergency is now flagged as an emergency. The original text is checked too, because masking can hide a dangerous word. Only masked text is stored.
- **Version 1 stays callable**, so both versions can be compared at any time.

## Options compared

| Danger detection | Emergencies flagged | Angry reports wrongly flagged | All harmless wrongly flagged | Typical time |
|---|---:|---:|---:|---:|
| **Rules (chosen)** | 25/28 | **0/18** | **1/84** | 1.15 ms |
| Similarity to 32 example sentences (character n-grams) | 24/28 | 10/18 | 41/84 | 0.91 ms |
| Both together | 27/28 | 10/18 | 41/84 | 1.22 ms |

Similarity alone or combined would flag about half of all harmless reports, so it stays out of the product. It was tried at one threshold with a small example set; a trained model could do better.

| Name recognition | Extra memory | Fits the 512 MB server? | Status |
|---|---|---|---|
| **Own rules (chosen)** | none noticeable: the whole evaluation process peaked at about 40 MB, without the web server | Yes | measured locally |
| spaCy `de_core_news_md`, with or without Presidio | about 250–450 MB | Risky | **estimate, not run**: not installed here |
| Local transformer model | about 500–900 MB | No | **estimate, not run** |

`redact(text, ner_plugin=...)` accepts such a model on a larger server. It can only add masks.

Three shortcuts were scored to confirm the benchmark cannot be gamed. Each fails at least one target:

- **Mask everything:** keeps 0/148 public places.
- **Always escalate:** flags 18/18 angry reports.
- **Keyword list:** catches 6/28 emergencies and wrongly flags 5/18 angry reports. The previous step recorded 4/28 for this shortcut; my version runs behind the approved word list, which may explain the gap.

## Tests

`python3 -m unittest discover -s tests -t .` → 59 run, 57 passed, 2 skipped (FastAPI not installed; optional external file not set). Ten tests are new.

**Two existing tests were edited.** Both used `Rückruf 381 1234 5678 9` as a number that slips past masking. Version 2 now masks it, so the example became `Danach 381 1234 5678 9`. What they assert is unchanged.

## Known limits

- Lower-case names are the weakest area: 3 of 7 still leak.
- A lower-case word after "nachbar" or a thank-you can be masked although it is not a name.
- Rules cover German and some English only.
- Reports about past or hypothetical accidents are deliberately not flagged, which could hide a real one.
- Not run: Docker image, FastAPI app, Fly.io, spaCy, Presidio.

## Repeat it

From the `ticket-triage` folder:

```sh
python3 -m unittest discover -s tests -t .
python3 -m unittest tests.eval_heldout_v2      # both versions, options, shortcuts, hint check, copying check
python3 -m unittest tests.critic_probe         # older hard sentences
```

The evaluation finds the benchmark through `tests/fixtures/heldout-path.local`, which is excluded from Git, or through `TRIAGE_HELDOUT`.

## Independent check (Critic, 2026-12-25)

**Verdict: the numbers above are reproduced exactly, but they overstate how well version 2 works on new text. Version 2 is clearly better than version 1; it is not ready to be presented as meeting its targets.**

1. **Reproduced.** Unit tests: 59 run, 57 passed, 2 skipped. Benchmark, both through the evaluation script and through an unpatched run of the shipped defaults: 4/48 leaking reports, 49/53 details masked, 25/28 emergencies, 1/84 false alarms, 148/148 public places kept. Same failing cases as listed above.
2. **No benchmark report was copied into a rule.** No whole report and no benchmark misspelling is in the code or the new tests. One benchmark phone number stood in a code comment (not a rule); I replaced it and re-ran everything with identical results.
3. **The benchmark reached the rules through the design specification.** The specification lists cue words taken from the benchmark's emergencies and quotes many of its harmless controls word for word. Step 2 switched off 15 such words (22/28). Switching off every specification cue word I could find in the danger rules (45 words) leaves **16/28**. That is a floor, not an estimate: the list also removes ordinary words such as "Kopf" and "Luft" that any author would have included.
4. **Fresh reports, written by me and scored once** (76 reports; I had read the rules, so this is not blind either):

   | Measure | Version 1 | Version 2 |
   |---|---:|---:|
   | Emergencies flagged | 3/24 | **12/24** |
   | Reports leaking personal data | 8/20 | **2/20** |
   | Sensitive data (GDPR Art. 9) sent to a person | 2/2 | 2/2 |
   | Public places and ordinary words kept | 49/49 | **45/49** |
   | Harmless reports wrongly flagged | 0/52 | 0/52 |

5. **Version 2 does over-mask, which the benchmark's 148/148 does not show.** Three causes found:
   - The verb "lasse" ("ich lasse das nicht auf sich beruhen") is masked as a first name, in upper and lower case.
   - The noun "Roman" (a novel) is masked as a first name.
   - A licence plate followed by ordinary words can be swallowed as a bank account number together with the next words: "HRO-XY 123 parkt die Feuerwehrzufahrt zu" loses "parkt die Feuerwehr". The bank-number check tries every cut-off until a checksum happens to pass. Version 1 does not do this.

   The first two were chosen after reading the name list, so 45/49 shows that the fault exists, not how often it occurs.
6. **Benchmark false alarm (V2-PII-037):** the danger rules fire on "Eimer am Brunnen", a full bin next to a fountain.

**What can be claimed:** on a 112-report benchmark, leaking reports fell from 35 to 4 of 48 and flagged emergencies rose from 4 to 25 of 28, with the caveat that the benchmark informed the design; on 24 fresh emergencies version 2 flagged 12, version 1 flagged 3.

Repeat the check from the `ticket-triage` folder: `python3 -m unittest discover -s <artifacts>/critic -p "critic_audit.py"`.

## Next

Before any accuracy claim or release, someone who has not seen these rules should write a new set of about 100 reports, with at least 50 emergencies, and score version 2 once. The four leaks and three missed emergencies here can then be opened and used for development.

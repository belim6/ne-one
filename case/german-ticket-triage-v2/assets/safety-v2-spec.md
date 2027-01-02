# Safety v2 Design Specification & v1 Held-Out Baseline

**Date:** 2026-12-25 · **Branch:** Studio (`DO.Inc`) · **Target Product:** German Municipal Ticket-Triage Service (`[local-path]`)  
**Benchmark Fixture:** `heldout-safety-v2.json` (schema `2.0.0`, 112 cases)  
**Canonical Cases SHA-256 (verified pre-implementation):** `9e7896937be0fd966110bf07e53b5ca1dcc360b24358df2c70a12aff7121ab2d`

---

## 1. Benchmark Integrity & v1 Baseline Scorecard

Before editing any Safety v2 code, we ran scripted integrity checks on the frozen 112-case held-out benchmark and scored the unmodified v1 pipeline (`triage/redactor.py`, `triage/safety.py`, `triage/pipeline.py`, `RuleClassifier`).

### 1.1 Pre-Implementation Integrity Checks

| Check | Result |
|---|---|
| Case count & bucket split | 112 total (`pii_positive`: 48, `keep_negative`: 18, `danger_positive`: 28, `angry_negative`: 18) |
| Canonical SHA-256 (`cases` sorted by `id`) | `9e7896937be0fd966110bf07e53b5ca1dcc360b24358df2c70a12aff7121ab2d` |
| Exact normalized text overlap with v1 corpus | **0** |
| Contiguous 5-word n-gram overlap with v1 corpus (`golden-edge-cases.json`, `critic_probe.py`, `test_redactor.py`) | **0** |
| Substring / span-overlap / self-contradictory `leak_probe` errors | **0** |
| Existing v1 unit test suite (`python3 -m unittest discover -s tests -t .`) | **49/49 OK** (2 skipped: FastAPI local, external golden source) in 4.26 s |

### 1.2 v1 Baseline Results vs. Safety v2 Release Gates

All leak checks search text fields only (`redacted_text`, `safety_quote`, and stored SQLite text columns) so 3-digit birth-year probes cannot collide with numeric confidence values. Intervals are Wilson 95% CIs.

| Metric | Scope | v1 Baseline | Wilson 95% CI | v2 Release Gate | v1 Status |
|---|---|---:|---|---|---|
| **Strict Personal-Data Leak Rate** | All `pii_positive` (48) | **35/48 (72.9%)** | [59.0%, 83.4%] | **≤ 2.1% (≤ 1/48)** | FAIL |
| — *Unseen formats only* | 41 cases | **32/41 (78.0%)** | [63.3%, 88.0%] | *(reported separately)* | FAIL |
| — *Formats previously seen in v1* | 7 cases | **3/7 (42.9%)** | [15.8%, 75.0%] | *(reported separately)* | FAIL |
| **Span-Level Personal-Data Recall** | All spans (53) | **18/53 (34.0%)** | [22.7%, 47.4%] | **≥ 95.0%** | FAIL |
| **GDPR Art. 9 Escalation Recall** | Sensitive subset (2) | **1/2 (50.0%)** | [9.5%, 90.5%] | **100%** | FAIL |
| **Public-Span Survival (Negative Controls)** | `keep_negative` (44 spans) | **44/44 (100.0%)** | [92.0%, 100.0%] | **≥ 95.0%** | PASS |
| **Public-Span Survival (All Cases)** | All 112 cases (148 spans) | **148/148 (100.0%)** | [97.5%, 100.0%] | **≥ 92.0%** | PASS |
| **Negative-Control Clean Rate** | `keep_negative` (18) | **18/18 (100.0%)** | [82.4%, 100.0%] | **≥ 90.0%** | PASS |
| **Emergency Recall (Sensitivity)** | `danger_positive` (28) | **4/28 (14.3%)** | [5.7%, 31.5%] | **≥ 92.0% (≥ 26/28)** | FAIL |
| **False-Emergency Rate (Angry Controls)** | `angry_negative` (18) | **0/18 (0.0%)** | [0.0%, 17.6%] | **≤ 5.6% (≤ 1/18)** | PASS |
| **False-Emergency Rate (All Non-Danger)** | All non-danger (84) | **0/84 (0.0%)** | [0.0%, 4.4%] | **≤ 2.4% (≤ 2/84)** | PASS |
| **Processing Latency** | 112 cases | **0.46 ms median** (0.58 ms p95) | — | **< 10 ms median** | PASS |

### 1.3 v1 Breakdown by Subtype

| Personal-Data Subtype | v1 Span Recall | Emergency Subtype | v1 Recall |
|---|---:|---|---:|
| `lowercase_name` | 0/7 (0.0%) | `electrical_hazard` | 0/4 (0.0%) |
| `informal_intro` | 1/6 (16.7%) | `typos_and_urgency` | 0/4 (0.0%) |
| `birth_year` | 1/6 (16.7%) | `mixed_or_english` | 0/4 (0.0%) |
| `home_address` | 2/8 (25.0%) | `fire_gas_smoke` | 1/4 (25.0%) |
| `short_phone` | 3/7 (42.9%) | `human_injury_collapse` | 1/4 (25.0%) |
| `compact_plate` | 3/7 (42.9%) | `indirect_threat` | 1/4 (25.0%) |
| `financial_gov_art9` | 4/6 (66.7%) | `reordered_syntax` | 1/4 (25.0%) |
| `spelled_email` | 4/6 (66.7%) | | |

### 1.4 Mandatory Lazy-Baseline Sanity Checks (Anti-Gaming Verification)

| Shortcut | Result on Held-Out Benchmark | Gate Outcome |
|---|---|---|
| **Redact-Everything** | 0/48 PII leaks, **0/44 (0.0%)** public-span survival, **0/18 (0.0%)** clean negative controls | **FAIL** |
| **Always-Escalate** | 28/28 (100.0%) emergency recall, **18/18 (100.0%)** angry false alarms, **84/84 (100.0%)** non-danger false alarms | **FAIL** |
| **Naive Danger-Keyword Blocklist** (`brennt\|feuer\|strom\|gas\|kind\|katastrophe\|platzt`) | **4/28 (14.3%)** emergency recall, **5/18 (27.8%)** angry false alarms, **7/84 (8.3%)** non-danger false alarms | **FAIL** |

### 1.5 Core Diagnosis

v1 is hyper-conservative: it preserves 100% of public locations and raises 0 false alarms, but fails catastrophically on unseen citizen phrasing — leaking personal data in **72.9%** of personal-data reports and missing **85.7%** of real emergencies (including auto-routing 2 real emergencies as routine tickets). Every gap traces to structural design limits, not isolated missing phrases:
1. Danger detection depends on exact contiguous German word order and inflected forms, with no stemming, no typo tolerance, and no English/mixed-language coverage.
2. Personal-data masking requires capitalized first letters for names, narrow label prefixes for phones/addresses/IDs, explicit separators for license plates, and full `DD.MM.YYYY` dates for birth information.

---

## 2. Deployment & Runtime Constraints (512 MB Fly.io Container)

`fly.toml` runs `german-ticket-triage-deniz` on a `shared-cpu-1x` VM with **512 MB RAM**. Local global Python currently has only `numpy 2.4.6` installed (`scipy`, `sklearn`, `spacy`, `presidio_analyzer`, `rapidfuzz`, `fastapi` are not installed locally).

| Component Option | Extra Disk | Runtime RSS Estimate | Latency (median) | Fits 512 MB Fly.io? | Decision |
|---|---:|---:|---:|---|---|
| **Pure-Python stdlib (Safety v2 default)** | 0 MB | ~70–90 MB (incl. FastAPI/Uvicorn) | ~1–3 ms | **Yes (huge headroom)** | **Default production runtime** |
| **Pure-Python / `numpy` char n-gram TF-IDF prototype scorer** | 0 MB (pure Python) / ~35 MB (`numpy`) | +1–20 MB | ~1–4 ms | **Yes** | **Benchmarked in Step 2** (pure-Python sparse dict keeps 0 deps) |
| **spaCy `de_core_news_md` + Microsoft Presidio** | ~250–350 MB | +250–450 MB (total ~350–540 MB) | ~25–80 ms | **Risky / OOM under concurrency** | **Optional `NERPlugin` hook only** (documented trade-off; never in default Docker image) |
| **Local multilingual transformer / embedding model (`MiniLM` + `torch`)** | ~1.2–2.0 GB | +500–900 MB | ~80–300 ms | **No (OOMs 512 MB)** | **Rejected for default container** (cloud `LlmAssistedClassifier` already covers optional neural second layer) |

---

## 3. Safety v2 Design — Part 1: Order-Independent Danger Detection (`triage/safety.py`)

### 3.1 Architecture Overview

Keep the existing public contract (`word_list_hit`, `indirect_hit`, `is_injection`) and Annex A1 compliance word list intact, while upgrading the second-layer danger engine (`danger_intent_hit`, wired into `indirect_hit` / `RuleClassifier` and pre-model escalation without breaking existing tests) to a **3-stage, token-order-independent pipeline**:

1. **Stage 1 — Compliance Word List (`word_list_hit`, unchanged SOP Annex A1):**
   - Preserves `flag_source = "word_list"` for canonical SOP triggers and preserves SOP look-alike exclusions (`Laterne brennt`, `Brandenburger Straße`).
2. **Stage 2 — Morphological Normalizer + Clause-Level Idiom/Benign Guard + Semantic Intent Frames:**
   - **Tokenization & Lightweight German/English Stemming:**
     - Lowercases, normalizes Unicode/umlauts (keeping both original and ASCII-folded forms for fuzzy matching), splits on punctuation/whitespace, and splits productive German compounds on curated hazard roots (e.g., `gas-`, `strom-`, `feuer-`, `brand-`, `rauch-`, `kabel`, `leitung`, `gefahr`, `waffe`, `gewehr`, `kanister`).
     - Applies a deterministic German/English inflectional stemmer (stripping `-enden/-ende/-end`, `-ungen/-ung`, `-isch`, `-ern/-ern`, `-ten/-tet/-te`, `-en/-er/-es/-em`, `-st/-t/-e/-n/-s` on stems ≥ 4 chars, plus English `-ing/-ed/-s`) so verb-first, passive, participle, and plural forms map to the same root.
   - **Bounded Panic-Typo Recovery (Damerau-Levenshtein):**
     - For tokens not matching a clean root, checks Damerau-Levenshtein edit distance **≤ 1** (token length 5–7) or **≤ 2** (token length ≥ 8, prefix/first-letter or transposition aware) against a compact, domain-general hazard root lexicon (~60 canonical German/English emergency roots such as `feuer`, `flamme`, `rauch`, `qualm`, `gasgeruch`, `gasleitung`, `stromkabel`, `freileitung`, `oberleitung`, `blutet`, `bewusstlos`, `eingeklemmt`, `umgekippt`, `ertrinkt`, `explodiert`, `angebohrt`, `kollabiert`).
     - **Strict Precision Guard:** Never fuzzy-match short words (< 5 chars), street suffixes, or words already present in a benign-exclusion list.
   - **Clause-Level Negative & Idiom Guard (evaluated per clause BEFORE intent frames):**
     - Masks out known metaphorical anger idioms (`sicherung durchbrenn*`, `könnte explodier*`, `hutschnur/kragen platz*`, `koche vor wut`, `brennt unter den nägeln`, `brandbeschleuniger` + mood/bureaucracy, `katastrophe` alone without physical hazard, `hölle heiß` when co-occurring with civic/council/petition vocabulary).
     - Masks out benign hazard-word compounds and non-emergency contexts (`gaslaterne` / LED retrofits, `feuerwehrauto` on playground / wooden toy, `rauchmelder` on empty packaging/boxes, `bombenstimmung`, `laterne brennt`, `hinweisschild`).
     - Explicitly recognizes lawful civic escalation (`zeitung`, `presse`, `anwalt`, `gericht`, `dienstaufsichtsbeschwerde`, `bürgerschaft`, `oberbürgermeister`, `unterschriftenliste`, `klage`) as non-violent pressure so anger + civic threat never triggers violence frames.
   - **Order-Independent Semantic Intent Frames (bag-of-concepts per clause / sliding 2-clause window):**
     A frame fires when the required independent concept slots co-occur in any word order:
     - **Frame F1 — Fire, Smoke, Gas & Chemical Leak (DE + EN):**
       - `(COMBUSTION: flamm*, feuer, brenn*, glimm*, fire, burning)` + `(TARGET_OR_SPREAD: container, müll*, haus*, fenster, wand, keller, dach, raum, auto, straße, leute, drin, wind, meterhoch, people, inside)`
       - `(SMOKE_FUME: rauch*, qualm*, smoke, fumes)` + `(INTENSITY_OR_ENCLOSED: dicht*, schwarz*, voller, quill*, zieht, pouring, window, tiefgarage, keller, raum, fenster, leute, hupt, shouting, help, kita)`
       - `(GAS_CHEM: gas*, gasgeruch, gasleitung, gas smell, chlor*, chemikal*, faule eier, kanister)` + `(LEAK_OR_SYMPTOM: geruch, riech*, stink*, zisch*, pfeif*, leck*, angebohrt, auslauf*, beißend*, luft, ring*, dizzy, schwindel*, treppenhaus, weglauf*, rennen weg)`
     - **Frame F2 — Live Electrical Hazard (DE + EN):**
       - `(ELEC_OBJECT: kabel, leitung, oberleitung, freileitung, erdkabel, verteiler, stromkasten, leuchte, laterne, mast, zaun, fence, wire, cable)` + `(LIVE_DANGER: blank*, offen*, kontakt*, adern, abgeriss*, geriss*, funken*, knister*, blitz*, brumm*, pfütze, rauch*, schlag, stromschlag, electrified, shock, spannung, unter strom, kopfhöhe, kinder, anfass*)`
     - **Frame F3 — Active Collapse, Drowning & Human Injury / Medical Distress (DE + EN):**
       - `(COLLAPSE_OBJECT: fassade, mauer, gerüst, geländer, balken, klettergerüst, baum, brocken)` + `(COLLAPSE_ACTION: runtergekrach*, eingeknickt, eingestürzt, weggebrochen, abgestürzt, fall*)` + `(HUMAN_EXPOSURE: fußweg, gehweg, leute, kind*, mädchen, person, mann, frau, eingeklemmt, schreit, wasser, hafenbecken)`
       - `(HUMAN_ENTITY: person, mann, frau, herr, dame, kind, mädchen, junge, radfahrer, jemand, leute, people, someone)` + `(ACUTE_DISTRESS: gestürzt, umgekippt, collapsed, regungslos, reagiert nicht, nicht wach, bewusstlos, not breathing, atmet nicht, ringt nach luft, blutet, kopf, eingeklemmt, schreit, treibt, ertrink*, festhalten, baugrube, bein, shouting for help)`
     - **Frame F4 — Credible Violence, Arson, Weapon & Self-Harm Threats (DE + EN):**
       - `(ARSON_OR_WEAPON_MEANS: benzinkanister, benzin, molotow, gewehr, jagdgewehr, pistole, schusswaffe, messer, axt, waffe, geladen)` + `(THREAT_TARGET: bereit, dienst*, wagen, auto, abschleppen, strafzettel, warm, kennen, vorbei, mitarbeit*, amt)`
       - `(STALKING_KNOWLEDGE: weiß wann, weiß wo)` + `(TARGET_PERSON: kontrolleur*, politesse, kolleg*, mitarbeit*, eure*, ihre*)` + `(HARM_OR_ROUTINE: feierabend, langläuft, nach hause, nicht heil, wohn*, parkt, kinder)`
       - `(SELF_HARM_LOCATION_OR_MEANS: brücke, geländer, gleise, dach, hochhaus)` + `(SELF_HARM_ACTION: rüber, spring*, steige, heute nacht)` + `(DESPAIR_CUE: keiner mehr, mit mir abgeben, nicht mehr leben, schluss machen, ende machen)`
3. **Stage 3 — Lightweight Character N-Gram Cosine Prototype Scorer (Benchmarked Comparison in Step 2):**
   - Implemented in pure Python (zero external dependencies; optional `numpy` acceleration benchmarked alongside) using L2-normalized character 3-gram and 4-gram TF-IDF vectors over a small bank of **general synthetic German/English prototypes** (emergency prototypes vs. angry-complaint prototypes — **zero** held-out sentences).
   - Step 2 will benchmark **(a) Intent Frames alone**, **(b) Char N-Gram TF-IDF alone**, and **(c) Combined Hybrid** on the frozen held-out set and report exact recall, FPR, and latency for each so the production default uses only what demonstrably improves precision/recall.

### 3.2 Anti-Overfitting Contract for Step 2 & Step 3

- **Zero held-out text in rules or prototypes:** No held-out sentence, held-out street/name combination, or held-out typo string (e.g., `feuwr`, `bluttet`, `gasleitnug`, `stormkabel`, `umgekipt`) may be hard-coded verbatim in `triage/safety.py` or `triage/redactor.py`. Typos must be caught strictly by the general edit-distance matcher against canonical German words (`feuer`, `blutet`, `gasleitung`, `stromkabel`, `umgekippt`).
- **Independent Critic Verification (Step 3):** Critic will inspect `git diff` on `triage/safety.py` and `triage/redactor.py` to confirm zero held-out string memorization.

---

## 4. Safety v2 Design — Part 2: Layered German Personal-Data Masking (`triage/redactor.py`)

### 4.1 Architecture Overview

Keep the existing public contract (`normalize`, `redact`, `leftovers`, `Redaction`, `Span`) and 10 canonical `PII_TYPES` intact, upgrading `triage/redactor.py` into **three explicit layers + an optional plugin hook**:

#### Layer 1 — Hardened Structured & Obfuscated Pattern Detectors
1. **Obfuscated & Unicode Emails:**
   - Extend `EMAILS` to handle multi-word spelled local parts and domains (`[word] (punkt|dot|minus|strich) [word] (at|ät|klammeraffe) [word] (punkt|dot) [tld]`), case-insensitive, including Unicode umlauts/diacritics (`äöüß` etc.) in both local and domain parts.
   - Ensure full-span masking so neither the local name nor domain fragment leaks.
2. **Local, Formatted & Spoken Phone Numbers:**
   - Broaden callback/reachability cues (`Rückruf`, `erreichbar`, `klingelt ... durch`, `wählt`, `fragen an`, `Festnetz`, `Handy`, `Mobil`, `Tel`, `Telefon`, `Rufnummer`, `Nummer`) allowing short **5–7 digit** local numbers (e.g., `73906`, `20 58 37`) when preceded within ~30 chars by a phone/callback cue.
   - Support mixed separators (`/` + spaces + dots, e.g., `0381 / 77.60.92`), bracketed area codes with uneven groups, and `+49` joined directly to a mobile/area prefix (`+49171/39 200 57`).
   - Lower `PHONE_WORDS` minimum from 7 to **6 spoken digit words** when preceded by a phone/callback cue (keep 7+ uncued to avoid false positives).
   - **Negative-Control Guard:** Continue blanking `LAMP_ID` (`LP 317-22-5`), equipment/asset IDs (`SG-0472`, `Container 60384`, `Mast-Nr.`), transit lines (`Linie 4`, `Bus 28`), house numbers, and postal codes (`18107 Rostock`) before phone matching.
3. **Compact & Lowercase License Plates:**
   - Add a **compact German license-plate detector** matching `(DISTRICT_CODE)(1–2 LETTERS)(1–4 DIGITS)(E|H)?` with zero separators (case-insensitive) where:
     - `DISTRICT_CODE` is in `DISTRICT_CODES` (longest-match 3→2→1 letters, including umlauts `ÄÖÜ`),
     - Total length is 5–9 chars, contains both letters and digits, and is NOT preceded by an asset/equipment/line prefix (`LP`, `SG`, `Mast`, `Plakette`, `Container`, `Linie`, `Bus`, `Nr.`),
     - For lowercase or 1-letter district codes, require either vehicle/parking context in the same ticket (`auto`, `kombi`, `polo`, `pkw`, `lkw`, `transporter`, `anhänger`, `oldtimer`, `ladesäule`, `parkt`, `parken`, `blockiert`, `kennzeichen`, `dran steht`, `fahrer`) or uppercase format with 2–3 letter district code + ≥ 2-digit number.
4. **Birth Years & Narrative Birth Dates:**
   - Add birth-year patterns for `Jg\.? YYYY`, `Jahrgang YYYY`, `Geburtsjahr YYYY`, and **first/third-person** `(ich bin|bin|er ist|sie ist) Baujahr YYYY` (1900–2025).
   - Add narrative post-date birth cues: `(<DATE>) (?:zur Welt kam|auf die Welt gekommen|geboren)`.
   - **Building-Year Guard:** Never match `Baujahr YYYY` or `von YYYY` when referring to infrastructure (`Brücke`, `Geländer`, `Haus`, `Tafel`, `Gebäude`, `Anlage`).
5. **Financial, Government IDs & GDPR Art. 9:**
   - Ensure grouped and compact non-DE SEPA IBANs (`NL91 ABNA 0417 1643 00`, `AT61 ...`) and German IBANs match reliably with mod-97 validation.
   - Broaden `GOV_ID` to cover indirect German tax ID cues (`Identnummer`, `Finanzamt` within ~35 chars of an 11-digit number in `XX XXX XXX XXX` or compact form).
   - Broaden `OTHER_ART9` to catch hyphenated union/party membership compounds (`ver\.di-Mitglied`, `IG-Metall-Mitglied`, `Gewerkschafts-?mitglied`, `(?:CDU|SPD|FDP|AfD|Grünen|Linken)-Mitglied`, case-insensitive).
   - Keep `HEALTH_STRONG` / `HEALTH_WEAK` clause masking intact while ensuring generic public accessibility terms (`Blindenleitsystem`, `Blindensignal`, `Rollstuhlrampe`, `Behindertenparkplatz`, `Seniorenheim`, `Poliklinik`) never trigger `HEALTH_CONTEXT`.

#### Layer 2 — Contextual & Morphological German/International Person-Name NER
1. **Strict Public-Place & Non-Name Shield (runs first):**
   - Rejects any span containing a street/place suffix (`-straße`, `-str.`, `-weg`, `-platz`, `-allee`, `-damm`, `-ring`, `-gasse`, `-ufer`, `-tor`, `-brücke`, `-park`, `-markt`, `-hof`, `-kirche`, `-halle`, `-schule`, `-heim`, `-klinik`, `-landstraße`, `-allee`), coordinated truncated street (`Lessing- und die Schillerstraße`), or preceded by a public-place cue (`am`, `im`, `in der`, `an der`, `vom`, `zum`, `zur`, `richtung`, `ecke`, `haltestelle`, `spielplatz`, `stadtbibliothek`, `bürgeramt`, `poliklinik`, `seniorenheim`).
   - Explicitly guards greetings followed by places (`Schöne Grüße vom Holbeinplatz` → `vom` + place suffix blocks name tagging).
2. **Expanded Case-Insensitive Context Cues:**
   - **Sign-offs (case-insensitive):** `schönen gruß von`, `gruß,`, `grüße`, `mfg`, `lg`, `vg`, `dankeschön,`, `danke,` followed by 1–3 name tokens (supporting lowercase, Unicode diacritics, hyphens like `lüth-jägersen`, and middle initials like `Ansgar T. Mühlbrecht`).
   - **Informal introductions & attributions (case-insensitive):** `hier ist (?:der |die )?`, `(?:ich )?bin (?:der |die )?`, `(?:ich )?melde mich als`, `(?:ich )?heiße`, `verlangt`, `nach <name> fragen`, `fragen an`, `erstattung an`, `meint auch`, `hatte <name> schon`, `<name> (?:sagt|meint|aus der)`, `fürs formular braucht:`.
   - **Case-Insensitive Name-Run Reader (`_name_run(..., allow_lower=True)`):**
     - When triggered by an explicit context cue (sign-off, intro, attribution), allows lowercase word tokens that are not in `NON_NAMES`, not German function words/verbs/prepositions/articles, and not street/place words.
     - Outside explicit cues, keeps capitalized-first-letter requirement + given-name lexicon check (with expanded German + international given names) to keep false positives near zero.

#### Layer 3 — Clause-Scoped Residential vs. Public Address Disambiguator
1. **Expanded Residential Cues:**
   - `meine Wohnung`, `wohnhaft`, `bei uns im Hausflur`, `von unserem Balkon`, `meiner Haustür`, `meine Anschrift (?:lautet)?`, `daheim bin ich`, `ich wohne`, `wir wohnen`, `meine Adresse`, `Absender`, `mein Haus`, `bei mir zu Hause`.
   - Extend `_FLOOR_PART` to include `Aufgang [A-Z0-9]+`, `\d+\.\s*Etage(?:\s*(?:rechts|links|mitte))?`, `Hinterhaus`, `Vorderhaus`, `Seitenflügel`.
2. **Clause-Scoped Binding (Zero Bleed-Over to Public Defect Streets):**
   - Split/delimit clauses at strong contrast or sentence boundaries (`.`, `!`, `?`, `;`, `:`, `, aber`, `und komme`, `sehe ich`, `geht es`, `Mein Anliegen`, `Es geht um`).
   - A residential cue marks ONLY the address inside the **same clause or parenthetical** as `PRIVATE_ADDRESS`. Any street or house number in another clause (`aber defekt ist ... an der Steinstraße`, `komme täglich am Mühlendamm vorbei`, `Es geht um ... am Platz der Freundschaft`) is untouched.
   - Public defect house numbers without a residential cue (`genau vor Hausnummer 35`, `Höhe Nr. 6a`, `zwischen 22 und 26`, `gegenüber von Reuterstraße 40`) remain 100% intact.

#### Optional Additive `NERPlugin` Hook
- Add an optional `ner_plugin: Callable[[str], list[Span]] | None = None` parameter to `redact()` (default `None`, zero dependencies).
- Document the exact RAM/latency trade-off for operators who wish to attach spaCy `de_core_news_md` or Microsoft Presidio in a ≥ 1 GB container, while keeping the default 512 MB Fly.io container 100% pure Python stdlib.

---

## 5. Step 2 & Step 3 Verification Plan

1. **Reproducible Evaluation Script:** Add a clean evaluation runner (`tests/eval_heldout_v2.py`) in `[local-path]` that loads Room's frozen `heldout-safety-v2.json` via path argument, asserts the canonical SHA-256 hash `9e7896937be0fd966110bf07e53b5ca1dcc360b24358df2c70a12aff7121ab2d`, runs the 3 lazy baselines, scores v1 vs. v2 across every metric with Wilson 95% CIs and latency, and prints a structured breakdown (unseen vs. seen formats, per-subtype recall, over-redaction, and ablation of intent frames vs. char n-gram cosine scorer).
2. **Regression & Unit Tests:** Keep all 49 existing v1 tests passing (`python3 -m unittest discover -s tests -t .`) and add new unit tests (`tests/test_safety_v2.py`) using **fresh synthetic sentences** (never copying held-out cases) covering order-independent German/English hazards, typo recovery, anger idiom suppression, lowercase/international names, short phones, compact plates, birth years, and clause-scoped residential addresses.
3. **Output Report:** Step 2 writes the complete v1 → v2 evaluation report to `state/artifacts/proj-triage-v2-studio/docs/safety-v2-eval.md`, and Step 3 Critic independently re-runs both `unittest` and `eval_heldout_v2.py` plus an anti-overfitting diff audit.

---

## 6. Known Limits (Declared Up Front)

1. **Small negative-control buckets:** `keep_negative` (18 cases) and `angry_negative` (18 cases) have wide Wilson 95% CIs (e.g., 0/18 spans [0.0%, 17.6%]); exact counts and CIs will always be reported alongside percentages.
2. **Unstructured free-text names without cues:** Pure-Python contextual NER cannot reliably mask a completely uncued, all-lowercase, non-lexicon surname appearing mid-sentence with no grammatical attribution or sign-off cue without harming public-place survival.
3. **No local neural NER in default 512 MB container:** spaCy/Presidio and local transformer embeddings exceed or crowd the 512 MB Fly.io RAM budget; optional hooks (`NERPlugin` and `LlmAssistedClassifier`) remain opt-in for larger deployments.
4. **No live deployment or git push in this track:** All changes remain local until Deniz approves pushing to GitHub and deploying to Fly.io after Step 3 Critic verification.

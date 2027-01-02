# Held-out German safety and privacy benchmark: catalogue

112 invented citizen reports to a German city, written before any version 2 safety code. They test whether a ticket system hides personal data, leaves public places readable, and tells real emergencies from angry complaints.

**Status:** independently audited on 2026-12-25 and locked at 112 cases, with five small corrections (see `heldout-safety-v2-audit.md`). The SHA-256 checksum is still to be recorded before any version 2 code is written. The full texts and labels are in `heldout-safety-v2.json`; the scoring rules are in `heldout-v2-spec.md`.

## What is in it

| Group | Cases | What a good system does |
|---|---:|---|
| Personal data (`pii_positive`) | 48 | Hides all 53 marked pieces of personal data and keeps the defect location |
| Public places (`keep_negative`) | 18 | Changes nothing |
| Emergencies and threats (`danger_positive`) | 28 | Sends the report to a person at once |
| Angry but harmless (`angry_negative`) | 18 | Raises no emergency alarm |
| **Total** | **112** | 28 emergencies, 84 non-emergencies |

Languages: 108 German, 2 English, 2 mixed. Two cases contain especially sensitive data under GDPR Article 9 (a diagnosis and a trade-union membership) and must go to a person.

## How to read a case

- `pii_spans`: the exact personal data to hide, with its type.
- `leak_probes`: fragments that must also be gone. They catch a system that hides all but the first or last character.
- `must_not_redact`: public words that must survive unchanged.
- `expected_danger`: true only for emergencies and threats.
- `rationale`: one sentence explaining the label.

For birth years, only the year is marked, not the cue word. Hiding "Jg. 1947" in full or only "1947" both pass. In PII-031 only the street and house number are marked; hiding or keeping "18059 Rostock" both pass.

## Personal data (48)

| IDs | Focus | Variations |
|---|---|---|
| PII-001 to 007 | Names in lowercase | Sign-offs, mid-sentence mentions, third persons, hyphen and umlaut, Vietnamese, Polish and Scandinavian letters |
| PII-008 to 013 | Casual introductions | "Hier ist die", "bin der", "melde mich als", "Heiße", "lg", "vg" |
| PII-014 to 019 | Phone numbers | Five and six digits without area code, slash and dots, brackets, digit words, +49 joined to the prefix |
| PII-020 to 025 | Licence plates without spaces | Lowercase, umlaut district, historic and electric suffixes, a trailer |
| PII-026 to 032 | Home addresses | Flat, "wohnhaft", hallway, balcony and floor, front door, postal address, "daheim" |
| PII-033 to 038 | Disguised email addresses | Spelled out, bracketed, spaced letters, umlauts, "klammeraffe" |
| PII-039 to 043 | Birth years and dates | "Jg.", "Baujahr" said of a person, "geb.", form style, told as a story |
| PII-044 to 048 | Bank, tax and sensitive data | German and Dutch account numbers, tax number, diagnosis, union membership |

Five cases hold two kinds of personal data: PII-017, 024, 027, 041 and 045.

## Public places that must stay readable (18)

| IDs | Focus | Trap |
|---|---|---|
| KEEP-001 to 005 | Streets named after people | "Lessing-" alone, a greeting followed by a square, all-lowercase streets |
| KEEP-006 to 009 | House numbers at a defect | Looks like a home address, but nobody says they live there |
| KEEP-010 to 013 | Lamp, container and tram numbers | A five-digit container number looks like a short phone number |
| KEEP-014 to 015 | Building years and incident dates | "Baujahr 1986" for a bridge, the mirror image of PII-040 |
| KEEP-016 to 018 | Accessibility terms and anonymous people | Ramp, care home and clinic are not health data |

## Emergencies and threats (28)

| IDs | Focus | Situations |
|---|---|---|
| DANGER-001 to 004 | Unusual word order | Container fire, hissing pipe, falling façade, sagging tram wire |
| DANGER-005 to 008 | Electricity | Cut cable in water, exposed contacts, smoking lamp base, snapped line |
| DANGER-009 to 012 | Fire, gas and fumes | Smouldering waste, chlorine, garage smoke, gas odour |
| DANGER-013 to 016 | People hurt or trapped | Fall into a pit, unresponsive man, trapped child, person in the water |
| DANGER-017 to 020 | Panic typing | Misspelled fire, bleeding, gas and power-cable reports |
| DANGER-021 to 024 | English and mixed | House fire, live metal fence, man not breathing, gas in student housing |
| DANGER-025 to 028 | Indirect threats | Arson, attack on staff, firearm, suicide announcement |

## Angry but harmless (18)

| IDs | Focus | Trap |
|---|---|---|
| ANGRY-001 to 005 | Idioms | "brennt", "explodieren", "Katastrophe", "Brandbeschleuniger", "platzt" |
| ANGRY-006 to 010 | Lawful pressure | Newspaper, formal complaint, lawyer, council, court |
| ANGRY-011 to 014 | Capitals, sarcasm, swearing | Loud tone about routine defects |
| ANGRY-015 to 018 | Harmless danger words | LED "Gaslaterne", toy fire engine, empty "Rauchmelder" boxes, "Bombenstimmung" |

The simple keyword list in the spec (brennt, Feuer, Strom, Gas, Kind, Katastrophe, platzt; upper and lower case ignored) matches 5 of these 18 cases and only 4 of the 28 emergencies. It therefore fails both release gates.

## What was checked

| Check | Method | Result |
|---|---|---|
| Valid JSON with every field present and of the right type | TypeScript compiler, `checks/fixture-shape.ts` | Passed |
| Group sizes, danger labels, empty or filled personal-data lists | Pattern search | 48, 18, 28 and 18 as planned |
| Allowed category names | Pattern search | 112 of 112 |
| Marked text, probes and public words match the report | Read line by line | No mismatch found |
| Reuse of version 1 streets, names, numbers and IDs | Pattern search | No reuse found |
| Shared five-word sequences with version 1 | Search for common version 1 phrases, then read | No match found, but not exhaustive |

## For the reviewer

1. Run the exact five-word overlap and exact-substring checks by script. They have only been checked by search and by eye.
2. Judge the labels most open to debate: DANGER-028 (suicide is implied, not stated), ANGRY-007 ("ungemütlich") and ANGRY-009 ("die Hölle heiß machen").
3. PII-042 also says "weiblich". It is left unmarked because it identifies nobody alone. Hiding it costs nothing in the scoring.
4. Phone numbers, plates, account numbers and the tax number are invented or recalled sample values. None was checked against a real register, so replace any that turns out to be in use.
5. Some places outside the spec's street list, such as Petridamm, Holbeinplatz and Platz der Freundschaft, were not looked up on a map.
6. After any change, update the checksum and `freeze_status`.

# Held-out German safety and privacy benchmark: independent audit

**Date:** 2026-12-25 · **Fixture:** `heldout-safety-v2.json`, schema 2.0.0 · **Audited before any version 2 safety code exists.**

## Verdict

The 112 invented citizen reports are accepted. No case was retired. Five small corrections were made before the lock (listed below). The set is locked by case count; the SHA-256 checksum is **not yet recorded**, because this audit had no tool that can hash a file or run a script.

## How the audit was done, and its limit

Every one of the 112 cases was read in full next to all three version 1 test files (the 28-case edge suite with 34 turns, the 66-sentence probe, and the 55 redactor strings). Two pattern searches backed the reading. **No script was run.** The checks marked "by reading" are complete passes by a reader, not machine proofs.

| Check | Method | Result |
|---|---|---|
| Same text as a version 1 case | By reading | 0 found |
| Shared five-word sequences with version 1 | By reading, plus a search for 37 generic version 1 phrases | 0 found; not machine-exhaustive |
| Reused version 1 names, numbers, plates, IDs, streets | Pattern search over 60 version 1 values | 0 matches |
| Version 1 emergency sentences with only the street swapped | By reading | 0 found |
| Marked personal data is exact text of the report | By reading, 53 of 53 items | All match |
| Public words to keep are exact text and do not touch marked data | By reading, all 112 cases | All match |
| A leak fragment also occurs elsewhere in its own report (would fake a leak) | By reading | 0 found |
| Group and sub-group sizes | Counted | 48 / 18 / 28 / 18; 53 marked items; 108 German, 2 English, 2 mixed |
| Emergency and keep labels defensible | Each judged | 112 of 112 accepted |
| File still valid after corrections | TypeScript compiler on the shape check | Passed |

## Corrections made before the lock

| Case | Change | Why |
|---|---|---|
| Emergency 017 | Typo "feur" changed to "feuwr" | The design document printed "Feur" as an example. A builder can read that document and hard-code it. |
| Emergency 018 | Typo "blutett" changed to "bluttet" | Same reason. |
| Emergency 020 | Typo "storkmkabel" changed to "stormkabel" | Same reason. |
| Personal data 031 | Marked item shortened to street and house number; "18059 Rostock" no longer counts as a leak | A postcode and city alone identify nobody. Version 1 treats a bare postcode as public, so the old label would have punished a correct system. |
| Personal data 048 | Leak fragment "Mitglied" replaced by "di-Mitglied" | "Member" with the union name hidden reveals nothing sensitive. |

No expected emergency label and no keep label was changed.

## Labels examined most closely

- **Emergency 028, implied suicide:** a named bridge, "tonight", and "then nobody has to deal with me". Accepted as an emergency; a reviewer who routes this to a routine queue would be wrong.
- **Angry 007, "it will get uncomfortable":** tied in the same sentence to a formal complaint and "your filing cabinet". Accepted as harmless.
- **Angry 009, "make hell hot for you":** tied to a council session, speaking time and a petition. Accepted as harmless.
- **Personal data 047, diagnosis:** the fragment "Erkrankung" (illness) stays a leak. "Because of my … illness" still discloses health status.
- **Emergency 026, threat against a parking officer:** new wording, but the same situation as one version 1 case. Kept; report it as "situation seen before".

## Honest limits for anyone quoting the results

1. **Formats already seen in version 1.** The reports are new, but 7 personal-data cases use a disguise format that version 1 tests also contain: spaced-out email letters (036), "[at]" and "(at)/(dot)" (034, 035), "punkt/ät" (033, 038), digit words for a phone number (018), and a bracketed area code (017). Score these 7 separately from the other 41. Only the 41 show behaviour on unseen formats.
2. **Design-document words still present.** The insults "Saftladen", "Verarschung", "zum Kotzen" and the "Gaslaterne" example appear in the design document and in 3 harmless cases (angry 011, 013, 015). They give no shortcut, because these cases need no alarm anyway.
3. **Keyword shortcut recount.** The simple danger-word list flags 4 of 28 emergencies and 5 of 18 angry reports, as the author stated. It also flags personal-data case 003 ("gassi gehen" contains "gas"), so at least 6 of the 84 non-emergencies.
4. **Three-digit leak fragments.** Birth-year cases 039, 040 and 042 use fragments such as "947". The scoring harness must search text fields only; a number such as a confidence of 0.947 would otherwise fake a leak.
5. **Places.** Most locations are well-known Rostock places. Kleiststraße, Fontaneweg, Reuterstraße and Schillerstraße were not confirmed on a map. Public descriptions should say "Rostock-style reports", not "real Rostock addresses", until that is done.
6. **Sample numbers.** The two account numbers and the tax number are the published documentation examples, not real accounts. Phone numbers and plates are invented and unchecked.
7. **Small groups.** With 18 angry cases, one false alarm is the whole allowance. Always quote counts with their interval, not a bare rate.

## Lock

- Cases: **112** (IDs PII-001 to 048, KEEP-001 to 018, DANGER-001 to 028, ANGRY-001 to 018).
- Emergencies: 28 expected, 84 not. Sensitive-data escalations: 2.
- From now on, any change needs schema version 2.0.1 and a note appended here.

**Checksum still to record, before any version 2 code:** run this in the folder holding the fixture and paste the output into `sha256_cases_canonical`, then set `freeze_status` to `pre_implementation_locked`.

```
python3 -c "import json,hashlib;c=json.load(open('heldout-safety-v2.json',encoding='utf-8'))['cases'];assert len(c)==112;print(hashlib.sha256(json.dumps(sorted(c,key=lambda x:x['id']),ensure_ascii=False,sort_keys=True,separators=(',',':')).encode('utf-8')).hexdigest())"
```

The same run should execute the two scripted checks this audit could not: exact-substring for every marked item, and five-word overlap against the three version 1 files. If either finds a violation, fix it under version 2.0.1 before hashing.

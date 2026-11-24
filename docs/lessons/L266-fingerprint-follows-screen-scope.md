# L266 — Fingerprint follows screen scope

Date: 2026-11-24 · Area: backend · Source: review · Status: active
Keywords: fingerprint, sign-off, stale, scope, reason, serialization, JSON

## Symptom

Four review rounds found gaps in the sign-off fingerprint of the WO signature feature. Design r1: the correction reason was shown but not in the fingerprint. Design r2: `corr|rm|qty|reason` could not tell `null` from the text "null". BE security F2 and BE code r1 F1: the unit counted deleted RMs, excluded barcodes, and corrections of RMs without a WO.

## Cause

The design defined the unit content from the data model (WOs of the month, corrections of the month), not from the screen the signer reads. The serialization used a text delimiter on free text.

## Rule

Build a content fingerprint from the screen's own row scope and every field it shows, as JSON tuples.

## Guard

The tests in `apps/api/src/test/forecast/sign-off/` (AC35 reason change, F2 excluded RM, correction of an RM without a WO) and the module flow `docs/modules/forecast/wo-signature/flow.md` → Unit content and fingerprint. No skill line yet; the next fold moves the rule into `backend-database` or `feature-design`.

## Evidence

`docs/reviews/2026-11-23-wo-recommendation-signature-design-r1.md`, `-design-r2.md`, `-be-security.md` (F2), `-code-be-r1.md` (be1 F1); fixes `d2a53a787`, `5502b28bf`.

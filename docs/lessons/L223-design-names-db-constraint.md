# L223 — A design names the database constraint of each invariant

Date: 2026-11-20 · Area: docs · Source: review · Status: active
Keywords: design, invariant, D13, constraint, trigger, data.md, service rule

## Symptom

DESIGN review r1 of `arrival-sj-document` (F3): `data.md` kept "at least one active Surat Jalan file" as a service rule only.

## Cause

The author treated rows saved before the change as a reason to skip the constraint. D13 needs a database constraint as well as the service check.

## Rule

In `data.md`, name the database constraint of each new invariant. Scope it with a flag column for old rows.

## Guard

None yet. Candidate checklist line for `feature-design` step 6 part B at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-design-r1.md`.

Repeat 2026-11-25: DESIGN review r1 F1 of `po-number-edit` found the same gap (retired numbers kept by a service check only); `docs/reviews/2026-11-25-po-number-edit-design-r1.md`.

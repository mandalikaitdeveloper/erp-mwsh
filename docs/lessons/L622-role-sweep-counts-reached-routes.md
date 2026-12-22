# L622 — A role sweep proves only the routes whose handler reaches a read

Date: 2026-12-22 · Area: review · Source: review · Status: active
Keywords: sweep, role, grant, frozen, 404, placeholder, coverage, BR39

## Symptom

QA final review r1 of S12f answered REVISE (QF1). BB15 claimed no permission error on every GET route, but 53 routes answered 404 with placeholder path values. Another 28 refused missing query values before any read.

## Cause

The sweep counted every response without a permission error as proof. A handler that refuses its input or finds no row never runs the read that a frozen table could break.

## Rule

In a role sweep, report routes that reach a read apart from 404s with placeholder values.

## Guard

None yet. Candidate line for the QA black box of a grant sweep: split the statuses into reached and not reached. List the reason per route, and name the source check for the rest.

## Evidence

`docs/reviews/2026-12-22-item-s12f-qa-final.md` (QF1, QF2); QA report `docs/qa/2026-12-22-item-s12f.md` finding Q3.

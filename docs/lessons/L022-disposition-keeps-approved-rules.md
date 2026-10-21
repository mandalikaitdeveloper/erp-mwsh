# L022 — A finding disposition never changes an approved business rule

Date: 2026-10-22 · Area: review · Source: review · Status: active
Keywords: disposition, business-rule, review, BR12, orchestrator

## Symptom

CODE review be r1 returned C1 high: an overflowing anchor group made the planning list answer 200 with a need of 0. The approved rule BR12 and abuse case AB6 require 400 with no partial response.

## Cause

The orchestrator dispositioned security finding M2 as "skip the group, answer 200" without checking BR12. The worker built exactly that, and the reviewer caught the silent zero.

## Rule

Check each fix disposition against the approved business rules before dispatch; a conflict goes to the user.

## Guard

`orchestrator` O6 and `review-loop.md` step 4: a disposition names the business rules it touches; a disposition that changes an approved rule needs the user. none yet as a script check.

## Evidence

`docs/reviews/2026-10-21-rm-anchor-group-code-be-r1.md` C1; revert commit `0bc78779`.

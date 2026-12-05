# L448 — Count findings in review records

Date: 2026-12-05 · Area: process · Source: execution · Status: active
Keywords: dispositions, review record, findings, count, missed

## Symptom

The CODE fe r1 record listed two low findings (A1, C1) in its dispositions; the four slice replies held four (A1, B1, C1, D1). The fe worker of T24 reported B1 and D1 as having no disposition.

## Cause

The orchestrator wrote the dispositions from a summary, not from the finding ids of each reply.

## Rule

Before committing a review record, match the finding ids of every reply to the dispositions table.

## Guard

`docs/reviews/2026-12-05-forecast-percentage-settings-code-fe-r1.md` was corrected in `ff0f91c02`. Guard: none yet; a review-record count check is a follow-up.

## Evidence

Commit `ff0f91c02`; T24 report (dispatch ctx_9eb903a28179).

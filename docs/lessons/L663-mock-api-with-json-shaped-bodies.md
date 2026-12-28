# L663 — Mock API reads with JSON-shaped bodies

Date: 2026-12-25 · Area: frontend · Source: browser · Status: active
Keywords: apiFetch, mock, zDate, parse, Date, toISOString, JSON, service

## Symptom

In the live browser run of the Recommendation approval revision, the PPIC submit answered 201 and the page then crashed with `view.signed_at?.toISOString is not a function` in `MakerBox`. Every unit test, the track reviews, and four CODE branch rounds had passed.

## Cause

The unit read in `recommendation.service.ts` used `apiFetch<DTO>` without the shared schema parse, so the `zDate` fields stayed ISO strings. The service and UI test mocks returned `Date` objects, which the real wire never sends.

## Rule

Give an apiFetch mock a JSON-shaped body with ISO date strings; a Date object hides a missing schema parse.

## Guard

The fix adds service tests with JSON-shaped mock bodies and a UI test of the unit panel from such a body. No lint yet; the rule belongs in `frontend-api-client` at the next fold.

## Evidence

Live QA report `/tmp/recommendation-revision/liveqa/` (step 1, shot `ppic-after.png`); plan ledger table `integration`, row browser QA 2026-12-26.

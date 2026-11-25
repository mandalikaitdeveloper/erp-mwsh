# L294 — Mocked hook hides an onError refresh

Date: 2026-11-25 · Area: frontend · Source: verify · Status: active
Keywords: mock, hook, onError, 409, reset, live

## Symptom

Live QA of `po-number-edit` (BB22): a taken manual PO number got 409 from the API, but the Ubah PO sheet reset to the stored values and showed no field error. The component test for AC22 passed.

## Cause

The amend mutation `onError` in `use.po.ts` refreshed the PO detail on every 409. The fresh detail reset the form and cleared the field error. The component test mocked `useActionPurchaseOrder`, so the real `onError` never ran.

## Rule

When a component test mocks a mutation hook, test the hook's own onError and onSuccess paths too.

## Guard

None yet in a skill. Candidate line for `frontend-testing` at the next fold. Live browser QA before the PR caught it.

## Evidence

Fix commit `c66f18277` with `apps/web/src/test/purchase/po/use.po-amend-number-taken.test.tsx`; QA report Q10; screenshots in `.design-board/qa/po-number-edit/`.

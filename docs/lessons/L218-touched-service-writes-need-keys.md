# L218 — Touched service writes need keys

Date: 2026-11-22 · Area: backend · Source: review · Status: active
Keywords: S11, idempotency_key, request correction, touched file, review finding, T08

## Symptom

CODE branch review r1 finding BR1-F1 (Codex): `requestPurchaseOrderCorrection` "mengubah status PO dan menulis keputusan serta riwayat, tetapi tidak memeriksa atau menyimpan idempotency key". A lost response plus a retry answered a status or version error instead of the first result.

## Cause

The plan for F1 listed the hierarchy callers in `approval.service.ts` but did not check the other S11 duties of the writes in that file. Approve and submit had keys; request correction never had one, and no task looked.

## Rule

When a change edits a service, check every mutating endpoint in it for an idempotency key (S11).

## Guard

`po.correction-idempotency.test.ts` (replay, 409, parallel, other actor, missing key). Owner skill line: none yet (next lessons fold into `feature-plan` codebase findings and `backend-security-review` S11).

## Evidence

Fix `d051cfd48`, `46a88553f`, web `8513b97be`; review `docs/reviews/2026-11-22-po-approval-general-code-branch-r1.md`.

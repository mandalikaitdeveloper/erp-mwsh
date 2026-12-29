# Security review — purchase transaction control, be-approval-doc track (T8–T14)

Plan: `docs/plans/2026-12-29-purchase-transaction-control.md`, task T15.
Diff: `git diff d8ca145550..HEAD -- apps/api` (T8–T14 and the bulk submit code fix).
Reviewer: claude:claude-sonnet-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api/src/modules/application/purchase/po (approval route, controller, service; signed document upload and store helpers; revision shared core; cancel request in `po.service.ts`), tests under apps/api/src/test/purchase/po and apps/api/src/test/fixtures
Skill: backend-security-review
Findings: F1 low (T07/L617, test only): the signed document fixture `po-gate.fixture.ts` spied on `s3Lib` and never restored the spies. F2 info (S19): an S3 object can stay orphaned after a crash between put and commit. F3 info (S22): approve buffers up to 51 MB before the service check. No high or medium finding.
Remediation: F1 accepted and fixed in commit `94cd9579de`. The fixture now keeps the spies it created and restores them in `afterAll`. F2 and F3 rejected, dispositions below.
Re-review: F1 RED: the full suite gave 15533 pass, 1 fail (`src/test/conventions/s3-spy-restore.test.ts:20`, offender `purchase/po/po-gate.fixture.ts`). GREEN after the fix: that file gives 1 pass, 0 fail. `bun run --cwd apps/api gate`: exit 0 (arch 131 pass, 0 fail; tsc clean). `bun run --cwd apps/api test:migration`: exit 0, 1700 pass, 0 fail. `bun scripts/check-parity.ts`: exit 0, 0 error, 0 warn. The `check:security` scan output: `security-quality: PASS (95 changed files, 1 security scope(s))`. Refreshed after CODE review r1 (test gaps only, no production change): `b34a606f81` adds the AB5 act-as 403 route tests for approve and for submit with a document (`bun run --cwd apps/api test ./src/test/purchase/po/approval`: 54 pass, 0 fail); `cbd1c2ad22` adds 13 migration cases for the decision and snapshot CHECKs and the five FKs (`bun run --cwd apps/api test:migration`: 1713 pass, 0 fail); `typecheck:heap` exit 0. The last line of `bun run check:security -- --base d8ca145550 --head HEAD`: `security-quality: PASS (95 changed files, 1 security scope(s))`.
Status: PASS

Routes reviewed: 5 mutating routes (`POST /api/app/purchase/po/bulk-submit`, the approve route and the submit route in `approval.route.ts`, `POST /:slug/request-correction`, `PATCH /api/app/purchase/po/:slug/cancel` in `po.route.ts`). Each registration has `requireAnyPerm(...)` as its first middleware, then `validate(...)`. Approve and submit also have `forbidActAs` and a `bodyLimit` of 50 MB + 1 MB.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`apps/api/src/test/purchase/po/po-gate.fixture.ts` — S3 spies never restored (T07, L617, test only).**
   Risk: `test:serial` runs all files in one process. A leaked spy changes the S3 behavior of later files.
   Status: fixed in `94cd9579de`. The convention test `s3-spy-restore.test.ts` is GREEN.
   Known limit: in a shared process the module-level `afterAll` registers once, so spies of later files rely on their own restore.

## Info

2. **Signed document upload — orphan object after a crash (S19).**
   Disposition: no fix. The service deletes the object on a refusal or a replay. A crash between put and commit leaves one orphan under a random key. The code logs it. The key holds no client text.
3. **Approve and submit — body buffered up to 51 MB (S22).**
   Disposition: no fix. `bodyLimit` caps the body. Only holders of the approve or order permission reach the handler, and the file type is checked by magic bytes before storage.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| Approve with a signed document, type and size checks | `approval` route and service tests under `src/test/purchase/po/approval` |
| Submit with the setting off or on, document required | `publish-with-document.routes.test.ts` and the bulk submit tests (`SIGNED_DOCUMENT_REQUIRED`) |
| Cancel as a pending `CANCEL_REMAINDER` request (BR23) | `src/test/purchase/po/revision/cancel-request.test.ts` (7 tests) |
| Idempotency of cancel (S11) | `cancel-request.test.ts` (replay, conflict) |
| SoD of approve | approval service tests (submitter and creator refused) |
| Lock order N6 | `recommendation-cross-track.revise-races.test.ts` (M75-1, lock kind UNIT) |
| Cancel dialog golden | `po.cancel-dialog.fixture.json` test, re-recorded after T14 |

## Coverage (owasp.md)

- Idempotency: not found — the cancel request stores scope `po:<po id>:<action>:<actor id>`, key, and the hash of the canonical body in `purchase_order_decision_requests`. Replay returns the first result and writes no second activity log. Another payload gives 409 `IDEMPOTENCY_CONFLICT`. P2002 maps to a replay.
- Race conditions: not found — `lockOrderedPurchaseOrders` takes the N6 locks. The approve SoD check runs again under the lock. A one-pending unique index guards the revision row.
- N+1: not found — the revision reads use one query per kind; the pending row limit is 100.
- A01 Access control / API1 / API5: not found — `requireAnyPerm` first on every route. The actor comes from the token. SoD of approve holds.
- A02 Misconfiguration / API8: not found — no CORS or header change. `bodyLimit` set on uploads.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — only a sha256 request hash for equality.
- A05 Injection: not found — tagged templates only. No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found — abuse-case walk below.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — one transaction owner per request; revision writes in one helper; FK RESTRICT on revisions.
- A09 Logging and alerting: not found — the cancel log line holds the slug. A replay logs nothing. The storage key and file name are not logged.
- A10 Exceptional conditions: not found — refusals are `AppError` subclasses with fixed messages. No Prisma text leaks.
- API3 Object properties: not found — strict schemas; `cancellations` has `.max(100)`.
- API4 Resource consumption: not found — see F3.
- API7 SSRF / API10 Third-party APIs: n/a — no outbound call except the S3 put and delete of the own bucket.
- API9 Inventory: not found — the cancel route changed its body contract, no new route path.

## ✅ Checked, no issue

- Authorization: 5 routes gated with 401 and 403 tests.
- SQL: no new raw SQL outside the tagged lock templates.
- Input: `validate("json"|"param", …, 400)`; multipart goes through `detectDocumentFile` (magic bytes). WebP is refused.
- Storage: keys are `purchase-signed-documents/<poId>/<uuid>.<ext>`. The client name is stripped of control characters and never part of the key.
- Fraud and integrity: the client sends slugs, quantities, a reason, and the key. The server computes status and actor.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH /:slug/cancel | ok — strict schema, actor from token | ok — one revision, replay returns the first result | ok — 403 without an order key | ok — 404 for an unknown slug | ok — room check in `planCancelRemainder`, over limit refused | ok — wrong status 422, stale version 409 | n/a |
| approve (multipart) | ok — status and actor from the server | ok — replay lookup before state checks | ok — 403; submitter and creator cannot approve | ok — 404 | n/a | ok — wrong status refused | ok — magic bytes, size cap, random key |
| submit (multipart) | ok | ok — replay | ok — 403 | ok — 404 | n/a | ok | ok — same helper |
| POST /bulk-submit | ok | ok | ok — 403 | ok | n/a | ok — per-row code `SIGNED_DOCUMENT_REQUIRED` | n/a |
| POST /:slug/request-correction | ok | ok | ok — approve key | ok | n/a | ok | n/a |

## Scan output

`bun run check:security -- --base d8ca145550 --head HEAD`: `security-quality: PASS (95 changed files, 1 security scope(s))`. BSEC findings: 0.

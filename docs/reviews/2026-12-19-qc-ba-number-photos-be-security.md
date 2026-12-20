# Security review: be track of the QC BA number and defect photos (T8–T10)

Date: 2026-12-19
Branch: feature/qc-receiving-final-decision-rh
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (T11)
Position: BE (inline session; this run is also the `self-review BE`)
Diff: `d911f9b3e..HEAD` (T8 `ec87d2131`, T9 `702866fdd`, T10 `8a3739f18`) and the contract `00804fc2f`

Scope: apps/api (qc/internal `nextBaNumber`; qc/incoming the photo rules of the quality check, `GET /:slug/decisions/:decisionSlug/defect-photos`), packages/shared/src/qc/incoming (photo rule function, param and response schemas of the photo links)
Skill: backend-security-review
Findings: 1 found, 0 open. Severity count: High 0, Medium 0, Low 1. BE-SEC-01 (low, S05, H02, A10): fixed in the T11 commit.
Remediation: BE-SEC-01 was fixed test first (shared schema case and route case RED, then GREEN). Details under the finding.
Re-review: after the fix: `packages/shared` test of the decision schema 20 pass, 0 fail; `incoming.decision-photos.routes.test.ts` 5 pass, 0 fail. On `6d587a21b`: shared gate 2651 pass, `check:parity` 0 warn, API gate exit 0, `bun run check:security` PASS (`security-quality: PASS (619 changed files, 2 security scope(s))`). The CODE review be r1 fixes and the CODE branch r1 fixes are re-checked below. Branch scan `bun run check:security -- --base 3a20e5205 --head HEAD` on `d6284dd7a` (after the CODE branch r3 approval and the QA report): `security-quality: PASS (653 changed files, 2 security scope(s))`.
Status: PASS

## Routes reviewed

15 routes of `qc/incoming` (10 in `incoming.route.ts`, 5 in `incoming.decision.route.ts`). New: `GET /:slug/decisions/:decisionSlug/defect-photos`
(`requirePerm(qc:incoming:read)` first, then `validate("param")`). Changed in behavior: `POST /:slug/decisions` (photo rules
after the replay read), `POST /:slug/counts` (BAK number only). The other routes keep `requirePerm` or `requireAnyPerm` first (BSEC001).

## 🟢 Low

1. **BE-SEC-01 — `packages/shared/src/qc/incoming/incoming-decision.schema.ts` (`ParamQCDecisionPhotosSchema`) — an encoded NUL in a path slug answered 500 (S05, H02, A10)**
   Evidence: the new route test with `qcd-a%00` answered 500 (`Expected: 422, Received: 500`). Hono decodes the path, and
   `StockSlugSchema` lets a NUL through, so Postgres refused the read. The sibling `ParamQCIncomingSchema` already refuses it
   (BR1-S1-01). The one-photo route keeps the known follow-up of CODE branch review r3 F2; this change does not touch it.
   Risk: no data leak; an error log and a 500 instead of 422 for a crafted path.
   Fix: both slugs go through `refuseNulCharacter`. Tests: the shared case (NUL in `slug` and in `decisionSlug` fails the parse)
   and the route case (both paths answer 422). RED: route test 4 pass, 1 fail (500). GREEN: 5 pass, 0 fail.
   **Fixed** in the T11 commit.

## Coverage (owasp.md)

- Idempotency: not found. The decision POST keeps its S11 flow: scope per actor, key, and hash of the item and the photo content.
  The new photo rules run in `checkLot` after `lockDecidableLot`, which reads the replay again under the locks. A resend of an
  older saved request (a Hold without a photo, 6 photos) replays, also when it waits on the lot lock of the first request (AB26,
  3 tests, service and route). A refusal throws inside the transaction; the existing catch deletes the stored photos (tested).
- Race conditions: not found. `nextBaNumber` takes `pg_advisory_xact_lock(hashtext(head))` per head, inside the transaction of
  the caller after its domain locks (lock order unchanged), and the unique `ba_number` guards it. AB25: two quality Holds of two
  independent POs in parallel get two consecutive numbers. The date comes from the caller (`occurred_on`), so a clock passing
  midnight between the date and the number cannot split them (AC74).
- N+1: not found. The photo links read: one Incoming read, one photo read (join photo → line → decision, scoped by decision slug
  and Incoming id), and a decision count only when no photo is found. Each link is signed locally (`presignedFileLink`, no network
  call). Since the CODE review be r1 (F5), `statementsOf` shows the same statement count for 1 photo and for 30 photos over 3 lines. `EXPLAIN ANALYZE` on the development database (139 decisions, 126 photos): 0.187 ms; the planner uses
  `qc_decision_defect_photos_defect_id_position_key`; with `enable_seqscan=off` it also uses
  `qc_decisions_incoming_id_created_at_idx` and `qc_decision_defects_decision_id_position_key`.
- A01 Access control / API1 / API5 / API7: not found. API7: the read signs stored keys locally and fetches no URL from a user. `requirePerm(qc:incoming:read)` first; the service checks the PO category `read`
  key of the Incoming before any photo read; a decision of another Incoming answers 404 (AB24); no presign happens on a refusal
  (tested). Route tests: 401, 403 without the read key, 403 without the category key, 404 for another Incoming, an unknown decision,
  and an unknown Incoming.
- A02 Misconfiguration / API8: not found. No CORS, header, env, or body limit change.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a. The presigned URL TTL is the existing `S3_PRESIGNED_TTL_SEC`.
- A05 Injection: not found. The only raw SQL is the existing tagged template of the number generator; the head and the date are
  bound values. The photo read is a Prisma query.
- A06 Insecure design / API6: not found. The photo rules run on the server; the form check is UX only (AB23 sends a Hold without a
  photo through the route: 422 `QC_HOLD_PHOTO_REQUIRED`, no decision, no BA number, the new photo deleted).
- A07 Authentication / API2: n/a, no change to tokens or sessions.
- A08 Data integrity: not found. The BA number is computed by the server (S10); an old number never changes (AC64). The parse
  keeps the structural limit of 30 files, so the new cap of 5 cannot block the replay of an older request.
- A09 Logging and alerting: not found. The GET writes no activity log (read). The decision POST keeps its log line.
- A10 Exceptional conditions: BE-SEC-01 (low), fixed. The new refusals are `ValidationError` 422 with fixed Indonesian messages.
- API3 Object properties: not found. The response is a strict object: `photos[]` with `slug`, `url`, `expires_at`; no file key or
  storage path.
- API4 Resource consumption: not found. A decision has at most 30 photos (older requests) and at most 5 now. Since the CODE review
  be r1 (F4), the read takes at most 31 rows and refuses 31 with 400 `QC_STATE_INVALID` before any presign. The number suffix grows past 999 without a width cap; `ba_number` is `VarChar(30)` and the head has 19
  characters.
- API9 Inventory: not found. One new route, documented in `docs/modules/qc/final-decision/api.md`. The Postman request is T17 (ARC).
- API10 Third-party APIs: n/a.

## ✅ Checked, no issue

- Authorization: the new route has its T02 tests; no `me/` route and no global lookup list.
- SQL: no unsafe raw query; no dynamic `orderBy`; no `contains` search.
- Input: the param schema is strict and refuses NUL (after BE-SEC-01); the decision payload limits are unchanged.
- Data exposure: the link response has no `file_key`; errors carry fixed messages.
- Configuration: no secret, env, or dependency change. Jobs: n/a. Organization scope (S09): no boundary added.
- Business rules: BR48 (AC60–AC63, AC74), BR49 (AC64), BR50 (AC65–AC67, AB23), BR52 (AC69, AC70, AC73, AB24), BR53 (AC71, AC72),
  AB25, AB26 each have an API test in `incoming.ba-number.test.ts`, `incoming.decision-defects.test.ts`, or
  `incoming.decision-photos.routes.test.ts`. BR51 (no "opsional" text) is a form rule of the web track.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/incoming/:slug/decisions` (photo rules) | ok: a Hold line without a photo or more than 5 photos is refused on the server (AB23) | ok: replay before the rules, also under the lot lock (AB26) | ok: keys unchanged | ok: earlier photos only of a corrected decision of the same lot (AB11, unchanged) | ok: 5 per decision, 5 per line, 30 structural | ok: unchanged | ok: magic bytes and size checks unchanged (S19) |
| POST `/incoming/:slug/counts` (BAK number) | ok: the number is computed by the server | ok: unchanged S11 | ok | ok | n/a | ok | n/a |
| GET `/incoming/:slug/decisions/:decisionSlug/defect-photos` | n/a | n/a | ok: 403 without the read key or the category key (AC70) | ok: 404 for another Incoming (AB24) | ok: at most 30 links | n/a | ok: presigned private links, inline disposition with the encoded original name |

## Re-review of the CODE review be r1 fixes

Position: BE (inline session), 2026-12-19. Skill: backend-security-review, applied to the r1 fix delta.

- F4 (S22): the photo read is bounded (`take` 31) and refuses broken data before any presign (test). F8 (A10, S05): an earlier
  photo slug with NUL is refused by the parse (shared and route tests). F9: the positive token holds only the two keys; a presign
  failure answers 502 `S3_PRESIGN_ERROR` with no partial list.
- F3: the AB26 tests no longer switch the rule off; they build the older saved request in the database (L579).
- No new route, header, log field, env read, or queue. F7 (count request hash) predates this branch and is recorded as a follow-up
  in the module README → SOP decisions.
- Findings of this re-review: none.

## Re-review of the CODE branch r1 fixes

Review record: `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`, slice 1 (APPROVED, 6 low findings, all accepted).

- S1-01 to S1-04: tests only. AB25 runs at a fixed noon (WIB); AC63 stores 999 and 1000; the older-photo cases use 6 lines of 5
  photos; AC70 and AB24 assert the code of each refusal (`FORBIDDEN`, `QC_DOCUMENT_NOT_FOUND`).
- S1-05: the Postman descriptions of the quality check name the photo rules and the two 422 codes.
- S1-06: this file records the branch scan.
- No production code, route, header, log field, env read, or queue changed. Findings of this re-review: none.

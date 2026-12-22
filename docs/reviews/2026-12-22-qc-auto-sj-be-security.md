# Security review: be track of the QC automatic SJ number (T24, T25, T7–T9)

Date: 2026-12-22
Branch: hotfix/qc-auto-sj-number-be
Plan: docs/plans/2026-12-22-qc-auto-sj.md (T10, worker part)
Position: BE (security launch of the worker; this run is also the BE self-review)
Diff: `b20a75d74..7c6d04438` (T24 `75ac588a1`, T25 `b9e6b73ed`, T7 `ab5177e67`, T8 `a56033e5e`, T9 `7c6d04438`) and the contract `b20a75d74` (migration `20261222230000_qc_internal_sj`, `@erp/shared` qc/incoming and purchase/tracking) for context

Scope: apps/api (qc/incoming: the receive with `sj_number_absent`, the batch change with the strict `sj` replacement and optional `lots`, the list and detail reads with `sj_number_internal` and `timeline[].sj_change`; qc/internal: the lot reference of Goods Issue; purchase/tracking: the shipment read with `sj_number_internal`), apps/api/prisma/migrations/20261222230000_qc_internal_sj, packages/shared/src/qc/incoming, packages/shared/src/purchase/tracking
Skill: backend-security-review
Findings: 1 found, 0 high, 0 medium, 1 low. BE-SEC-01 (low, S13, S14): "Ubah Terima Fisik" changes the SJ data of a received Incoming without a reason, and the server cannot prove that the new number is a real document.
Remediation: none needed. BE-SEC-01 is accepted as a known low risk, with no code change (orchestrator disposition, 2026-12-22; user decisions BR68, BR69, BR71). See Dispositions.
Re-review: after the fixes of CODE review r1 (C1–C13: `706ac322c` for C2–C4, `f2a68f33b` for the test findings), on `f2a68f33b`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, 0 warn; arch 74 pass; typecheck); `bun run --cwd apps/api test src/test/qc` exit 0, 1687 pass, 0 fail; `bun run --cwd apps/api test src/test/purchase/tracking` exit 0, 462 pass, 0 fail; `bun run --cwd apps/api test:migration` exit 0, 747 pass, 3 skip, 0 fail (`qc-internal-sj.migration.test.ts` 18 pass); `bun run check:parity` exit 0, 0 error, 0 warn. No new finding: C2–C4 close log gaps of A09, and C12 corrects the Input text. Before r1, final track checks on `7e01e8ea9` (no source change after `7c6d04438`): `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, 0 warn; arch 74 pass; typecheck); `bun run --cwd apps/api test src/test/qc` exit 0, 1680 pass, 0 fail; `bun run --cwd apps/api test src/test/purchase/tracking src/test/activity-log` exit 0, 527 pass, 0 fail; `bun run check:parity` exit 0, 0 error, 0 warn. Earlier checks of the be track on `7c6d04438`: `bun run --cwd apps/api test src/test/qc/incoming/incoming.internal-sj.receive.test.ts src/test/qc/incoming/incoming.internal-sj.replace.test.ts src/test/qc/incoming/incoming.internal-sj.read.test.ts src/test/qc/incoming/incoming.supplier-batch.test.ts src/test/qc/incoming/incoming.supplier-batch.routes.test.ts src/test/qc/incoming/incoming.supplier-batch-read.test.ts src/test/qc/incoming/incoming.internal-batch.test.ts src/test/qc/incoming/incoming.receive.test.ts src/test/qc/incoming/incoming.service.test.ts` exit 0, 221 pass, 0 fail; `bun run --cwd apps/api test src/test/qc/issue src/test/purchase/tracking` exit 1 before the pinned output of `issue.service.test.ts:480` took the additive field (507 pass, 1 fail), then `bun run --cwd apps/api test src/test/qc/issue/issue.service.test.ts` exit 0, 24 pass; `NODE_ENV=test bun test --serial src/test/migration/qc-internal-sj.migration.test.ts` exit 0, 14 pass; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 0. `bun run check:security` is the orchestrator's step (O7).
Status: PASS

`Status: PASS` follows the worker spec of a security launch (L240): no 🔴 finding is open. The one open finding is low.

## Routes reviewed

39 routes of the touched modules. `qc/incoming`: 11 in `incoming.route.ts` and 5 in `incoming.decision.route.ts`. `qc/issue`: 8 in `issue.route.ts`. `purchase/tracking`: 15 in `tracking.route.ts`. Each has `requirePerm` first (BSEC001). No route is new and no key is new.

- Changed in behavior: `POST /qc/incoming/:slug/receive` (`sj_number_absent`), `PATCH /qc/incoming/:slug/supplier-batches` (`sj`, `lots` optional), `GET /qc/incoming` and `GET /qc/incoming/:slug` (`sj_number_internal`, `timeline[].sj_change`).
- Changed in the response only: `GET /qc/issue/:slug` and the issue write answers (`items[].lot.sj_number_internal`), and every PO Tracking read and write that returns a shipment (`sj_number_internal`).
- The batch change keeps `requirePerm(qc:incoming:receive)`, `incomingBodyLimit`, `validate("json")`, and `validateQCSupplierBatchRequest`. The service checks the PO category `read` and `receive` keys under the Incoming lock (BR46, AB36).

## 🟢 Low

1. **BE-SEC-01 — `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:144-212` — an update path on the SJ data of a received Incoming, without a reason (S13, S14)**
   Evidence: `changeBatches` writes `sj_number`, `sj_date`, and `sj_number_internal: false` on an Incoming in any status after the receipt except `CANCELLED`. The request has no reason field (BR71). `sjChangeOf` accepts any text of 1 to 100 characters that differs from the internal number. The text compare is exact, so `sj-2612-imp-005` passes for the internal number `SJ-2612-IMP-005`.
   Risk: an account with `qc:incoming:receive` and the PO category keys can remove the mark "Nomor internal" with an invented number. Then each screen and print shows the receipt as if a Surat Jalan came with the goods (W19). S13 asks for a correction row instead of an update on a receipt. S14 asks for a reason on a sensitive change.
   Mitigations in place: the change runs once per Incoming and only from the mark (trigger `qc_incomings_sj_guard`, I23, proven by the T25 migration test). A stored real number stays fixed (AB34). The audit event `QC_SJ_NUMBER` keeps the old and the new number and date, the account, and the time, and Riwayat shows it (BR71, AC96). The activity log names both full numbers, marks the old one as internal, and strips control characters (L139, CODE review r1 C2–C4). Replay and stale writes are covered (AB35). The receipt row, the lots, the batches, and the stock do not change (BR70).
   Fix (proposed): accept by design. BR68 and BR71 are user decisions of 2026-12-22 ("with history", no reason, number and date required). A reason field would be a contract change (ARC) against BR71. If the orchestrator wants a stricter rule, the option is a case-insensitive compare in `sjChangeOf` and the trigger, with a RED case for `sj-2612-imp-005`. That option does not stop an invented number, so this review does not propose it.
   Disposition: accepted as a known low risk, no code change (orchestrator, 2026-12-22). The user decided BR68, BR69, and BR71: one replacement, only of the internal number, no reason, with history. The guard of I23 and the `QC_SJ_NUMBER` event stay the controls.

## Dispositions

Orchestrator, 2026-12-22. No code fix.

- BE-SEC-01 (low, S13, S14): accepted as a known low risk. BR68, BR69, and BR71 are user decisions (one replacement, no reason, with history). No reason field and no case-insensitive compare.

## Coverage (owasp.md)

- Idempotency: not found. The receive hash adds `sj_number_absent` only when present, so an older body keeps its hash (L464). The batch change hash adds the parsed `sj` only when present, and `lots` keeps its place. Scope per operation and actor (`QC_INCOMING_RECEIVE`, `QC_INCOMING_SUPPLIER_BATCH`). The replay lookup runs before the lock and again under the Incoming lock, before every state guard (L232). One `storeResult` runs last, so a replay returns the saved SJ data and history (N3). Tests: replay with the mark, 409 `IDEMPOTENCY_CONFLICT` when only the mark or the `sj` number or date differs, the replay of an SJ-only, a lot-only, and a combined request.
- Race conditions: not found. The receive locks PO → shipment → Incoming, checks the versions, then the mark, then the advisory lock of the number (D14). The replacement locks the Incoming first. A second replacement waits, reads the new number, and answers 409 `STALE_VERSION` (AB35). Two receives of one internal number serialize on the advisory lock; the unique index of I18 is the last line (AB33). Tests: AB33 for two POs and for one PO, the parallel replacement, and the held-lock races of the fixture.
- N+1: not found. The readers add the column to their existing selects (`lotReferenceSelect`, `shipmentSelect`, the Incoming header). `withSjChanges` adds one statement only when the timeline has the event, and I23 allows one such event per Incoming. T9 proves equal statement counts for a Goods Issue of one and of two lots, and for a shipment list of one and of three shipments. The detail proves the N4 exception: no extra statement after a batch change, one after a replacement (CODE review r1 C13).
- A01 Access control / API1 / API5 / API7: not found. No new route or key. The replacement needs the keys of BR46 (AB36: 401, 403 without `qc:incoming:receive`, without the category `read` or `receive` key). The mark is a boolean of an Incoming that the reader can already read. The actor comes from `c.get("user")`.
- A02 Misconfiguration / API8: not found. The receive payload part keeps its 128 KiB limit, and the batch change keeps `incomingBodyLimit` before the parse. No CORS, header, or env change.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a, no secret, token, or credential hash.
- A05 Injection: not found. No new raw SQL in the track. The migration trigger uses no dynamic SQL and is not `SECURITY DEFINER`.
- A06 Insecure design / API6: BE-SEC-01 (low). The server computes the SJ number and date of a marked receive (S10): the mark with `sj_number` or `sj_date` answers 422 (AB32). The mark on a stored SJ number answers 400 `QC_STATE_INVALID` (BR63). `sj_number_internal` is never a request field.
- A07 Authentication / API2: n/a, no change to tokens or sessions.
- A08 Data integrity: not found. CHECK `qc_incomings_internal_sj_check` (I22) and trigger `qc_incomings_sj_guard` (I23) stand behind each service check (D13). The T25 migration test proves each refusal by its named guard (18 pass). After CODE review r1 C1 and C8 it also proves the refusal of an empty, a whitespace-only, and a padded replacement, and of a restore of the number, date, and mark in one statement. An old received row with an empty or a padded SJ number still accepts a status update. The receive writes the SJ data while the status waits, and the mark with the receipt (N6).
- A09 Logging and alerting: not found. A marked receive logs `SJ <number> (nomor internal)` (BR67, CODE review r1 C2). The replacement log puts both full SJ numbers first, `Replaced SJ <old> (internal) with <new> on QC Incoming <number> (<slug>); <n> lot`. When two numbers of 100 characters and the act-as prefix pass 255 characters, the prose shortens, never a number (C3). Only a text that does not fit even as `SJ <old> (internal) -> <new>` is cut at its end by the logger, with an act-as target email of more than 27 characters. L139: every request text in the logs of `incoming.controller.ts` goes through `withoutControlChars`: the SJ numbers, the refused create `po_slug`, the cancel reason, and the correction `source_event_slug` and reason (C4). Tests: `incoming.security-review.test.ts` (multiline `po_slug`, cancel reason, correction reason), `incoming.internal-sj.receive.test.ts` (marked and unmarked log), `incoming.internal-sj.replace.test.ts` (two numbers of 100 characters, with and without act-as). The reads write no activity log (S02).
- A10 Exceptional conditions: not found. Each refusal is an `AppError` with a fixed message and code: `QC_STATE_INVALID`, `STALE_VERSION`, `QC_SJ_NUMBER_INTERNAL`, `STOCK_DATE_INVALID`, `QC_PACKING_LIST_REQUIRED`, 422 at the field. A guard violation that a service check missed reaches `errorHandler` as the generic 500 with no constraint text.
- API3 Object properties: not found. `sj` is strict with three required fields; an SJ field at the root of the batch change answers 422. The responses add `sj_number_internal` and `sj_change` only.
- API4 Resource consumption: not found. `sj_number` and `expected_sj_number` are trimmed, 1 to 100 characters, no NUL; `sj_date` is a business date. The `lots` bounds stay (200 lines).
- API9 Inventory: not found. No new route; `api.md` → Goods without an SJ number documents the fields. The Postman update is an ARC task (T18).
- API10 Third-party APIs: n/a.

## ✅ Checked, no issue

- Business rules: BR63–BR71 each have an API test in this track, or are form rules of the fe track (AC92). AB32, AB33: `incoming.internal-sj.receive.test.ts`. AB34–AB36: `incoming.internal-sj.replace.test.ts`. AC95: `incoming.internal-sj.read.test.ts` (list, detail, Goods Issue, PO Tracking, before and after a replacement, and SJ-01 without the mark).
- Authorization: 39 routes gated; the changed routes keep their T02 tests. No `me/` route and no global lookup list.
- SQL: no new raw query; no dynamic `orderBy`; no `contains` search.
- Input: the receive checks the mark rules at the route and again in the service before any write: the mark with `sj_number` or `sj_date`, the mark without the internal number (422, AB32, BR64), and the box line total. The batch change checks `validateQCSupplierBatchRequest` only at the HTTP boundary: "neither `sj` nor `lots`" and "`internal_batch_number` without a marked line". A direct `changeSupplierBatches` call with only `idempotency_key` skips both optional steps and writes one keyed event without a change. The route is the only caller, and it refuses that body with 422 (CODE review r1 C12; no new service rule).
- Data exposure: no credential field. `QC_STATE_INVALID` at `sj_number_absent` names the stored SJ number of the caller's own Incoming.
- PO Tracking: a received shipment stays locked (BR6), so a shipment save cannot change the SJ data after the receipt (`tracking.service.ts:1609-1617`); the trigger of I23 backs it.
- Configuration: no secret, env, or dependency change.
- Jobs: n/a, no queue.
- Organization scope (S09): no organization boundary added.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/qc/incoming/:slug/receive` (`sj_number_absent`) | ok: the server sets the number and date; the mark with an SJ field 422, on a stored number 400 (AB32) | ok: replay, 409 on another mark, races (AB33) | ok: unchanged keys | ok: 403 for the category | ok: 1–100 characters, NUL 422 | ok: only `AWAITING_RECEIPT` receives | ok: file checks unchanged; the SJ file is optional only with the mark, the Packing List stays required (AC91) |
| PATCH `/qc/incoming/:slug/supplier-batches` (`sj`) | low: any real-looking text is accepted (BE-SEC-01); the mark is not a request field | ok: replay, 409 on another `sj`, stale second user 409 (AB35) | ok: 403 without the keys (AB36) | ok: 404 for an unknown Incoming; 403 for the category | ok: 1–100 characters; date not after Tanggal terima | low: one update of a received Incoming, from the mark only (BE-SEC-01, I23); a real number stays (AB34); `CANCELLED` 400 | n/a |
| GET `/qc/incoming`, `/qc/incoming/:slug`, `/qc/issue/:slug`, PO Tracking shipment reads | n/a | n/a | ok: unchanged keys | ok | ok: no new statement per row (T9) | n/a | n/a |

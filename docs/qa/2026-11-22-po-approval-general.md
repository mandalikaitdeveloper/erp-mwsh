# QA: PO approval without hierarchy (F1), arrival room message (#397), request correction idempotency

Date: 2026-11-22 · Branch: `feature/po-approval-general` · Plan: [2026-11-22-po-approval-general](../plans/2026-11-22-po-approval-general.md)
Modules: [purchase/receipt-flow](../modules/purchase/receipt-flow/README.md) (BR11, AC16), [purchase](../modules/purchase/README.md) (replaced #110 rules)
Head commit: `9c640ad19` (code; later commits are docs, review records, ledger) · Team mode: solo · QA holder: Mikael Aditya N (agent: Claude Code opus)
Result: PASS · Sign-off: Mikael Aditya N (user), 2026-11-22 ("Black Box OK")

## Environment

- Live walkthrough (2026-11-22) in the Orca browser before the PR (L217): web `:3001` with `VITE_API_URL=http://localhost:3000` (L053), API `:3000` on `flamboyan_prf_rehearsal` (copy of the E2E database, never production), REDIS_DB 14. Sessions: Developer (system account), kepala-purchasing (approve keys of every category, lower rank than the system account), staff-purchasing (order keys). Screenshots: `.design-board/qa/po-approval-general/shots/01-…08-*.png` (local, gitignored).
- Automated: HTTP route tests (`app.request` on the real app, real Postgres and Redis) and the web component tests.
- No password, token, or cookie in this report.

## Black box

| ID | AC / item | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC16 | main (live) | The E2E PO `po-b0af71a5-81c`, created and submitted by the Developer system account and stuck since 2026-11-21 (E2E finding F1); kepala-purchasing opens it and approves | "Setujui PO" and "Minta Koreksi" offered; approve issues the PO | buttons shown; toast "PO Disetujui · Nomor PO PO-202611-0004 berhasil diterbitkan"; PO ORDERED, approval decided by kepala-purchasing | PASS | shots 02, 03, 04; `po.approval-hierarchy.test.ts` → "AC16: a PO submitted by a system account is approved by a lower-rank approve-key holder and issued" |
| BB2 | AC16 | permission (live) | The Developer (creator and submitter) opens the same PO, then calls approve on the API | no approve or correction action; 403 | only "Cetak PDF" and "Batalkan Sisa"; API 403 "Pembuat atau pengaju PO tidak dapat menyetujui PO yang sama" | PASS | shot 01; `po.approval-hierarchy.test.ts` → "BR2, AB2: the creator and the submitter are refused (a system account too) and nothing changes" |
| BB3 | BR11 | main | Peer, higher rank, other division approve-key holders decide | each decides | as expected | PASS | `po.approval-hierarchy.test.ts` → "BR11: rank and division do not matter …" |
| BB4 | F1 wording | main (live) | staff-purchasing creates a draft and opens "Ajukan Persetujuan" | the text names no role | "Ajukan draft PO ini untuk persetujuan. Nomor PO terbit setelah PO disetujui." | PASS | shot 06; `submit-dialog.test.tsx` → "AC16: the Ajukan text names no role" |
| BB5 | AC16 (correction) | main (live) | kepala-purchasing "Minta Koreksi" with a reason on that submitted draft | PO back to DRAFT; the key is stored | DRAFT v3; one `request_correction` row in `purchase_order_decision_requests` | PASS | shot 07 and the live database read (DRAFT v3, one `request_correction` row); `po.approval-hierarchy.test.ts` → "AC16: request correction follows the same rule" (status); `po.correction-idempotency.test.ts` → "a replay with the same key and payload returns the first result with replayed true and one effect" (stored key, one decision, one change row) |
| BB6 | S11 | repeat (live API) | Resend the same key and payload; then the same key with another reason | 200 with the first result and no second effect; 409 | 200, PO stays DRAFT v3, one CORRECTION_REQUESTED change row; 409 IDEMPOTENCY_CONFLICT "Idempotency key sudah dipakai untuk payload lain" | PASS | `po.correction-idempotency.test.ts` (7 tests: replay, route replay with one activity row, 409 ×2, parallel, other actor, missing key 400) |
| BB7 | S11 (web) | lifecycle | The dialog keeps one key per open, reuses it on retry, renews after change or success, releases on 409 | as expected | as expected | PASS | `request-correction-dialog.test.tsx` (4 key lifecycle tests) |
| BB8 | #397 | negative (live) | Tandai Tiba of shipment SJ-QA-03 (500) against an arrival room of 450 | 422 at the item naming the RM | "Kuantitas KERTAS VIAL 2ML GORGEOUS TUBEROSE PARFUM (PB2P-GOR) melebihi sisa yang dapat tiba (450)" | PASS | shot 08; `tracking.arrival.test.ts` → "422 ARRIVAL_ROOM_EXCEEDED names the RM code and name, not the PO item slug …"; `tracking-arrival-dialog.test.tsx` → "#397: …" |

## White box

| ID | Rule | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR11 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts` (approve, request correction) | approve key of the category; no rank or division check; no `DIVISION_TREE` lock (N1) | `po.approval-hierarchy.test.ts` (8 tests) | PASS | `lib/rbac/approval-hierarchy.ts` removed (no caller) |
| WB2 | BR2 (SoD) | same | creator or submitter → 403, system account included | `po.approval-hierarchy.test.ts` → BR2, AB2 | PASS | act-as refused by `forbidActAs` on the decision routes (unchanged) |
| WB3 | BR11 | `apps/api/src/modules/application/purchase/po/po.service.ts` (`viewer_can_decide`, approval inbox) | flag true for any eligible holder; inbox lists every pending PO of the approvable categories except the viewer's own | `po.approval-hierarchy.test.ts` → inbox and detail flag tests | PASS | one `findMany` + `count` (no N+1) |
| WB4 | S11, T08 | `decision-request.shared.ts` (`request_correction`), `approval.service.ts`, `approval.controller.ts` | replay after the PO lock and the permission check; hash over expected_version, reason, corrections; one activity row per effect | `po.correction-idempotency.test.ts` | PASS | no schema change (scope is text) |
| WB5 | #397 | `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts` | message uses `rm_name_snapshot` and `rm_code_snapshot`; code and details unchanged | `tracking.arrival.test.ts` (#397 test) | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-22-po-approval-general-be-security.md` (incl. T17) | 0 | PASS |
| fe | `docs/reviews/2026-11-22-po-approval-general-fe-security.md` (incl. T18) | 0 | PASS |

`bun run check:security` on `9c640ad19`: PASS (41 changed files, 2 scopes).

CODE review (another model family): Codex `gpt-6-luna` high. Tracks: fe r1 (CF1-F1 print signatory labels rejected by the user's decision), be r1 APPROVED. Whole branch: r1 REVISE (BR1-F1 request correction idempotency → T17, T18 by the user's decision; BR1-F2 docs), r2 APPROVED.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB6 live | api.md said a correction replay returns `replayed: true`; the strict PO response carries no replay flag (as approve and submit) | ARC | fixed (api.md wording) |
| Q2 | low | final verify | full gate under host load: `forecast-group.service.test.ts` statement timeouts (pre-T17 run) and `candidates.service.test.ts` "transaction expiry metadata" timing (final run); neither file touched by this branch | – | not a defect (L201); the candidates file passed twice alone |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent: Claude Code opus), 2026-11-22. Black box sign-off (solo mode): Mikael Aditya N (user), 2026-11-22 ("Black Box OK").

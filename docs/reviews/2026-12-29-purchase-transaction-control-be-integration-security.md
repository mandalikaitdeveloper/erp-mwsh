# Security review — purchase transaction control, be-integration track (T73, T74)

Plan: `docs/plans/2026-12-29-purchase-transaction-control.md`, tasks T73 and T74.
Diff: `git diff a2194117c6..HEAD -- apps/api` (the staging merge `0e481c9933`, the cross-track test `284280939b`, the golden re-record `e437c66116`). The tracks T66–T68 have their own security files.
Reviewer: claude:claude-sonnet-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api/src/test/purchase/po/transaction-control.cross-track.test.ts, apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts, apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json, apps/api/src/modules/application/forecast/recommendation/recommendation.history.shared.ts (staging merge resolution), and the cross-track paths of the merged routes (submit, revise, QC receive, revision approve, Recommendation approve)
Skill: backend-security-review
Findings: no high, medium, or low finding. The T73 files change no production code. F1 info (staging merge, S05): the history query of `recommendation.history.shared.ts` now emits `MAKER_REVOKED` and `APPROVER_REVOKED` for a revoked RM group sign-off. F2 info (test gap closed): the golden normalizer did not mask `pending_revision.slug`; fixed in `e437c66116`.
Remediation: none needed for F1. F2 fixed in `e437c66116`.
Re-review: `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` (after `git fetch origin main staging`) last line: `security-quality: PASS (403 changed files, 2 security scope(s))` (run again after this file was committed). Follow-up 1 (`2468b388b9`, ARC decision): `printModelOf` adds `category_slug`, `category_name`, `treatment`, and `billed_by` to each print charge row; the names come from one read-only query by category id (tagged-template-free Prisma `findMany`, no input from the client); no route, permission, or contract change. After it: `check:security` again `security-quality: PASS (403 changed files, 2 security scope(s))`; the revision folder 170 pass, 0 fail; `po.cancel-dialog.integration.test.ts` and `transaction-control.cross-track.test.ts` 35 pass, 0 fail; `typecheck:heap` exit 0. Also: `bun run --cwd apps/api typecheck:heap` exit 0; `bun run --cwd apps/api check:arch` 131 pass, 0 fail; the folders `purchase/po`, `forecast/recommendation`, and `me/notification` in one run (`bun run --cwd apps/api test`, log `/tmp/purchase-revision/PU3/t74-folders.txt`): 3006 pass, 0 fail, 224 files; `po.cancel-dialog.integration.test.ts` twice after the re-record: 14 pass, 0 fail each. Follow-up 2 (ARC decisions after the CODE review; commits `5335974072`, `a5b010f846`, and the key-set test): the approve DTO and 27 test calls lose the ignored `expected_exchange_rate_history_id`; `categoryNameOf` returns a null slug and name for a deleted category instead of throwing (the read of an applied split answers 200; `treatment` and `billed_by` stay from the snapshot; no new input, query, or permission); a key-set fixture and a BE test pin the print and compare keys. After it: `check:security` again `security-quality: PASS (412 changed files, 2 security scope(s))`; the revision folder, `po.cancel-dialog.integration.test.ts`, and `transaction-control.cross-track.test.ts` 209 pass, 0 fail; `typecheck:heap` exit 0. QA fix round 1 (T83, BE side): BB76 has no BE cause (the `me/notification` list and count return the `DRAFT_PO_ADJUSTED` row of the QA dev DB for the real token perms; the web bell guard hides the bell); BB61 is a QA seed pairing defect (scratch file under `/tmp`), not a product bug; no production or test code changed in this round. After it: `check:security` again `security-quality: PASS (415 changed files, 2 security scope(s))`; `src/test/me/notification` 49 pass, 0 fail; `typecheck:heap` exit 0. QA fix round 2 (BB25, commit `d30a35b57b`): the detail timeline and the history read now name the revision (`revision_no` on the `after` side of an AMENDED and a REMAINDER_CANCELLED row) and the signed document of an APPROVED row (`signed_document_name`, the original file name). Security view: both reads keep their category read check; the name comes from `purchase_order_signed_documents` of the same PO by slug (one batched read, no client input, no `file_key`, no download link); all contract additions are optional. After it: `check:security` again `security-quality: PASS (418 changed files, 2 security scope(s))`; `typecheck:heap`, `check:arch` (131 pass), turbo typecheck api and web, `packages/shared gate` (3663 pass), and `check:parity` exit 0; folder `purchase/po` 2592 pass, with 3 failures (two transaction timeouts of `po.publish-recommendation.test.ts` and `candidates.merge-lock-order.test.ts`) that pass on their own run (10 pass, 0 fail). QA fix BB22 (commit `225ecfd8d0`): the proposal of a waiting split shows the terms of PO A that the approve writes; one pure helper (`replanTermsOnPayableChange`, `amend.utils.ts`) serves both, and the approve behavior is unchanged. Security view: read-only change, no new route, permission, input, or contract field; the terms come from the rows of the same PO that the read already loads. After it: `check:security` again `security-quality: PASS (437 changed files, 2 security scope(s))`; `apps/api gate` exit 0 (131 arch pass); turbo typecheck api and web exit 0; revision folder, amend folder, cancel-dialog, and cross-track tests 401 pass, 0 fail. QA fix BB74 (commit `6547480520`): the overflow check of the draft replace skips a WO that is not APPROVED (a WO in revision), so an unchanged kept allocation passes. Security view: the check only loosens for rows whose new or raised allocation already fails with "belum disetujui"; an APPROVED WO still gives 409 `WORK_ORDER_ALLOCATION_OVERFLOW`; submit and approve (`assertWorkOrderCommitment`) are unchanged; no new route, permission, input, or contract field. Tests: `po.allocation-gate.test.ts` 26 pass (3 new BB74 cases); `apps/api gate` exit 0; turbo typecheck exit 0.
Status: PASS

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Info

1. **`recommendation.history.shared.ts` — the staging merge (S05, S22).**
   The merge changed one production file of `apps/api`. The history union adds one row per revoked RM group sign-off (`end_reason = 'REVOKED'`), typed `<role>_REVOKED`. The change reads only; it uses the unit match of the same statement, no new input, no new route, no raw string interpolation (tagged template). The two types exist in `@erp/shared` (`MAKER_REVOKED`, `APPROVER_REVOKED`). The revise of PU3 ends a sign-off with `REVISED`, not `REVOKED`, so the two row families do not mix. The history routes test of staging covers it and runs green in the folder run.
2. **The golden fixture — `pending_revision.slug` (T73).**
   The recording held 34 random `rev-<uuid>` slugs, so a second run failed. The normalizer now masks the key `slug` under `pending_revision`, like `revision_slug`. The fixture holds no random identity. The diff against the T14 recording adds 270 optional keys (`revision_no`, `signed_document`, `pending_revision`, `split`, `items[].splittable_qty`), removes none, and changes no value.

## Cross-track paths (checklist)

| Path | Result |
|---|---|
| `POST /:slug/submit` against `POST /forecast/recommendation/revise` (AB6) | Either a submitted PO and a locked WO, or 422 `PO_INCOMPLETE`; never both. Both lock orders run through the routes. |
| QC receive against `POST …/revisions/:revision_slug/approve` of a lowering revision (AB7) | The line never falls below the received quantity: receive first gives 409 `PO_REVISION_GUARD_FAILED`; approve first refuses the receive. |
| Split of a Recommendation draft, revise, WO 120, Recommendation approve (AC22, BR16, BR17) | L5 goes 50 → 20, L1 stays 100, one `DRAFT_ADJUSTED` row, one bell for the order holder, the actor excluded. |
| Immediate change while a revision waits (AC40, AC43, BR21, BR22) | The newer value wins; terms are re-planned for the new payable. |
| Write routes of the slice (AC37, BR27) | One history row and one activity log row per success; a replay with the same key writes none (amend ×3, cancel request, approve, return, withdraw revision; WO return; revise; submit; PO approve). |
| PU2 BR25–BR27 | `OPEN_PO_STATUS` is still `ORDERED`, `PARTIALLY_RECEIVED`; a PO with a waiting revision and PO B count as bought; `PENDING_APPROVAL` does not. |

## Coverage (owasp.md)

- Idempotency: not found — the replays above prove it on every write route of the slice.
- Race conditions: not found — AB6 and AB7 hold the PO row from a second connection and decide the order by the lock queue (L379, L679). A probe that removed the BR15 gate, the BR22 floor, or the newest-first cut made the matching test fail.
- N+1, SQL injection, CORS, secrets, logging of personal data: n/a — the T73 files are tests; they use tagged templates only and fake S3 spies.
- A01 Access control: not found — the tests use tokens with exact keys (`purchase:po:local:amend`, `:order`, `:approve`, `:write`, `:delete`, the QC incoming keys); no `is_system` token is needed for the routes under test.
- A08 Data integrity: not found — the sums of a WO equal the approved quantity after the adjust (BR17).

## ✅ Checked, no issue

- The test file writes only rows with its own prefixes and actors; its cleanup removes them (`PIQC-S-`, the T27 and approve-flow cleanups, the recipient accounts with their own prefix).
- No `mock.module`, no `.skip`, no `.only`, no weakened assertion.
- The golden fixture holds no token, email, or secret.

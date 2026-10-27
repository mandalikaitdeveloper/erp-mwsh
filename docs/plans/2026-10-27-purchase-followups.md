# Plan: Purchase follow-ups FU1–FU3

Date: 2026-10-27 · Branch: `refactor/purchase-followups` (flow §2.0) · Tier: Standard
Modules: [purchase/simplify](../modules/purchase/simplify/README.md) (Follow-ups FU1–FU3)

## Change brief

Close the three follow-ups of PR #176 in one branch (user decision 2026-10-27). PO behavior does not change.
- #177 (FU1): approval writes each PO item and each open correction with its own query (D09). Replace both
  with one bulk statement each, in the same transaction and lock order.
- #178 (FU2): keep the receipt idempotency scope per PO and key (user decision 2026-10-27). Prove it with a
  cross-actor replay test and record the reason in the module docs. No migration.
- #179 (FU3): delete the legacy receipt writer (`createReceipt`, `postLegacyReceipt`, `postReceiptTransaction`,
  the `reverseReceipt` wrapper). Tests seed receipts without it.
- Design note: no new endpoint, no permission key, no contract change. Inspected models `PurchaseOrderItem`,
  `PurchaseApprovalCorrection`, `PurchaseReceipt` (flow §6.2 step 1). Tier Standard: transaction code changes (#177).
- Non-goals: QC Incoming services, the receipt unique key, reversal behavior, error codes.
- UIT: N/A — no user-facing UI. Postman: no endpoint changed. PRD row: unchanged (`implemented`).

#178 reason (to record in docs): the key is a client UUID v4; every replay checks the category key again
before it returns (`receipt.service.ts` `createReceiptWithReplayInfo`, `postReversalTransaction`); the
request hash covers the full payload; a second reversal of one item is a 409 anyway; and the other
idempotent tables also scope by document or scope, not by actor (`schema.prisma:1025`, `:1105`, `:2535`).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | service | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`, `apps/api/src/test/purchase/po/` (approval tests) | `backend-database`, `backend-testing` | D03, D09, N1 | New test fails first: approve a PO with 30 lines and resubmit with open corrections; each line snapshot and each outcome equals the per-row result (see N1). Existing approval tests pass unchanged; `rg "Promise.all\(.*\.map" approval.service.ts` → no write in a map | – |
| T2 | be | service | `apps/api/src/test/purchase/receipt/receipt.service.test.ts` (or `receipt.routes.test.ts`) | `backend-testing`, `backend-security-review` | S11, T08 | Cross-actor test: actor B with the receive key and the same key and payload gets actor A's receipt (200, no new row); actor B without the key gets 403; changed payload gets 409. Passes on the current code (characterization, not RED) | – |
| T3 | be | service | `po/receipt/receipt.service.ts` (writer removed), `apps/api/src/test/purchase/receipt/receipt.fixtures.ts`, `receipt.service.test.ts`, `receipt.routes.test.ts`, `receipt.fixtures.test.ts`, `apps/api/src/test/purchase/po/po.coverage.test.ts`, `po.service.test.ts`, `apps/api/src/test/qc/incoming/incoming.service.test.ts` (one covering test, N3; added during T3), `apps/api/src/test/arch/receipt-legacy-writer.arch.test.ts` | `backend-testing`, `backend-security-review` | S01, T02, N2, N3 | SEC-QC-03 fails first: it asserts `receipt.service.ts` exports no `createReceipt`, `reverseReceipt`, `postLegacyReceipt`, `postReceiptTransaction`. Then `bun run --cwd apps/api test src/test/purchase src/test/qc` green; pass count = baseline minus the removed writer tests listed in the commit message | T2 |
| T4 | docs | docs | `docs/modules/purchase/simplify/README.md` (Follow-ups rows → done, FU2 decision), `docs/modules/purchase/` receipt idempotency section if one exists, `docs/lessons/` when a lesson comes up | `module-documentation` | – | Links resolve; FU1–FU3 rows say done with the commit; runs before the whole-branch CODE review | T1, T3 |
| T5 | integration | verify | whole branch (no file owned) | `backend-verify` | – | `bun run check:bun`; `bun run --cwd apps/api gate`; `bun run --cwd apps/api test` (full serial); `bun run check:parity`; `bun run check:security` with the evidence file; before the CODE review, and again after a review round that changed code (L033) | T4 |

Notes:
- N1: Item update: one `$executeRaw` `UPDATE purchase_order_items ... FROM unnest(ids, unit_price_idr, line_total, line_total_idr)`,
  values from `lineSnapshot`, tagged template only. Correction outcomes: one `UPDATE ... FROM unnest(...)` with the
  enum and `jsonb` casts, or `updateMany` grouped by identical outcome when that is fewer statements. Keep `updated_at`
  semantics of the Prisma `update` (set it in SQL when the model has `@updatedAt`). The test compares values, not query counts.
- N2: The reversal service refuses QC-origin receipts (`receipt.service.ts:891`). So the reversal fixtures seed a
  non-QC receipt with direct Prisma rows (receipt, item, stock movement, link, RM stock), not through QC Incoming.
- N3: Tests that only prove the legacy create path (over-receipt, backdate, missing qty, warehouse override,
  concurrent create) go with the writer when QC Incoming tests cover the rule (`incoming.receive.test.ts`,
  `incoming.count.test.ts`). List each removed test and its covering QC test in the commit message. A rule without
  QC coverage keeps a test on the remaining path or stops the task for the user.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:opus-5.5 (this session) | `refactor/purchase-followups` | `apps/api/src/modules/application/purchase/`, `apps/api/src/test/purchase/`, `apps/api/src/test/arch/receipt-legacy-writer.arch.test.ts`, `apps/api/src/test/qc/incoming/incoming.service.test.ts` (one test) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| docs | claude:opus-5.5 (this session) | `refactor/purchase-followups` | `docs/modules/purchase/`, `docs/lessons/`, this plan's ledger, `docs/reviews/` | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution, user 2026-10-27)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex` (read-only reviewer row, `transports.md`; model and effort: Codex default)
- Main executor (contract + be): `claude:opus-5.5`
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex` (read-only, model and effort: Codex default)
- Review cap: `2` (Standard whole-branch CODE review, flow §7)
- Finish: `stop before push`
- GitHub tracking: `no` (the PR body closes #177, #178, #179)
- Team mode: `solo`
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `d607ff69`
- Environment per track: be → main checkout, test DB `flamboyan_test`, `REDIS_DB` 1 (`.env.test`); no API or Vite port (tests only)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | – | claude:opus-5.5 | d607ff69 | `bun run test src/test/purchase src/test/qc` | 0 | 689 pass, 0 fail |
| build | T1 | claude:opus-5.5 | d607ff69 → c5f4cd03 | RED: `po.correction.test.ts -t bounded` (61 vs 90, 51 vs 80 queries); GREEN: `bun run test src/test/purchase/po` | 1 → 0 | 491 pass; tsc exit 0; no lesson (fixture `manual_qty` slip, one step) |
| build | T2 | claude:opus-5.5 | c5f4cd03 → 72c80c6a | `bun run test src/test/purchase/receipt/receipt.routes.test.ts` | 0 | 17 pass; characterization; mutation check fails it (L009); no lesson (envelope `code` slip, one step) |
| build | T3 | claude:opus-5.5 | 72c80c6a → 4b85bb53 | RED: SEC-QC-03 (2 fail); GREEN: `bun run test src/test/purchase src/test/qc`, arch, tsc | 1 → 0 | 664 pass; arch 23 pass; removed tests mapped in commit; QC cancelled-line test added (N3); no lesson |
| docs | T4 | claude:opus-5.5 | 4b85bb53 → b6e4ccda | links and FU rows | 0 | FU1–FU3 done; FU2 decision |
| verify | T5 | claude:opus-5.5 | b6e4ccda | `check:bun`; `apps/api gate`; `apps/api test`; `check:parity` | 0 | 4162 pass, 0 fail; parity 0 |
| security | – | claude:opus-5.5 | b6e4ccda | `backend-security-review` | 0 | `docs/reviews/2026-10-27-purchase-followups-be-security.md` (no finding) |
| review | CODE r1 | codex:gpt-6.1-sol | 7f7f540f | `codex exec -s read-only` | 0 | REVISE: F1 medium, F2 medium, F3 low, all accepted (`docs/reviews/2026-10-27-purchase-followups-code-branch-r1.md`) |
| fix | r1 F1–F3 | claude:opus-5.5 | 7f7f540f → (this commit) | `bun run test src/test/purchase/receipt`; tsc; mutation checks | 0 | 32 pass; tsc exit 0; both mutations fail the tests; no lesson (test-gap findings, one step) |
| review | CODE r2 | codex:gpt-6.1-sol | da7633b0 | `codex exec -s read-only` (new session) | 0 | REVISE: r1 F1–F3 closed; F4 medium, F5 low accepted, open; cap 2 reached → user decision (`docs/reviews/2026-10-27-purchase-followups-code-branch-r2.md`) |
| fix | r2 F4–F5 | claude:opus-5.5 | 3c99b4f9 → (this commit) | `bun run test src/test/purchase/receipt`; tsc; mutation check (replay returns current PO version → test fails 2 vs 3) | 0 | user decision 2026-10-27: fix + one fix-only round past the Standard cap; no lesson |
| review | CODE r3 fix-only | codex:gpt-6.1-sol | 927ca279 | `codex exec -s read-only` (new session) | 0 | APPROVED: F4, F5 closed, no new finding (`docs/reviews/2026-10-27-purchase-followups-code-branch-r3.md`) |
| verify | final | claude:opus-5.5 | 012b28be | `check:bun`; `apps/api gate`; `apps/api test`; `check-parity --strict`; `check:security`; `migrate status` | 0 | 4164 pass, 0 fail; parity 0/0; security PASS; readiness Ready for PR |

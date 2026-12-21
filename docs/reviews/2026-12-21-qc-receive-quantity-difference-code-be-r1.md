# CODE review be r1: QC receive quantity difference

- Stage: CODE track `be` (Full), round 1, with the contract commits `8e0293eb9` (T6) and `60a4e8e40` (T7)
- Reviewed commit: `ba99c5c39` (diff `8e0293eb9..ba99c5c39`, saved as `/tmp/qc-receive-diff/review-be-ba99c5c39.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only` (read only)
- Author: Claude Code (`claude-opus-5-5`), this session holds SA, ARC, BE, FE, and QA
- Verdict: REVISE. The reviewer replied in Indonesian; the findings below are a faithful English record.

## Findings and dispositions

### BE1-01 (medium) [F1] The N2 old-hash test replays through the changed hash helper

- Path: `apps/api/src/test/qc/incoming/incoming.routes.test.ts:340-352` (S11, T08, plan note N2).
- Disposition: **accepted**. The test now computes the pre-T10 hash from a hand-written payload with `qcRequestHash`
  (unchanged by T10): items without `confirm_over_tolerance`, the SJ fields, and the two PDF file entries. It compares
  that hash with the stored `request_hash`. Mutation M1 (the item helper always writes `confirm_over_tolerance`) fails it.
  Lesson L464 got the repeat and the guard.

### BE1-02 (medium) [F2] The source matrix of `notifications_source_check` is partial

- Path: `apps/api/src/test/migration/notifications.migration.test.ts:254-265` (D13, N5, T13).
- Disposition: **accepted**. The test now runs every type against every set of 0, 1, 2, and 3 sources (24 cases). Only
  the own single source passes; every other set answers 23514 `notifications_source_check`.

### BE1-03 (medium) [F3] The upgrade test runs only the second T6 migration

- Path: `apps/api/src/test/migration/notifications.migration.test.ts:177-182,209-234` (D01, N5, T13).
- Disposition: **accepted**. The scratch schema now has its own pre-T6 `NotificationType` enum (two values), and the
  scratch `notifications.type` uses it. The test runs `20261221120000` and then `20261221120100` as two queries, as Prisma
  does. A new case checks that the scratch enum ends with the three values; the old rows keep every value.

### BE1-04 (medium) [F4] No mutation check for the tests written after the code

- Path: `docs/conventions/testing-policy.md:24-28` (L009, T11, T13).
- Disposition: **accepted**. Each file was copied to `/tmp/qc-receive-diff/mut/`, broken once, and restored from the copy:
  - M1 the item hash always writes the flag → AC18/N2 fails.
  - M2 the FG whole check is off → AC24 FG fails.
  - M3 the receive key scope ignores the actor → T08 per-actor fails.
  - M4 the replay guards: the outer guard alone survives the AC12 tests, because the guard under the lock answers the
    serial replay. It fails AB3 (`incoming.receive.test.ts:441-456`, `put` called twice), so the outer guard has its
    test (round 2 F4). The inner guard alone, and both together, fail AC12 (route) and AC12/AB1 (service).
  - M5 the count compares with the shipment (1.800) → AC13 fails.
  - M6 the recipients need tracking write → AC10 fails. M7 a short count is skipped → AC10 fails.
  - M8a–e the migration SQL (receive branch allows a payment, FK cascade, unique dropped, CHECK loosened, FK on one
    column) → I11, D11, BR6, BR1, and AB5 fail, one each.
  `git status` showed no source change after the restore. The ledger row records the list.

### BE1-05 (medium) [F5] AC12 replays an unconfirmed receive; no per-actor key test

- Path: `apps/api/src/test/qc/incoming/incoming.routes.test.ts:366-394` (T08, BR6, AC12, N10).
- Disposition: **accepted**. The serial replay now sends the AC6 receive (125 against 100, reason and confirmation) and
  checks that the first slug is a string before it compares. A new route test sends one key from two actors to two
  Incomings: both answer 201 and two receipts exist.

### BE1-06 (medium) [F6] No test of a short Release count (AC10)

- Path: `apps/api/src/test/qc/incoming/incoming.count-notification.test.ts:39-42,77-95` (BR5, BR7, AC10).
- Disposition: **accepted**. A new service test counts 1.792 against 1.800 PCS received. The reader without tracking
  write gets exactly one `QC_COUNT_DIFFERENCE` row, and the list shows `difference_qty` −8. The PCS fixture of the file
  replaces the 92 kg against 100 kg example; the rule under test is the same.

### BE1-07 (medium) [F7] AC24 has no route test for an FG fraction

- Path: `apps/api/src/test/qc/incoming/incoming.routes.test.ts:401-409` (T02, AC24).
- Disposition: **accepted**. A new route test sends 12,5 Pcs of the FG item through the multipart route: 422
  `QC_FG_QTY_NOT_WHOLE`, no receipt, and no stock movement.

### BE1-08 (medium) [F8] The AC27 assertion depends on the database order

- Path: `apps/api/src/test/qc/incoming/incoming.routes.test.ts:332-336` (T06, AC27).
- Disposition: **accepted**. The test checks exactly two items with `arrayContaining`.

### BE1-09 (low) [F9] `receivePhysical` has a fifth positional boolean

- Path: `apps/api/src/test/qc/incoming/incoming.coverage.fixture.ts:93-95` (G11).
- Disposition: **accepted**. The fourth parameter is now an options object
  `{ over_receipt_reason?, confirm_over_tolerance? }`; the five callers that passed a reason use it.

### BE1-10 (low) [F10] The evidence says the fan-out is one insert

- Path: `docs/reviews/2026-12-21-qc-receive-quantity-difference-be-security.md:48,65` (D09, T09).
- Disposition: **accepted**. Both lines now say one recipient query and one `createMany` per up to 500 recipients.

## Verification after the fixes

- `bun run test` of `incoming.routes`, `incoming.count-notification`, `incoming.direct-receive`,
  `incoming.receive-notification`, `incoming.coverage`, and `src/test/me/notification/`: 115 pass, 0 fail.
- `bun test src/test/migration/notifications.migration.test.ts`: 18 pass, 0 fail.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run typecheck` (apps/api): exit 0.
- `lessons.ts check`: ok.

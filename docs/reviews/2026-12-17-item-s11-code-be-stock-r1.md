# CODE review — item s11 be-stock track

Reviewer: codex:gpt-6-luna medium, cli `codex exec -s read-only`, detached review worktrees.

## Round 1

Reviewed commits: S1–S4 at `87ae4e376`; S5–S7 at `089943752` (after the security fix `cc4d24094`). Base `f5c1e86c6`.

| Slice | Files | Verdict |
|---|---|---|
| S1 | item ledger, old ledger, ledger test | REVISE |
| S2 | outlet service and outlet tests | REVISE |
| S3 | outlet sales (preview, post, service, schema) and tests | APPROVED |
| S4 | outlet stock service, tests, shape | APPROVED |
| S5 | stock document service, 400 baseline, security evidence | APPROVED |
| S6 | stock document service test | REVISE |
| S7 | stock document routes, race, fixture, isolation tests | APPROVED |

| Finding | Severity | Disposition |
|---|---|---|
| S1-F1 import cycle `stock-ledger.ts` ↔ `item-stock-ledger.ts` (A03) | medium | accepted; fixed `7ae13bb56` (`lib/integration-managed-location.ts`) |
| S2-F1 condition move and reversal at a managed outlet answer 400 before the 409 guard (BR16) | medium | accepted; fixed `4c0310c12` (tests RED → GREEN; adjust locked by a test) |
| S6-F1 no race of two documents on one balance (T07) | medium | rejected: `stock-document.race.test.ts:58` covers it |

Security checkpoint findings (before this review): finding 1 (internal ids in `STOCK_INSUFFICIENT` details) accepted, fixed `cc4d24094`; finding 2 (lock of at most 200 items) accepted as bounded by the line limit.

## Round 2 (delta `089943752..22ad7b105`)

Verdict: APPROVED. S1-F1 and S2-F1 confirmed fixed; S6-F1 rejection confirmed.

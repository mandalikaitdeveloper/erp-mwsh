# Item S12d follow-ups — CODE review, whole branch (rounds 1–3)

- Branch: `feature/item-s12d-followups`, base `92821e2879` (merge base with `staging`).
- Reviewer: `codex:gpt-6-luna`, effort medium, Orca workers in the detached review worktree `item-s12d-review`;
  `git status --short` empty after every run. Cap 3 rounds.
- Result: **APPROVED** in round 3 on `be75cf60ee`.

## Round 1 — `a23d0c40ab`, six slices

| Slice | Scope | Worker | Verdict |
|---|---|---|---|
| S1 | backend and contract product code (1321 diff lines) | `ctx_0b9987bdcf94` | REVISE: BR-S1-F1 medium |
| S2 | web product code (709 diff lines) | `ctx_8344ae6a1f2e` | APPROVED |
| S3 | records docs, one slice | `ctx_ac301b0f0095` | BLOCKED (tool output cut) |
| S3a | release docs, PRD S12 row, slices-todo | `ctx_68a8af8dc6cf`, then `ctx_992458c2b6d0` | BLOCKED (output cut), then APPROVED |
| S3b | QC docs, ADR 0026, PRD rows, Postman | `ctx_aa81ba139eff`, `ctx_41f1bd271641`, `ctx_432920d13b93` | BLOCKED x3 (table rows of thousands of characters cut the output) |
| S3b1 | Postman, ADR 0026, item README, plan b, PRD | `ctx_b59d749cde81` | APPROVED |
| S3b2 | QC old-rule lines (plan d N2) | `ctx_21d0c8b5cc76` | APPROVED |
| S3b3 | special-test-required and special-test docs | `ctx_a30aa6139a4a` | REVISE: S3b3-1 medium |

Findings and dispositions:
- BR-S1-F1 (medium, A08), `apps/api/src/modules/application/item/item.service.ts:189`: the local CHECK matcher read
  English message text, so a translated `lc_messages` turned the 422 into a 500. **Accepted.** Fix `2656beb4d4` (track
  be-1028, merged `5826829fa7`): `isPrismaCheckViolationOn` (`apps/api/src/lib/prisma-errors.ts`) also matches a table
  CHECK (SQLSTATE 23514) by the constraint name as a whole word; the local matcher is removed. adapter-pg gives no
  constraint field. Tests: English, German, French, longer-name cases (RED 3 fail, GREEN 22 pass).
- S3b3-1 (medium, docs accuracy), `docs/modules/qc/special-test-required/README.md:161`: the reviewer doubted that the
  export key rides with the FG Rencanakan Pembelian and RM Others columns. **Rejected with evidence** in round 1
  (`item-report-keys.ts:19`, `:31`; `item-report-keys.test.ts:22-23`); the text was ambiguous, so `be75cf60ee` names the
  host column per list.

## Round 2 — `5826829fa7` (`ctx_08420b74e1cc`)

REVISE. BR-S1-F1 fix and both migrations accepted (scoped, idempotent, no `<table>_<col>_not_null` name, L639). S3b3-1
kept open on the same evidence (its own evidence matched the README). Loop and layer audit not finished.

## Round 3 — `be75cf60ee` (`ctx_4a6969df7950`)

Verdict: APPROVED
Summary: README mencocokkan pemetaan kolom FG dan RM di implementasi serta tes. Tidak ditemukan temuan terbuka pada audit
loop, explicit any, atau bukti gate yang diberikan.
Findings: - None.
Coverage: SHA, README lines 155–170, matcher, BR4 test, the two added QC loops, explicit any search, `git diff --check`.
Limitations: API gate not run by the reviewer; the gate evidence comes from the O7 baseline (`a7b1a9524d`) and the fix
worker (`2656beb4d4`), both exit 0.

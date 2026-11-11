# CODE review be r2 — rm-supplier-currency

- Reviewed commit: 2d5bbc416d8b0af72a78cb78fec4de7046d1eab8 (diff 9a16f0e9..2d5bbc416d8b0af72a78cb78fec4de7046d1eab8)
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only, new session

Verdict: REVISE  
Summary: **[Certain]** The fix blocks supplier lookups, inline creation, and supplier row locks before the fragrance check. However, `update` still acquires the supplier category domain lock first, so the check does not precede every lock. The new tests are meaningful, and the reported RED evidence supports them.

Findings:
- id: F1
  severity: medium
  rule: S05, A10
  path: apps/api/src/modules/application/inventory/rm/rm.service.ts:203
  evidence: `takeDomainLock(tx, SUPPLIER_CATEGORY)` runs before `assertFragranceMaterialWrite`. An unauthorized update with `suppliers` can therefore wait on the shared supplier category lock before receiving 403. The held supplier-row test does not cover this lock.
  fix: Check fragrance access before acquiring the supplier category lock, then retain the second check under the RM row lock. Preserve the supplier → RM → link row-lock order.

Coverage: Round-1 F1 is partially closed: the first fragrance check precedes `resolveSuppliers` and supplier row locks; the second check runs under the RM lock. The row-lock order remains supplier → RM → link. Read the full `rm.service.ts`, `rm-write.shared.ts`, `rm.routes.test.ts`, and `supplier-currency.races.test.ts` from the worktree in chunks of at most 150 lines; also read the fix diff, round-1 finding, flow lock-order table, full plan, backend rules, auth checklist, and testing policy. The route test asserts 403 instead of 404 and no inline supplier creation; the held-lock test asserts 403 instead of `"blocked"`. Builder evidence reports valid RED runs for both: 404 ≠ 403 and `"blocked"`.

Limitations: Did not run tests or gates, as instructed. The RED and GREEN results are from the builder report and logs, not independently reproduced.
## Dispositions

- r1 F1: closed by 2d5bbc41 for lookups, inline creation, and row locks (reviewer confirmed).
- r2 F1: rejected with evidence. (1) The order is pre-existing: at 25c9e3d9, rm.service.ts:199 takes SUPPLIER_CATEGORY and :203 runs assertFragranceMaterialWrite; this change did not move them. (2) Approved rule BR18 (docs/modules/purchase/wo-single-approval/README.md:100): every writer of SupplierMaterial.is_preferred takes SUPPLIER_CATEGORY exclusive as its FIRST statement; the RM form is such a writer (rm-write.shared.ts), and the fragrance check reads Supplier.is_fragrance, the column that lock protects. Moving the check before the lock breaks BR18 and reopens its race (AC41). Residual risk: a refused request waits on the advisory lock, then gets 403; no lookup, no 404/403 oracle, no row lock, no write. A change to BR18 is the user's decision (L022).

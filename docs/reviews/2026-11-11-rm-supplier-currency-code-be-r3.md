# CODE review be r3 — rm-supplier-currency

- Reviewed commit: 2d5bbc41 (unchanged since r2); scope: verify the r2 rejection
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only, new session

Verdict: APPROVED
Summary: **[Certain]** Rejection r2 F1 holds. BR18 requires writers of `SupplierMaterial.is_preferred` to take `SUPPLIER_CATEGORY` exclusive as their first statement; the update already took that lock before the fragrance check, and this diff preserves that order. The residual risk is low: the refused request may wait for the advisory lock, then receives 403 without resolving submitted suppliers, exposing a 404/403 oracle, taking row locks, or writing data.

Findings:
- id: F1
  severity: low
  rule: S05, A10; BR18
  path: apps/api/src/modules/application/inventory/rm/rm.service.ts:203
  evidence: BR18 requires the lock first for preferred-link writers. The lock precedes the fragrance check in the reviewed code, and the diff only adds checks before supplier resolution and again after the RM row lock. The r2 rejection would require moving the check ahead of the BR18 lock.
  fix: -

Coverage: Checked the r2 disposition, BR18, the `update` code, the shared supplier resolution and preferred-link write path, and the specified fix diff.
Limitations: Did not run tests, as instructed. Verified the pre-existing order from the supplied r2 evidence; did not inspect other commits or code.
Accepted risk (low): r2 F1 / r3 F1 — a refused RM update waits on the BR18 advisory lock before its 403.

# CODE review r1 — warehouse access scope, track be

- Reviewed commit: `747585df0` (`feature/warehouse-access-scope-be`, diff `30477494e..747585df0`)
- Reviewer: Codex CLI 0.170.0, `gpt-6-luna`, effort `medium`, `codex exec -s read-only`, three slices in new sessions
- Builder: Claude Code (`claude:sonnet`)
- Combined verdict: REVISE (slice 1 REVISE, slices 2 and 3 APPROVED)

## Slice 1 reply

Verdict: REVISE  
Summary: [Certain] Scope checks and Role-save/delete locking match plan N2; parallel test covers both lock orders. Two gaps remain: concurrent deletes can both succeed, and warehouse routes lack required 401 coverage. N+1: none found. Idempotency: n/a; no stock, money, or document mutation added.

Findings:
- id: F1
  severity: medium
  rule: D12, D14, T07
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:253
  evidence: Two concurrent deletes can both read `deleted_at: null` at line 255. After first delete commits, second gets the row lock at line 271 but never rechecks state; it updates the row and returns success at lines 274–279. Sequential test expects repeat delete to fail, but no parallel delete test covers this scenario.
  fix: Recheck `deleted_at` after acquiring the row lock inside the transaction; reject already-trashed Warehouse. Add parallel delete test asserting only one succeeds.
- id: F2
  severity: medium
  rule: T02
  path: apps/api/src/test/warehouse/warehouse.routes.test.ts:35
  evidence: Route tests use authenticated tokens throughout; only list has a 403 case here. No warehouse endpoint has a 401 test, and detail, create, delete, and restore lack endpoint-level 403 coverage. Middleware unit tests do not exercise route authentication.
  fix: Add `app.request()` cases without a token and with `is_system: false` tokens missing each route’s permission.

Coverage: `apps/api/src/middleware/permission.ts`; `apps/api/src/modules/application/warehouse/warehouse.route.ts`, `warehouse.controller.ts`, `warehouse.service.ts`, `warehouse.shared.ts`; `apps/api/src/test/middleware/permission.test.ts`; `apps/api/src/test/warehouse/warehouse.routes.test.ts`, `warehouse.service.test.ts`; `packages/shared/src/rbac/scoped-keys.ts`; `apps/api/src/lib/stock-ledger.ts` (lock section); `apps/api/src/modules/application/rbac/role/role.service.ts`; `apps/api/src/test/rbac/role.service.test.ts` (N2 race cases); `docs/modules/warehouse/access-scope/README.md`, `api.md`, `flow.md`; `docs/architecture/0008-scoped-permission-keys.md`; `docs/plans/2026-11-20-warehouse-access-scope.md`; `docs/reviews/2026-11-20-warehouse-access-scope-be-security.md`; applicable AGENTS and review skill files; `/private/tmp/warehouse-access-scope/review-be-747585df0.diff` (slice changes).

Limitations: Tests and gates not run, per request. Worker results treated as reported evidence, not independently verified.

## Slice 2 reply

Verdict: APPROVED  
Summary: [Certain] Satu temuan rendah: urutan halaman stok RM dapat berubah saat kode hasil bentukan duplikat. Query memakai scope, SQL terikat, sort whitelist, dan dua query tetap tanpa N+1.

Findings:
- id: F1
  severity: low
  rule: D10
  path: apps/api/src/modules/application/warehouse/stock/stock.service.ts:112
  evidence: Sort memakai `code ASC` sebagai tie-breaker, tetapi RM `code` berasal dari `COALESCE(barcode, slug)` di baris 40. `barcode` dan `slug` unik terpisah, tanpa batas unik lintas kolom. Jika barcode satu RM sama dengan slug RM lain, keduanya memiliki sort key sama dan halaman tidak stabil.
  fix: Sertakan ID item dalam CTE dan tambahkan ID sebagai tie-breaker unik.

Coverage: `AGENTS.md` (Backend rules, Coding guidelines); `docs/modules/warehouse/access-scope/{README.md,api.md,flow.md}`; `docs/architecture/0008-scoped-permission-keys.md`; `docs/plans/2026-11-20-warehouse-access-scope.md` (T7–T11, N1/N2/N5/N6, Ownership); `.agents/skills/backend-dev-flow/references/rules.md`; `docs/conventions/testing-policy.md`; `.agents/skills/backend-code-review/SKILL.md`; `.agents/skills/backend-security-review/SKILL.md`; `.agents/skills/backend-auth/SKILL.md`; seluruh tujuh file target; shared stock schema; outlet stock service dan route; warehouse scope helpers; Prisma FGStock/RMStock; security evidence.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Hasil worker diterima sebagai laporan, bukan diverifikasi ulang. Race save Role versus soft delete dinyatakan tertangani dalam security evidence; kode dan tes paralelnya berada di luar slice ini. Idempotency: tidak berlaku, endpoint stok hanya membaca.

## Slice 3 reply

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Race save Role versus soft delete memakai lock pada row Warehouse dalam transaksi yang sama; tes paralel mencakup kedua urutan. N+1 tidak ditemukan; idempotency S11 tidak berlaku karena perubahan hanya menyimpan permission Role.

Findings:
- None.

Coverage: `AGENTS.md` (Backend rules, Coding guidelines); `.agents/skills/backend-dev-flow/references/rules.md`; checklist backend-code-review, backend-security-review, backend-auth; `docs/conventions/testing-policy.md`; `docs/modules/warehouse/access-scope/README.md`, `api.md`, `flow.md`; `docs/architecture/0008-scoped-permission-keys.md`; plan T7–T11, N1/N2/N5/N6, Ownership; `docs/modules/rbac/README.md` BR5/BR7; security evidence; seluruh file slice: `role.service.ts`, `permission.controller.ts`, `permission.service.ts`, `role-assignment.ts`, `role.route.test.ts`, `role.service.test.ts`, `permission.route.test.ts`, kasus AB7 di `auth.service.test.ts`; enam perubahan satu argumen di diff; referensi `scoped-keys.ts`, `role.schema.ts`, `warehouse.service.ts`; `permission.route.ts`, `role.controller.ts`, dan `permission.test.ts` untuk cek otorisasi/logging.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi; hasil worker diterima sebagai laporan, bukan diverifikasi ulang. Tidak menjalankan Git; ikatan commit mengacu pada diff yang disediakan dan workspace yang dibaca. Review tidak mencakup file di luar slice.



## Dispositions (orchestrator)

- Slice 1 F1 (D12, D14, T07): accepted. The read of `deleted_at` is before the transaction
  (`warehouse.service.ts:253-255`) and is not repeated after the row lock (`:271`). The same
  lines exist at the fork SHA (`git show 30477494e:.../warehouse.service.ts`, lines 230-250), so
  the race predates this change. The fix is one re-check in the function the change already
  edits, so it goes in this track. Fix dispatch.
- Slice 1 F2 (T02): accepted. `apps/api/src/test/warehouse/` has no 401 case
  (`grep -n 401` finds none). Fix dispatch: 401 and 403 per warehouse route.
- Slice 2 F1 (low, D10): accepted, fixed in the same batch: the item id as the last sort key.
- Slice 3: no finding.

No business rule changes. A second parallel delete now answers 400 "Gudang sudah berada di trash",
as the sequential case already does.

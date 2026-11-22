# CODE review r1 — warehouse access scope, track fe

- Reviewed commit: `591af6243` (`feature/warehouse-access-scope-fe`, diff `30477494e..591af6243`)
- Reviewer: Codex CLI 0.170.0, `gpt-6-luna`, effort `medium`, `codex exec -s read-only`, three slices in new sessions
- Builder: Claude Code (`claude:sonnet`)
- Combined verdict: REVISE (slice 1 REVISE, slices 2 and 3 APPROVED)

## Slice 1 reply

Verdict: REVISE
Summary: [Certain] Satu pelanggaran wajib FD08: dua komponen memformat angka langsung dengan `toLocaleString()`. Tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- id: F1
  severity: high
  rule: FD08
  path: apps/web/src/features/warehouse/stock/components/stock-section.tsx:24; apps/web/src/features/warehouse/stock/components/stock-columns.tsx:8
  evidence: Kedua file memakai `value.toLocaleString("id-ID")` untuk angka stok. FD08 mewajibkan formatter dari `@/lib/utils`.
  fix: Pakai helper format angka bersama yang ditetapkan FD08 untuk ringkasan dan kolom stok.

Coverage: Dibuka penuh: `detail.tsx`, `stock-columns.tsx`, `stock-section.tsx`, `stock.queries.ts`, `stock.service.ts`, `use.stock.ts`, kedua route Warehouse, `detail.test.tsx`, `stock-section.test.tsx`, serta `stock.service.test.ts` dan `use.stock.test.tsx` dari diff. Dibaca juga AGENTS.md, modul docs README/ui/api/flow, plan, aturan frontend, checklist review keamanan dan kode, testing policy, DESIGN.md, kontrak shared stock, pola outlet stock, dan security evidence.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Mengandalkan laporan worker untuk hasil gate; tidak memverifikasi hasil itu secara mandiri.

## Slice 2 reply

Verdict: APPROVED  
Summary: [Certain] No high or medium findings. One low test-fidelity issue: sidebar test reimplements scoped-key parsing more loosely than shared helper.

Findings:
- id: F1
  severity: low
  rule: FT02
  path: apps/web/src/test/layout/sidebar.permissions.test.ts:76
  evidence: Test helper accepts any nonempty suffix after `warehouse:read:`. It treats `warehouse:read:*` as scoped, while `parseScopedKey` rejects wildcard slugs.
  fix: Use shared `parseScopedKey` or `holdsScopedKey` in test helper.

Coverage: Opened all eight requested slice files, both reference files, `AGENTS.md`, `docs/modules/warehouse/access-scope/{ui.md,README.md,api.md,flow.md}`, plan rows T13–T17 and notes N3/N4/N7/N8 plus Ownership, security evidence, frontend rules, CODE and security review skills, testing policy, relevant DESIGN rules, and slice sections of supplied diff.

Limitations: Did not run tests or gates, per instruction. Did not verify browser behavior or backend routes; backend verification is outside this slice. Worker-reported results were not independently checked.

## Slice 3 reply

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada file slice ini. Scope order, dependency handling, delegasi key gudang, dan UI panel sesuai plan serta AC yang dicakup.

Findings:
- none

Coverage: apps/web/src/features/rbac/permission/permission-scopes.ts; apps/web/src/features/rbac/role/permission-selection.ts; apps/web/src/features/rbac/role/components/permission-scope-panel.tsx; apps/web/src/features/rbac/role/components/permissions-dialog.tsx; apps/web/src/test/rbac/permission-scopes.test.ts; apps/web/src/test/rbac/permission-selection.test.ts; apps/web/src/test/rbac/permission-scope-panel.test.tsx; apps/web/src/test/rbac/permissions-dialog.test.tsx; apps/web/src/test/rbac/use.permission-editor.test.tsx; AGENTS.md; docs/modules/warehouse/access-scope/{ui.md,README.md,api.md,flow.md}; docs/plans/2026-11-20-warehouse-access-scope.md; docs/modules/rbac/README.md; packages/shared/src/rbac/{scoped-keys.ts,permission-dependencies.ts}; frontend rule catalog, DESIGN.md, testing policy, code-review skill, security-review skill, dan security evidence file.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Service test dan assertion panggilan API berada di luar file slice ini.

## Dispositions (orchestrator)

- Slice 1 F1 (FD08): accepted. `stock-section.tsx:24` and `stock-columns.tsx:8` call
  `toLocaleString("id-ID")`; rule FD08 (`frontend-dev-flow/references/rules.md:80`) requires
  `formatNumber` or `formatQuantity` from `@/lib/utils`. Fix dispatch to the fe worker.
- Slice 2 F1 (low, FT02): accepted, fixed in the same batch. The sidebar test helper uses the
  shared `holdsScopedKey`.
- Slice 3: no finding.

No business rule changes.
